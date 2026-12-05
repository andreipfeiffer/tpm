import { isYmd } from "./dates.ts";
import { isStatus, type Status } from "./statuses.ts";
import type { ProjectInput } from "../data/projects.ts";

type Body = Record<string, string | File | (string | File)[]>;

export function text(body: Body, key: string): string {
  const value = body[key];
  return typeof value === "string" ? value.trim() : "";
}

function wholeNumber(body: Body, key: string, max: number): number | null {
  const raw = text(body, key);
  if (raw === "") return 0;
  if (!/^\d+$/.test(raw)) return null;
  const n = Number(raw);
  return n <= max ? n : null;
}

export function parseId(raw: string | undefined): number | null {
  if (!raw || !/^\d+$/.test(raw)) return null;
  const n = Number(raw);
  return Number.isSafeInteger(n) && n > 0 ? n : null;
}

export type FieldErrors = Partial<Record<keyof ProjectInput, string>>;

/** Reads and validates the project form. Values are returned even when invalid, to re-fill the form. */
export function parseProjectForm(body: Body, today: string): { input: ProjectInput; errors: FieldErrors } {
  const errors: FieldErrors = {};
  const status = text(body, "status");
  const days = wholeNumber(body, "days", 65_535);
  const priceEstimated = wholeNumber(body, "priceEstimated", 4_000_000_000);
  const priceFinal = wholeNumber(body, "priceFinal", 4_000_000_000);
  const dateAdded = text(body, "dateAdded") || today;
  const dateEstimated = text(body, "dateEstimated");

  const input: ProjectInput = {
    name: text(body, "name").slice(0, 255),
    clientName: text(body, "clientName").slice(0, 255),
    status: isStatus(status) ? status : ("on hold" satisfies Status),
    days: days ?? 0,
    priceEstimated: priceEstimated ?? 0,
    priceFinal: priceFinal ?? 0,
    dateAdded,
    dateEstimated: dateEstimated || null,
    description: text(body, "description"),
  };

  if (!input.name) errors.name = "Give the project a name.";
  if (!isStatus(status)) errors.status = "Pick a status.";
  if (days === null) errors.days = "Use a whole number of days.";
  if (priceEstimated === null) errors.priceEstimated = "Use a whole, positive amount.";
  if (priceFinal === null) errors.priceFinal = "Use a whole, positive amount.";
  if (!isYmd(dateAdded)) errors.dateAdded = "Use a valid date.";
  if (dateEstimated && !isYmd(dateEstimated)) errors.dateEstimated = "Use a valid date, or leave it empty.";
  return { input, errors };
}
