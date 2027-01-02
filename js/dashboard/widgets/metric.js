import { createLoader, escapeHtml, formatNumber } from "./common.js?v=0.131.0-discover-language";

const LABEL = { count: "Count", sum: "Sum", avg: "Average", min: "Minimum", max: "Maximum" };

export function mount() {
  const load = createLoader();
  return {
    async update(context) {
      const { widget, body } = context;
      const { aggregation = "count", field, unit = "", precision = 0 } = widget.config;
      const dataset = await load(context);
      if (!dataset) return;
      const result = await context.data.aggregate(dataset, "metric", { aggregation, field });
      // No value is not zero: say so (spec §9.4).
      const value = result.value == null
        ? `<span class="dash-metric__none">No values</span>`
        : `${escapeHtml(formatNumber(result.value, aggregation === "count" ? 0 : precision))}${unit ? `<small>${escapeHtml(unit)}</small>` : ""}`;
      const detail = aggregation === "count" ? "records" : `${LABEL[aggregation]} of ${escapeHtml(field)}${result.missing ? ` · ${result.missing.toLocaleString()} without a value` : ""}`;
      body.innerHTML = `<div class="dash-metric"><strong class="dash-metric__value">${value}</strong><span class="dash-metric__detail">${detail}</span></div>`;
    },
    destroy() {},
  };
}
