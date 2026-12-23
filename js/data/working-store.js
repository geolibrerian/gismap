import { workingMetadata } from "./working-metadata.js?v=0.101.0-data";
import { captureSource, openSource, DATA_LIMITS } from "./source-provider.js?v=0.102.0-shapefile";
import { GeoJSONWriter } from "./output-writer.js?v=0.102.0-shapefile";

/** An analysis result is already in memory, so its file is bounded only against runaway sizes. */
const RESULT_BYTES = 256 * 1024 * 1024;
const SESSION_BYTES = 128 * 1024 * 1024;

/** Small, session-owned outputs. The engine owns committed file bytes; this store holds no feature arrays. */
export class WorkingStore {
  constructor(map, events) {
    this.map = map; this.events = events; this.active = null; this.jobs = new Set();
    events?.subscribe("layers:reset", () => this.cancel());
  }
  confirmReplace() {
    const temporary = (this.map.getLayers?.() || []).some((layer) => this.map.getLayerConfig?.(layer.uid)?.workingDataset);
    return !temporary || globalThis.confirm("This project contains temporary working layers. Save them as GeoJSON or export a .gisx package before replacing the project. Continue and discard the current layers?");
  }
  cancel() { for (const job of this.jobs) job.abort(); }
  async extract({ input, scope = "filtered", objectIds, where, output = {}, signal } = {}) {
    const uid = typeof input === "object" ? input.layerId : input;
    const complete = this.map.getLayerConfig?.(uid)?.workingDataset?.complete !== false; // Part of an incomplete result is still incomplete.
    const captured = captureSource(this.map, { uid, scope: input?.scope || scope, objectIds: input?.objectIds || objectIds, where });
    return this.#extract(async (writer, jobSignal) => {
      const source = await openSource(this.map, captured, { signal: jobSignal });
      for await (const batch of source.readPages({ maxFeatures: DATA_LIMITS.workingRows })) {
        jobSignal.throwIfAborted();
        writer.write(batch.features.map((feature) => ({ ...feature, properties: { ...feature.properties, __gismap_source_id: feature.properties?.__gismap_source_id ?? feature.id } })));
        this.events?.publish("working:progress", { completed: batch.completed, total: batch.total });
      }
      return { warnings: source.warnings, sourceRevision: source.sourceRevision };
    }, { title: String(output.title || `${captured.title} — ${captured.scope}`).slice(0, 160), operation: "extract", inputs: [uid], scope: captured.scope, capturedAt: captured.capturedAt, complete }, { signal, output });
  }
  /**
   * Adds a finished analysis result. It has been computed already and maps shared before working layers
   * existed must keep drawing theirs, so neither the feature limit nor the session budget for new
   * extractions applies, and several can finish at once.
   */
  async fromCollection(collection, { title = "Analysis result", operation, inputs = [], complete = true, warnings = [], signal } = {}) {
    return this.#run(async (writer, jobSignal) => {
      for (let start = 0; start < collection.features.length; start += DATA_LIMITS.pageRows) {
        jobSignal.throwIfAborted();
        writer.write(collection.features.slice(start, start + DATA_LIMITS.pageRows));
        await new Promise((resolve) => setTimeout(resolve, 0));
      }
      return { warnings };
    }, { title: String(title).slice(0, 160), operation, inputs: inputs.slice(0, 10).filter((id) => typeof id === "string"), complete }, { signal, maxFeatures: Infinity, maxBytes: RESULT_BYTES });
  }
  async #extract(produce, metadata, { signal, output }) {
    if (output.kind && output.kind !== "temporary") throw new Error("Choose a temporary layer, then save it as GeoJSON or in a .gisx package.");
    if (this.active) throw new Error("Another working-layer operation is running.");
    const retainedBytes = (this.map.getLayers?.() || []).reduce((sum, layer) => sum + (this.map.getLayerConfig?.(layer.uid)?.workingDataset ? this.map.getLocalAsset(layer.uid)?.size || 0 : 0), 0);
    if (retainedBytes + DATA_LIMITS.outputBytes > SESSION_BYTES) throw new Error("Working layers have reached the session memory budget. Save and remove an unused result before continuing.");
    this.active = true;
    try { return await this.#run(produce, metadata, { signal, maxFeatures: DATA_LIMITS.workingRows, maxBytes: DATA_LIMITS.outputBytes }); } finally { this.active = null; }
  }
  async #run(produce, metadata, { signal, maxFeatures, maxBytes }) {
    const controller = new AbortController();
    this.jobs.add(controller);
    const abort = () => controller.abort();
    signal?.addEventListener("abort", abort, { once: true });
    if (signal?.aborted) abort();
    const datasetId = crypto.randomUUID();
    const manifest = workingMetadata({ datasetId, ...metadata, complete: metadata.complete !== false, temporary: true, createdAt: new Date().toISOString() });
    const writer = new GeoJSONWriter({ maxFeatures, maxBytes, metadata: { name: metadata.title, gismapWorking: manifest } });
    let added;
    try {
      controller.signal.throwIfAborted();
      const details = await produce(writer, controller.signal);
      controller.signal.throwIfAborted();
      writer.setMetadata({ name: manifest.title, gismapWorking: { ...manifest, sourceRevision: details.sourceRevision ?? null, warnings: details.warnings || [] } });
      const count = writer.count;
      if (!count) return { datasetId: null, layer: null, featureCount: 0, complete: true, summary: "Zero matches. No layer was added." };
      const file = new File([writer.finish()], `${datasetId}.geojson`, { type: "application/geo+json" });
      added = await this.map.addLocalFile(file, `data/${datasetId}/features.geojson`);
      controller.signal.throwIfAborted();
      this.map.setTitle(added.uid, metadata.title);
      this.events?.publish("layer:changed", { uid: added.uid });
      return { datasetId, crs: "EPSG:4326", geometryType: added.geometryType || null, completeness: manifest.complete ? "complete" : "partial", layer: { id: added.uid, title: metadata.title }, featureCount: count, complete: manifest.complete, ...details,
        summary: `${metadata.title} · ${count.toLocaleString()} features · Temporary · ${manifest.complete ? "Complete" : "Incomplete"}` };
    } catch (error) {
      if (added) this.map.removeLayer(added.uid);
      throw error;
    } finally {
      writer.abort();
      signal?.removeEventListener("abort", abort);
      this.jobs.delete(controller);
    }
  }
}
