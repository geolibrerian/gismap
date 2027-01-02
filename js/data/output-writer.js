import { limitError } from "./memory-budget.js?v=0.105.0-select";
import { DATA_LIMITS } from "./source-provider.js?v=0.131.0-discover-language";

/** Small-output fallback: encoded Blob chunks, never a second feature collection. */
export class GeoJSONWriter {
  constructor({ maxBytes = DATA_LIMITS.outputBytes, maxFeatures = DATA_LIMITS.outputRows, metadata = {} } = {}) {
    this.maxBytes = maxBytes; this.maxFeatures = maxFeatures;
    this.parts = [new Blob([JSON.stringify({ type: "FeatureCollection", ...metadata }).slice(0, -1) + ',"features":['])];
    this.bytes = this.parts[0].size + 2;
    this.count = 0;
  }
  write(features) {
    if (!this.parts) throw new Error("The writer is closed.");
    // One Blob a call: a layer of 100,000 points should not make 100,000 of them.
    const texts = [];
    let length = 0;
    for (const feature of features) {
      if (this.count >= this.maxFeatures) throw limitError("output-size", `The output exceeds the feature limit of ${this.maxFeatures.toLocaleString("en-US")}. Narrow the filter or selection.`);
      const text = `${this.count ? "," : ""}${JSON.stringify(feature)}`;
      length += text.length; // At most the encoded size, which is checked below.
      if (this.bytes + length > this.maxBytes) throw this.#tooLarge();
      texts.push(text); this.count++;
    }
    if (!texts.length) return;
    const part = new Blob(texts);
    if (this.bytes + part.size > this.maxBytes) throw this.#tooLarge();
    this.parts.push(part); this.bytes += part.size;
  }
  #tooLarge() { return limitError("output-size", `The output exceeds the ${Math.round(this.maxBytes / 1024 / 1024)} MiB memory budget. Narrow the filter or area.`); }
  setMetadata(metadata) {
    if (!this.parts) throw new Error("The writer is closed.");
    const header = new Blob([JSON.stringify({ type: "FeatureCollection", ...metadata }).slice(0, -1) + ',"features":[']);
    const bytes = this.bytes - this.parts[0].size + header.size;
    if (bytes > this.maxBytes) throw new Error("Output metadata exceeds the memory budget.");
    this.parts[0] = header;
    this.bytes = bytes;
  }
  finish() {
    if (!this.parts) throw new Error("The writer is closed.");
    const blob = new Blob([...this.parts, "]}"], { type: "application/geo+json" });
    this.parts = null;
    return blob;
  }
  abort() { this.parts = null; }
}
