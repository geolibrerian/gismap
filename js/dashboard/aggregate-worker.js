// Module worker: dashboard aggregations off the main thread for large data.
import { runAggregation } from "./aggregate.js?v=0.1.0-dashboard3";

const datasets = new Map();

self.onmessage = ({ data }) => {
  const { id, type } = data || {};
  try {
    if (type === "load") { datasets.set(data.key, data.rows); self.postMessage({ id, ok: true }); return; }
    if (type === "drop") { datasets.delete(data.key); self.postMessage({ id, ok: true }); return; }
    const rows = datasets.get(data.key);
    if (!rows) throw new Error("The data for this aggregation is no longer loaded.");
    self.postMessage({ id, ok: true, result: runAggregation({ kind: data.kind, rows, options: data.options }) });
  } catch (error) {
    self.postMessage({ id, ok: false, error: error.message });
  }
};
