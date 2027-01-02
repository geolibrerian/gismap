import { createLoader, escapeHtml } from "./common.js?v=0.131.0-discover-language";

export function mount(initial) {
  const load = createLoader();
  let current = initial;
  let values = [];
  initial.body.addEventListener("change", (event) => {
    const select = event.target.closest("select[data-filter]");
    if (!select) return;
    const { widget, source } = current;
    if (select.value === "") {
      current.dispatch("dashboard.clearFilters", { owner: widget.id });
      current.bus.publish("filter.cleared", { source: widget.id, payload: { sourceId: source.id } });
      return;
    }
    const value = values[Number(select.value)]?.value;
    if (value == null) return;
    const result = current.dispatch("dashboard.setFilter", { id: `${widget.id}:value`, sourceId: source.id, field: widget.config.field, op: "in", values: [value], owner: widget.id, label: String(value) });
    if (!result.ok) current.setStatus("error", `${result.error} ${result.hint || ""}`.trim());
    else current.bus.publish("filter.changed", { source: widget.id, payload: { sourceId: source.id, field: widget.config.field, values: [value] } });
  });

  return {
    async update(context) {
      current = context;
      const dataset = await load(context);
      if (!dataset || current !== context) return;
      const { widget, body, dashboard } = context;
      values = await context.data.aggregate(dataset, "distinct", { field: widget.config.field, limit: 300 });
      const active = dashboard.filters.find((filter) => filter.owner === widget.id);
      const selected = active ? values.findIndex((item) => String(item.value) === String(active.values?.[0])) : -1;
      const label = `${widget.config.title || "Filter"}: ${widget.config.field}`;
      body.innerHTML = `<label class="dash-filter"><span class="dash-sr-only">${escapeHtml(label)}</span><select data-filter data-interactive aria-label="${escapeHtml(label)}"><option value="">All ${escapeHtml(widget.config.field)} (${values.length}${values.length === 300 ? "+" : ""})</option>${values.map((item, index) => `<option value="${index}"${index === selected ? " selected" : ""}>${escapeHtml(item.value)} (${item.count.toLocaleString()})</option>`).join("")}</select></label>`;
    },
    destroy() {},
  };
}
