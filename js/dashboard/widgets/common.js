// Shared data handling for widget modules: one place that loads a widget's
// records, drops superseded results, keeps the last good result (marked stale)
// when a refresh fails, and writes the transparency note (spec §9.4).

export { escapeHtml } from "../renderer.js?v=0.131.0-discover-language";

export const formatNumber = (value, precision = 0) => value == null ? "—" : Number(value).toLocaleString(undefined, { minimumFractionDigits: precision, maximumFractionDigits: precision });

/** A loader for one widget. `load(context)` resolves to the dataset, or null if a newer request replaced it. */
export function createLoader() {
  let generation = 0;
  let last = null;
  return async function load(context) {
    const mine = ++generation;
    const { source, where, filters, widget, widgetFilter } = context;
    if (widgetFilter?.error) {
      context.setStatus("error", widgetFilter.error);
      context.body.innerHTML = `<div class="dash-setup dash-setup--error"><p>${escapeText(widgetFilter.error)}</p></div>`;
      return null;
    }
    const note = (dataset) => noteFor(dataset, filters, widget, widgetFilter?.label);
    context.setStatus("loading", last ? note(last) : "");
    try {
      const dataset = await context.data.records(source, where);
      if (mine !== generation) return null;
      last = dataset;
      context.setStatus(dataset.partial ? "partial" : "current", note(dataset));
      return dataset;
    } catch (error) {
      if (mine !== generation) return null;
      if (last) {
        context.setStatus("stale", `Showing the last data that loaded: ${error.message}`);
        return last;
      }
      context.setStatus(error.status === "unavailable" ? "unavailable" : "error", error.message);
      context.body.innerHTML = `<div class="dash-setup dash-setup--error"><p>${escapeText(error.message)}</p></div>`;
      return null;
    }
  };
}

const escapeText = (value) => String(value ?? "").replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);

function noteFor(dataset, filters = [], widget, ownLabel = "") {
  const applied = filters.filter((filter) => filter.owner !== widget.id);
  const parts = [`${dataset.rows.length.toLocaleString()} records`, dataset.layer?.title ? `from ${dataset.layer.title}` : ""];
  if (ownLabel) parts.push(`this widget: ${ownLabel}`);
  if (applied.length) parts.push(`filtered by ${applied.map((filter) => `${filter.field} = ${filter.label}`).join("; ")}`);
  if (dataset.partial) parts.push("partial: the source sent only part of its records");
  return parts.filter(Boolean).join(" · ");
}
