import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { projectValue, totalsByClient, totalsByMonth, totalsByYear, type PaidProject } from "../src/data/reports.ts";

const paid = (id: number, clientId: number | null, price: number, paidAt: string): PaidProject => ({
  id,
  name: `P${id}`,
  clientId,
  clientName: clientId ? `Client ${clientId}` : null,
  price,
  paidAt: new Date(paidAt),
});

describe("reports", () => {
  it("values a project at its final price, else the estimate", () => {
    assert.equal(projectValue({ priceFinal: 300, priceEstimated: 200 }), 300);
    assert.equal(projectValue({ priceFinal: 0, priceEstimated: 200 }), 200);
  });

  it("totals per month and fills empty months", () => {
    const months = totalsByMonth(
      [paid(1, 1, 100, "2024-01-10T10:00:00Z"), paid(2, 1, 50, "2024-01-20T10:00:00Z"), paid(3, 2, 70, "2024-03-05T10:00:00Z")],
      "UTC",
    );
    assert.deepEqual(months, [
      { month: "2024-01", count: 2, total: 150 },
      { month: "2024-02", count: 0, total: 0 },
      { month: "2024-03", count: 1, total: 70 },
    ]);
    assert.deepEqual(totalsByYear(months), [{ year: "2024", count: 3, total: 220 }]);
  });

  it("puts a payment in the month of the app's time zone", () => {
    const months = totalsByMonth([paid(1, 1, 100, "2024-01-31T22:30:00Z")], "Europe/Bucharest");
    assert.deepEqual(months, [{ month: "2024-02", count: 1, total: 100 }]);
  });

  it("ranks clients and leaves out projects without a client", () => {
    const list = [
      paid(1, 1, 100, "2024-01-01T10:00:00Z"),
      paid(2, 1, 100, "2024-01-01T10:00:00Z"),
      paid(3, 2, 500, "2024-01-01T10:00:00Z"),
      paid(4, null, 900, "2024-01-01T10:00:00Z"),
    ];
    assert.deepEqual(totalsByClient(list, "total").map((c) => [c.clientId, c.total]), [[2, 500], [1, 200]]);
    assert.deepEqual(totalsByClient(list, "count").map((c) => [c.clientId, c.count]), [[1, 2], [2, 1]]);
  });

  it("returns nothing without paid projects", () => {
    assert.deepEqual(totalsByMonth([], "UTC"), []);
  });
});
