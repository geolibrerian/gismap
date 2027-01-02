import { DATA_LIMITS, featureKey } from "./source-provider.js?v=0.131.0-discover-language";

/** Explicit selections contain only stable keys, never feature geometries. */
export class SelectionStore {
  #layers = new Map();
  constructor(events, { limit = DATA_LIMITS.selectionRows } = {}) {
    this.events = events; this.limit = limit;
    events?.subscribe("layer:removed", ({ uid }) => this.clear({ layerId: uid }));
    events?.subscribe("layers:reset", () => { this.#layers.clear(); events.publish("selection:changed", { layerId: null, count: 0 }); });
  }
  has(layerId, id) { return this.#layers.get(layerId)?.has(featureKey(id)) || false; }
  count(layerId) { return this.#layers.get(layerId)?.size || 0; }
  update({ layerId, objectIds = [], mode = "replace" }) {
    if (!layerId) throw new Error("Choose a target layer for the selection.");
    if (!["replace", "add", "subtract", "intersect"].includes(mode)) throw new Error("Unsupported selection operation.");
    if (objectIds.length > this.limit) throw new Error("Too many selected records. Narrow the filter or selection.");
    const incoming = new Map(objectIds.map((id) => [featureKey(id), id]));
    const next = mode === "replace" ? incoming : new Map(this.#layers.get(layerId));
    if (mode === "add") for (const [key, id] of incoming) next.set(key, id);
    if (mode === "subtract") for (const key of incoming.keys()) next.delete(key);
    if (mode === "intersect") for (const key of next.keys()) if (!incoming.has(key)) next.delete(key);
    const otherCount = [...this.#layers].reduce((sum, [id, ids]) => sum + (id === layerId ? 0 : ids.size), 0);
    if (next.size + otherCount > this.limit) throw new Error("Too many selected records. Narrow the filter or selection.");
    if (next.size) this.#layers.set(layerId, next); else this.#layers.delete(layerId);
    this.events?.publish("selection:changed", { layerId, count: next.size });
    return { layerId, count: next.size };
  }
  clear({ layerId }) { this.#layers.delete(layerId); this.events?.publish("selection:changed", { layerId, count: 0 }); }
  snapshot({ layerId }) { return Object.freeze({ layerId, scope: "selected", objectIds: Object.freeze([...(this.#layers.get(layerId)?.values() || [])]) }); }
}
