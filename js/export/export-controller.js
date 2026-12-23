import { captureSource, openSource } from "../data/source-provider.js?v=0.101.0-data";
import { graphicToGeoJSONFeature, safeExportName } from "./export-core.js?v=0.18.2";

const DRAWINGS_UID = "__gismap_drawings__";
const FORMAT_DETAILS = {
  geojson: { extension: "geojson", label: "GeoJSON" },
  kml: { extension: "kml", label: "KML" },
  kmz: { extension: "kmz", label: "KMZ" },
  shapefile: { extension: "zip", label: "zipped Shapefile" },
};

function downloadBlob(blob, fileName) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = fileName;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 5000);
}

export class ExportController {
  constructor(events, mapController) {
    this.events = events;
    this.mapController = mapController;
    this.activeJob = null;
  }

  listExportableLayers() {
    const layers = this.mapController.getLayers().map((root) => {
      const layer = this.mapController.getQueryableLayer(root.uid);
      return layer ? { uid: root.uid, title: layer.title || root.title || "Untitled layer", kind: "layer" } : null;
    }).filter(Boolean);
    if (this.mapController.hasDrawings()) {
      layers.unshift({ uid: DRAWINGS_UID, title: "Drawings", kind: "drawings" });
    }
    return layers;
  }

  cancel() {
    const job = this.activeJob;
    if (!job) return false;
    job.abortController.abort();
    job.worker?.terminate();
    this.activeJob = null;
    this.events.publish("export:cancelled", { id: job.id });
    return true;
  }

  async exportLayer({ uid, scope = "filtered", fileName, format = "geojson", objectIds } = {}) {
    if (this.activeJob) throw new Error("Another export is already running.");
    const formatDetails = FORMAT_DETAILS[format];
    if (!formatDetails) throw new Error("That export format is not supported.");
    const drawings = uid === DRAWINGS_UID;
    const root = drawings ? null : this.mapController.getLayer(uid);
    let layer = drawings || !root ? null : this.mapController.getQueryableLayer(uid);
    if (!drawings && !layer) throw new Error("This layer does not expose queryable vector features.");
    // Capture the viewport before any asynchronous preparation.
    const snapshot = drawings ? null : captureSource(this.mapController, { uid, scope, objectIds: objectIds ?? (scope === "selected" ? this.mapController.selection?.snapshot({ layerId: layer.uid }).objectIds : undefined) });

    const id = globalThis.crypto?.randomUUID?.() ?? `export-${Date.now()}`;
    let worker;
    const abortController = new AbortController();
    const title = drawings ? "Drawings" : layer.title || root?.title || "layer";
    const baseName = safeExportName(fileName || title);
    const outputName = `${baseName}.${formatDetails.extension}`;
    const job = { id, worker: null, abortController };
    this.activeJob = job;
    this.events.publish("export:start", { id, title, scope, format });

    try {
      // Reserve the job before loading so Cancel and the single-job guard work here too.
      this.#assertActive(job);
      const source = snapshot ? await this.#wait(job, openSource(this.mapController, snapshot, { signal: abortController.signal })) : null;
      this.#assertActive(job);
      worker = job.worker = new Worker(new URL("./export-worker.js?v=0.101.0-data", import.meta.url), { type: "module" });
      const workerFailed = (event) => {
        job.error = new Error(event.message || "The export worker failed.");
        abortController.abort();
      };
      worker.addEventListener("error", workerFailed);
      worker.addEventListener("messageerror", workerFailed);
      worker.addEventListener("message", (event) => {
        if (event.data?.id === id && event.data.type === "error") workerFailed({ message: event.data.message });
      });
      worker.postMessage({ type: "start", id, metadata: { name: title }, format });
      let retrieved = 0;
      let total = 0;

      if (drawings) {
        const features = this.mapController.getDrawGraphicsForExport(scope).map(graphicToGeoJSONFeature);
        retrieved = features.length;
        total = features.length;
        await this.#workerRequest(job, { type: "batch", id, features }, "progress");
        this.events.publish("export:progress", { id, stage: "retrieving", completed: retrieved, total });
      } else {
        const pages = source.readPages();
        try {
          while (true) {
            const next = await this.#wait(job, pages.next());
            if (next.done) break;
            this.#assertActive(job);
            const batch = next.value;
            retrieved = batch.completed;
            total = batch.total;
            await this.#workerRequest(job, { type: "batch", id, features: batch.features }, "progress");
            this.events.publish("export:progress", { id, stage: "retrieving", completed: retrieved, total });
          }
        } finally { void pages.return().catch(() => {}); }
      }

      this.#assertActive(job);
      this.events.publish("export:progress", { id, stage: "packaging", completed: retrieved, total: retrieved });
      const result = await this.#workerRequest(job, { type: "finish", id }, "complete");
      this.#assertActive(job);
      const blob = await this.#wait(job, this.#packageResult(result, format, baseName));
      this.#assertActive(job);
      downloadBlob(blob, outputName);
      this.events.publish("export:complete", { id, title, format, formatLabel: formatDetails.label, fileName: outputName, featureCount: result.featureCount });
      return result;
    } catch (error) {
      if (!job.error && (error?.name === "AbortError" || this.activeJob !== job)) return null;
      this.events.publish("export:error", { id, error });
      throw error;
    } finally {
      worker?.terminate();
      if (this.activeJob === job) this.activeJob = null;
    }
  }

  // Some adapters/libraries do not observe AbortSignal. Stop waiting for them,
  // consume late rejections, and never publish their late results.
  #wait(job, promise) {
    const signal = job.abortController.signal;
    return new Promise((resolve, reject) => {
      const abort = () => reject(job.error || new DOMException("Export cancelled", "AbortError"));
      signal.addEventListener("abort", abort, { once: true });
      Promise.resolve(promise).then(resolve, reject).finally(() => signal.removeEventListener("abort", abort));
      if (signal.aborted) abort();
    });
  }

  async #workerRequest(job, message, responseType) {
    this.#assertActive(job);
    let receive;
    const response = new Promise((resolve) => {
      receive = (event) => {
        if (event.data?.id === job.id && event.data.type === responseType) resolve(event.data);
      };
      job.worker.addEventListener("message", receive);
    });
    try {
      job.worker.postMessage(message);
      return await this.#wait(job, response);
    } finally {
      job.worker.removeEventListener("message", receive);
    }
  }

  #assertActive(job) {
    if (job.error) throw job.error;
    if (this.activeJob !== job || job.abortController.signal.aborted) {
      throw new DOMException("Export cancelled", "AbortError");
    }
  }

  async #packageResult(result, format, baseName) {
    if (format === "geojson" || format === "kml") return result.blob;
    if (format === "kmz") {
      if (!globalThis.JSZip) throw new Error("KMZ packaging library is unavailable.");
      const archive = new globalThis.JSZip();
      archive.file("doc.kml", await result.blob.text());
      return archive.generateAsync({ type: "blob", compression: "DEFLATE" });
    }
    if (!globalThis.shpwrite?.zip) throw new Error("Shapefile export library is unavailable.");
    const output = await globalThis.shpwrite.zip(result.collection, {
      folder: baseName,
      filename: baseName,
      outputType: "blob",
      compression: "STORE",
      types: { point: "points", polygon: "polygons", polyline: "lines" },
    });
    return output instanceof Blob ? output : new Blob([output], { type: "application/zip" });
  }
}
