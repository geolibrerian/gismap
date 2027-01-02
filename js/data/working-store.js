import { limitError } from "./memory-budget.js?v=0.105.0-select";
import { wholeInstead } from "./select-plan.js?v=0.131.0-discover-language";
import { workingMetadata } from "./working-metadata.js?v=0.105.0-select";
import { captureSource, openSource, DATA_LIMITS } from "./source-provider.js?v=0.131.0-discover-language";
import { GeoJSONWriter } from "./output-writer.js?v=0.131.0-discover-language";

/** An analysis result is already in memory, so its file is bounded only against runaway sizes. */
const RESULT_BYTES = 256 * 1024 * 1024;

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
  async fromCollection(collection, { title = "Analysis result", operation, inputs = [], complete = true, warnings = [], lineage, signal } = {}) {
    return this.#run(async (writer, jobSignal) => {
      for (let start = 0; start < collection.features.length; start += DATA_LIMITS.pageRows) {
        jobSignal.throwIfAborted();
        writer.write(collection.features.slice(start, start + DATA_LIMITS.pageRows));
        await new Promise((resolve) => setTimeout(resolve, 0));
      }
      return { warnings, ...(lineage ? { lineage } : {}) };
    }, { title: String(title).slice(0, 160), operation, inputs: inputs.slice(0, 10).filter((id) => typeof id === "string"), complete }, { signal, maxFeatures: Infinity, maxBytes: RESULT_BYTES });
  }
  /** What a running analysis is doing: a phase and counts, never features, IDs or addresses. */
  progress({ operation, phase, label, checked = null, total = null, matches = null }) {
    this.events?.publish("analysis:progress", { operation, phase, label, checked, total, matches });
  }
  /**
   * Writes a result as it is produced. `produce(writer, signal)` awaits `writer.write(features)` per
   * batch and resolves with details, once its source is known to be complete; until then nothing is
   * attached. With `attach: false` the same bounded result is returned as a collection instead.
   */
  async fromProducer(produce, { title = "Analysis result", operation, inputs = [], signal, attach = true, onPhase } = {}) {
    return this.#exclusive(DATA_LIMITS.analysisBytes, () => this.#run(produce, { title: String(title).slice(0, 160), operation, inputs: inputs.slice(0, 10).filter((id) => typeof id === "string") },
      { signal, maxFeatures: DATA_LIMITS.workingRows, maxBytes: DATA_LIMITS.outputBytes, attach, onPhase }));
  }
  async #extract(produce, metadata, { signal, output }) {
    if (output.kind && output.kind !== "temporary") throw new Error("Choose a temporary layer, then save it as GeoJSON or in a .gisx package.");
    return this.#exclusive(DATA_LIMITS.outputBytes, () => this.#run(produce, metadata, { signal, maxFeatures: DATA_LIMITS.workingRows, maxBytes: DATA_LIMITS.outputBytes }));
  }
  /** One reading job at a time, refused before it reads anything when `bytes` more would not fit the session. */
  async #exclusive(bytes, run) {
    if (this.active) throw wholeInstead(new Error("Another working-layer operation is running."));
    const retainedBytes = (this.map.getLayers?.() || []).reduce((sum, layer) => sum + (this.map.getLayerConfig?.(layer.uid)?.workingDataset ? this.map.getLocalAsset(layer.uid)?.size || 0 : 0), 0);
    if (retainedBytes + bytes > DATA_LIMITS.sessionBytes) throw wholeInstead(limitError("session-memory", "Working layers have reached the session memory budget. Save and remove an unused result before continuing."));
    this.active = true;
    try { return await run(); } finally { this.active = null; }
  }
  async #run(produce, metadata, { signal, maxFeatures, maxBytes, attach = true, onPhase = () => {} }) {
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
      const count = writer.count;
      if (!count) return { datasetId: null, layer: null, featureCount: 0, complete: true, ...details, ...(attach ? {} : { collection: { type: "FeatureCollection", features: [] } }), summary: "Zero matches. No layer was added." };
      onPhase("writing");
      writer.setMetadata({ name: manifest.title, gismapWorking: workingMetadata({ ...manifest, sourceRevision: details.sourceRevision ?? null, warnings: details.warnings || [], lineage: details.lineage }) });
      if (!attach) {
        const { type, features } = JSON.parse(await writer.finish().text());
        controller.signal.throwIfAborted();
        return { datasetId: null, layer: null, featureCount: count, complete: manifest.complete, ...details, collection: { type, features } };
      }
      const file = new File([writer.finish()], `${datasetId}.geojson`, { type: "application/geo+json" });
      onPhase("adding");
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
