import { createFeatureCollection, featureCollectionToKml } from "./export-core.js?v=0.18.2";
import { GeoJSONWriter } from "../data/output-writer.js?v=0.101.0-data";
import { DATA_LIMITS } from "../data/source-provider.js?v=0.101.0-data";

let activeJob = null;
self.addEventListener("message", (event) => {
  const message = event.data ?? {};
  try {
    if (message.type === "start") {
      activeJob = { id: message.id, metadata: message.metadata ?? {}, format: message.format ?? "geojson", features: [], bytes: 0, count: 0 };
      if (activeJob.format === "geojson") activeJob.writer = new GeoJSONWriter({ maxBytes: DATA_LIMITS.fileBytes, metadata: activeJob.metadata });
      return;
    }
    if (!activeJob || message.id !== activeJob.id) return;
    if (message.type === "batch") {
      const features = message.features || [];
      if (activeJob.writer) activeJob.writer.write(features);
      else {
        for (const feature of features) {
          activeJob.bytes += new Blob([JSON.stringify(feature)]).size;
          const shapefile = activeJob.format === "shapefile";
          const maxBytes = shapefile ? DATA_LIMITS.shapefileBytes : DATA_LIMITS.conversionBytes;
          if (activeJob.bytes > maxBytes || activeJob.features.length >= DATA_LIMITS.conversionRows) {
            throw new Error(`${shapefile ? "A Shapefile" : "KML"} export is limited to ${DATA_LIMITS.conversionRows.toLocaleString("en-US")} features and ${maxBytes / 1024 / 1024} MB of data. Narrow the filter, or choose GeoJSON${shapefile ? " or KMZ" : ""}.`);
          }
          activeJob.features.push(feature);
        }
      }
      activeJob.count += features.length;
      self.postMessage({ type: "progress", id: activeJob.id, processed: activeJob.count });
    } else if (message.type === "cancel") {
      activeJob = null;
    } else if (message.type === "finish") {
      const { id, count: featureCount } = activeJob;
      if (activeJob.writer) self.postMessage({ type: "complete", id, blob: activeJob.writer.finish(), featureCount });
      else {
        const collection = createFeatureCollection(activeJob.features, activeJob.metadata);
        if (activeJob.format === "shapefile") self.postMessage({ type: "complete", id, collection, featureCount });
        else self.postMessage({ type: "complete", id, blob: new Blob([featureCollectionToKml(collection)], { type: "application/vnd.google-earth.kml+xml" }), featureCount });
      }
      activeJob = null;
    }
  } catch (error) {
    self.postMessage({ type: "error", id: message.id, message: error.message });
    activeJob = null;
  }
});
