// @ts-check
// Draws the report chart from the JSON the server embeds in #chart-data.
// Chart.js is loaded as a classic UMD script (/vendor/chart.js) before this module.

/** @typedef {{ type: "line" | "bar" | "hbar", labels: string[], series: { label: string, data: (number | null)[] }[], currency: string | null }} ChartSpec */

const Chart = /** @type {typeof import("chart.js").Chart} */ (/** @type {any} */ (window).Chart);
const canvas = document.getElementById("chart");
const dataEl = document.getElementById("chart-data");

if (Chart && canvas instanceof HTMLCanvasElement && dataEl) {
  /** @type {ChartSpec} */
  const spec = JSON.parse(dataEl.textContent ?? "{}");
  const css = getComputedStyle(document.documentElement);
  const token = (/** @type {string} */ name) => css.getPropertyValue(name).trim();
  // v1's chart colours: green, blue, orange, red, purple (the newest year gets the first)
  const palette = ["#1eae32", "#1693f4", "#ed9c1c", "#f72e41", "#c736dd"];
  const text = token("--wa-color-text-quiet");
  const grid = token("--wa-color-surface-border");
  const number = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });
  const format = (/** @type {number} */ v) => (spec.currency ? `${number.format(v)} ${spec.currency}` : number.format(v));

  Chart.defaults.color = text;
  Chart.defaults.font.family = token("--wa-font-family-body") || "system-ui";

  const horizontal = spec.type === "hbar";
  const chart = new Chart(canvas, {
    type: spec.type === "line" ? "line" : "bar",
    data: {
      labels: spec.labels,
      // newest year first in the legend, and drawn on top
      datasets: spec.series.map((s, i) => {
        const color = palette[(spec.series.length - 1 - i) % palette.length];
        return {
          label: s.label,
          data: s.data,
          borderColor: color,
          backgroundColor: color,
          borderWidth: spec.type === "line" ? 2 : 0,
          borderRadius: spec.type === "line" ? 0 : 4,
          tension: 0.3,
          spanGaps: true,
          pointRadius: 3,
          order: spec.series.length - i,
        };
      }),
    },
    options: {
      indexAxis: horizontal ? "y" : "x",
      maintainAspectRatio: false,
      // find the hovered item along the category axis: rows (y) in the horizontal chart, columns (x) otherwise
      interaction: { mode: "index", intersect: false, axis: horizontal ? "y" : "x" },
      plugins: {
        legend: { display: false }, // drawn as HTML below the chart, as in v1
        tooltip: { callbacks: { label: (ctx) => `${ctx.dataset.label}: ${format(Number(ctx.raw ?? 0))}` } },
      },
      scales: {
        x: { grid: { color: horizontal ? grid : "transparent" }, ticks: horizontal ? { callback: (v) => format(Number(v)) } : {} },
        y: { grid: { color: horizontal ? "transparent" : grid }, beginAtZero: true, ticks: horizontal ? {} : { callback: (v) => format(Number(v)) } },
      },
    },
  });

  if (spec.series.length > 1) canvas.parentElement?.after(legend(chart));
}

/**
 * v1-style legend: a rounded colour square per series, newest first.
 * Each item is a button that hides or shows its series, like Chart.js's own legend.
 * @param {import("chart.js").Chart} chart
 */
function legend(chart) {
  const list = document.createElement("ul");
  list.className = "app-chart-legend";
  list.setAttribute("aria-label", "Legend");
  chart.data.datasets
    .map((ds, index) => ({ ds, index }))
    .reverse()
    .forEach(({ ds, index }) => {
      const button = document.createElement("button");
      button.type = "button";
      button.setAttribute("aria-pressed", "true");
      const swatch = document.createElement("span");
      swatch.className = "app-chart-legend__swatch";
      swatch.style.backgroundColor = String(ds.backgroundColor);
      button.append(swatch, ds.label ?? "");
      button.addEventListener("click", () => {
        const visible = !chart.isDatasetVisible(index);
        chart.setDatasetVisibility(index, visible);
        chart.update();
        button.setAttribute("aria-pressed", String(visible));
      });
      const item = document.createElement("li");
      item.append(button);
      list.append(item);
    });
  return list;
}
