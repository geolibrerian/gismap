// Bar and line charts drawn as plain HTML and SVG: no chart library to load,
// every bar is a keyboard-reachable button, and each chart carries a data
// table for screen readers (spec §15). Clicking a bar filters every widget on
// the same data, the map included.
import { createLoader, escapeHtml, formatNumber } from "./common.js?v=0.131.0-discover-language";

export function mount(initial) {
  const load = createLoader();
  let current = initial;
  let rows = [];

  initial.body.addEventListener("click", (event) => {
    const button = event.target.closest("[data-bar]");
    if (!button || !current.crossfilter) return;
    const row = rows[Number(button.dataset.bar)];
    const { widget, source, dashboard } = current;
    const mine = dashboard.filters.find((filter) => filter.owner === widget.id);
    if (!row || row.other || !row.values.length) return;
    if (mine && mine.label === row.label) {
      current.dispatch("dashboard.clearFilters", { owner: widget.id });
      current.bus.publish("filter.cleared", { source: widget.id, payload: { sourceId: source.id } });
      return;
    }
    const result = current.dispatch("dashboard.setFilter", { id: `${widget.id}:selection`, sourceId: source.id, field: widget.config.category, op: "in", values: row.values, owner: widget.id, label: row.label });
    if (!result.ok) current.setStatus("error", `${result.error} ${result.hint || ""}`.trim());
    else current.bus.publish("chart.category.selected", { source: widget.id, payload: { sourceId: source.id, field: widget.config.category, label: row.label, values: row.values } });
  });

  return {
    async update(context) {
      current = context;
      const { widget, body, dashboard } = context;
      const dataset = await load(context);
      if (!dataset) return;
      const line = widget.type === "line-chart";
      const { category, aggregation = "count", field, top = 12 } = widget.config;
      const result = await context.data.aggregate(dataset, "groups", { category, aggregation, field, top, ordered: line });
      if (current !== context) return;
      rows = result.rows;
      if (!rows.length) {
        body.innerHTML = `<div class="dash-setup"><p>No records have a value for ${escapeHtml(category)}${dataset.rows.length ? "" : " (no records match the filters)"}.</p></div>`;
        return;
      }
      const selected = dashboard.filters.find((filter) => filter.owner === widget.id)?.label ?? null;
      const valueLabel = aggregation === "count" ? "Records" : `${aggregation} of ${field}`;
      const table = `<table class="dash-sr-only"><caption>${escapeHtml(widget.config.title || "Chart")}</caption><thead><tr><th>${escapeHtml(category)}</th><th>${escapeHtml(valueLabel)}</th></tr></thead><tbody>${rows.map((row) => `<tr><td>${escapeHtml(row.label)}</td><td>${row.empty ? "no values" : formatNumber(row.value, 2)}</td></tr>`).join("")}</tbody></table>`;
      const missing = result.missing ? `<p class="dash-chart__missing">${result.missing.toLocaleString()} records without a ${escapeHtml(category)} are not shown.</p>` : "";
      body.innerHTML = (line ? lineChart(rows, valueLabel) : barChart(rows, selected, context.crossfilter)) + missing + table;
    },
    destroy() {},
  };
}

function barChart(rows, selected, interactive) {
  const max = Math.max(...rows.map((row) => Math.abs(row.value)), 0) || 1;
  return `<ol class="dash-bars${selected != null ? " has-selection" : ""}" aria-hidden="true">${rows.map((row, index) => {
    const width = Math.max(0.5, Math.abs(row.value) / max * 100);
    const state = row.label === selected ? " is-selected" : "";
    const tag = interactive && !row.other ? "button" : "div";
    return `<li><${tag} ${tag === "button" ? `type="button" data-bar="${index}" data-interactive aria-pressed="${row.label === selected}" title="Filter to ${escapeHtml(row.label)}"` : ""} class="dash-bar${state}${row.other ? " is-other" : ""}"><span class="dash-bar__label">${escapeHtml(row.label)}</span><span class="dash-bar__track"><span class="dash-bar__fill" style="width:${width.toFixed(2)}%"></span></span><span class="dash-bar__value">${row.empty ? "—" : formatNumber(row.value, Number.isInteger(row.value) ? 0 : 1)}</span></${tag}></li>`;
  }).join("")}</ol>`;
}

function lineChart(rows, valueLabel) {
  const width = 600, height = 220, pad = { left: 48, right: 12, top: 12, bottom: 28 };
  const values = rows.map((row) => row.value);
  const min = Math.min(0, ...values), max = Math.max(...values, 0) || 1;
  const x = (index) => pad.left + (rows.length === 1 ? (width - pad.left - pad.right) / 2 : index * (width - pad.left - pad.right) / (rows.length - 1));
  const y = (value) => pad.top + (1 - (value - min) / (max - min || 1)) * (height - pad.top - pad.bottom);
  const points = rows.map((row, index) => `${x(index).toFixed(1)},${y(row.value).toFixed(1)}`).join(" ");
  const step = Math.max(1, Math.ceil(rows.length / 8));
  const labels = rows.map((row, index) => index % step === 0 || index === rows.length - 1 ? `<text x="${x(index).toFixed(1)}" y="${height - 8}" text-anchor="middle">${escapeHtml(row.label)}</text>` : "").join("");
  const ticks = [min, (min + max) / 2, max].map((value) => `<g><line x1="${pad.left}" x2="${width - pad.right}" y1="${y(value).toFixed(1)}" y2="${y(value).toFixed(1)}" class="dash-line__grid"/><text x="${pad.left - 6}" y="${(y(value) + 4).toFixed(1)}" text-anchor="end">${escapeHtml(formatNumber(value, Math.abs(max) < 10 ? 1 : 0))}</text></g>`).join("");
  const dots = rows.map((row, index) => `<circle cx="${x(index).toFixed(1)}" cy="${y(row.value).toFixed(1)}" r="3"><title>${escapeHtml(row.label)}: ${escapeHtml(formatNumber(row.value, 2))}</title></circle>`).join("");
  return `<svg class="dash-line" viewBox="0 0 ${width} ${height}" role="img" aria-label="${escapeHtml(valueLabel)} by ${escapeHtml(rows[0].label)} to ${escapeHtml(rows.at(-1).label)}">${ticks}<polyline points="${points}" class="dash-line__path"/>${dots}${labels}</svg>`;
}
