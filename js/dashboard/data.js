// Data access for Dashboard Studio (spec §8). Widgets never load data
// themselves: they ask this manager for a data source's records under a where
// clause. Identical requests share one query and one cached result, at most
// four queries run at once, and a superseded request is dropped when it
// returns. Large aggregations run in a module worker.
import { runAggregation } from "./aggregate.js?v=0.4.0-styles";
import { resolveLayer } from "./commands.js?v=0.131.0-discover-language";

const MAX_CONCURRENT = 4;
const WORKER_THRESHOLD = 20_000;
const CACHE_LIMIT = 40;

/** Capabilities a map-layer source offers (spec §8.2), so the editor can block impossible pairings. */
export const MAP_LAYER_CAPABILITIES = Object.freeze(["schema", "query", "aggregate", "uniqueValues", "count", "refresh", "cancel"]);

export class DashboardData {
  #cache = new Map();
  #active = 0;
  #waiting = [];
  #worker = null;
  #workerLoaded = new Set();
  #pending = new Map();
  #sequence = 0;
  queries = 0; // network/engine queries actually issued, for tests and the status line

  /** `layers()` returns live map layers as plain data (see DashboardSession). */
  constructor({ mapController, layers, documentRef = globalThis.document } = {}) {
    this.mapController = mapController;
    this.layers = layers;
    this.document = documentRef;
  }

  layerFor(source) { return resolveLayer(source, this.layers() || []); }

  /**
   * Records for a data source: { rows, objectIdField, partial, fetchedAt, key, layer }.
   * Throws with a readable message when the layer is missing or fails.
   */
  records(source, where = null) {
    const layer = this.layerFor(source);
    if (!layer) return Promise.reject(Object.assign(new Error(`“${source?.title || "This data"}” isn't on the map. Add it in GISMap Online to see its data.`), { status: "unavailable" }));
    // The layer's own filter is part of the key: changing it on the map fetches again.
    const key = `${layer.uid}\u0000${where || ""}\u0000${layer.where || ""}`;
    const cached = this.#cache.get(key);
    if (cached) return cached;
    const promise = this.#limited(async () => {
      this.queries += 1;
      const loaded = await this.mapController.loadLayer(layer.uid, { allowTruncated: true });
      const response = await this.mapController.queryFeatures(layer.uid, { where: where || undefined, outFields: ["*"], returnGeometry: false }, { layerDefaults: true });
      const rows = (response.features || []).map((feature) => feature.attributes || {});
      return { rows, objectIdField: loaded?.objectIdField || layer.objectIdField || null, partial: Boolean(response.exceededTransferLimit || loaded?.truncated), fetchedAt: new Date().toISOString(), key, layer };
    });
    this.#cache.set(key, promise);
    promise.catch(() => this.#cache.delete(key));
    if (this.#cache.size > CACHE_LIMIT) this.#forget(this.#cache.keys().next().value);
    return promise;
  }

  /** An aggregation over a records() result; large data goes to the worker. */
  async aggregate(dataset, kind, options = {}) {
    if (dataset.rows.length < WORKER_THRESHOLD || !this.#ensureWorker()) return runAggregation({ kind, rows: dataset.rows, options });
    if (!this.#workerLoaded.has(dataset.key)) {
      await this.#post({ type: "load", key: dataset.key, rows: dataset.rows });
      this.#workerLoaded.add(dataset.key);
    }
    return this.#post({ type: "aggregate", key: dataset.key, kind, options });
  }

  /** One record with its geometry, for zooming to a table row. */
  async feature(source, objectIdField, id) {
    const layer = this.layerFor(source);
    if (!layer || !objectIdField || id == null) return null;
    const where = `${objectIdField} = ${typeof id === "number" ? id : `'${String(id).replaceAll("'", "''")}'`}`;
    const response = await this.mapController.queryFeatures(layer.uid, { where, outFields: ["*"], returnGeometry: true }, { layerDefaults: false });
    return response.features?.[0] ? { ...response.features[0], layerUid: layer.uid, layerTitle: layer.title } : null;
  }

  /** Forget cached results (all, or one data source's) so the next request queries again. */
  invalidate(source = null) {
    const uid = source ? this.layerFor(source)?.uid : null;
    for (const key of [...this.#cache.keys()]) if (!uid || key.startsWith(`${uid}\u0000`)) this.#forget(key);
  }

  destroy() {
    this.#cache.clear();
    this.#worker?.terminate();
    this.#worker = null;
    this.#pending.forEach(({ reject }) => reject(new Error("The dashboard closed.")));
    this.#pending.clear();
  }

  #forget(key) {
    this.#cache.delete(key);
    if (this.#workerLoaded.delete(key)) this.#post({ type: "drop", key }).catch(() => {});
  }

  async #limited(task) {
    if (this.#active >= MAX_CONCURRENT) await new Promise((resolve) => this.#waiting.push(resolve));
    this.#active += 1;
    try { return await task(); } finally {
      this.#active -= 1;
      this.#waiting.shift()?.();
    }
  }

  #ensureWorker() {
    if (this.#worker) return true;
    if (typeof Worker !== "function") return false;
    try {
      this.#worker = new Worker(new URL("./aggregate-worker.js?v=0.4.0-styles", import.meta.url), { type: "module" });
      this.#worker.onmessage = ({ data }) => {
        const pending = this.#pending.get(data.id);
        if (!pending) return;
        this.#pending.delete(data.id);
        data.ok ? pending.resolve(data.result) : pending.reject(new Error(data.error));
      };
      this.#worker.onerror = () => { this.#worker = null; };
      return true;
    } catch { return false; }
  }

  #post(message) {
    const id = ++this.#sequence;
    return new Promise((resolve, reject) => {
      this.#pending.set(id, { resolve, reject });
      this.#worker.postMessage({ ...message, id });
    });
  }
}
