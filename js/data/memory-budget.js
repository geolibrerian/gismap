// Estimated decoded sizes for geometry and attributes. These are allowances used to
// refuse work early, not measurements of the JavaScript heap: parsing, SDK rendering
// and geometry-library scratch space can still use more.
import { GisMapError } from "../gismap-errors.js?v=0.54.0-print";

// Per-value costs, set above what V8 used in docs/browser-gis-select-validation.md.
const SLOT = 8;
const ARRAY = 104;
const OBJECT = 64;
const KEY = 24;
const NUMBER = 16;
const STRING = 32;
// A position as V8 holds it, measured on 726,000 county outline vertices (about 95 bytes each in all).
const POSITION = 72;

/** An error that says which budget ran out: `limit` is also in `details` for callers of the public API. */
export function limitError(limit, message) {
  return Object.assign(new GisMapError("INVALID_SPEC", message, { details: { limit }, hint: message }), { limit });
}

/**
 * Estimated decoded bytes of plain data, without serializing it. Stops as soon as the
 * estimate passes `limit`, so the answer is then only "more than the limit".
 * Iterative, and bounded in depth and values, so cyclic input fails instead of hanging.
 */
export function estimateDecodedBytes(value, { limit = Infinity, maxDepth = 48, maxValues = 10_000_000 } = {}) {
  let bytes = 0;
  let values = 0;
  const stack = [];
  const visit = (item) => {
    if (++values > maxValues) throw limitError("geometry-memory", "The data holds too many values to check safely.");
    switch (typeof item) {
      case "number": bytes += NUMBER; return;
      case "string": bytes += STRING + item.length * 2; return;
      case "boolean": case "undefined": return;
      case "object": break;
      default: throw limitError("geometry-memory", `The data holds a ${typeof item}, which is not GeoJSON.`);
    }
    if (item === null) return;
    const list = Array.isArray(item);
    if (!list && Object.prototype.toString.call(item) !== "[object Object]") throw limitError("geometry-memory", "The data holds a value that is not GeoJSON.");
    if (stack.length >= maxDepth) throw limitError("geometry-memory", "The data is nested too deeply, or refers to itself.");
    const keys = list ? null : Object.keys(item);
    const length = list ? item.length : keys.length;
    bytes += list ? ARRAY + length * SLOT : OBJECT + length * KEY;
    // Positions are the bulk of the data: numbers in an array are stored in its slots.
    if (list && length <= 4 && item.every((entry) => typeof entry === "number")) { values += length; return; }
    if (length) stack.push({ item, keys, length, index: 0 });
  };
  visit(value);
  while (stack.length && bytes <= limit) {
    const frame = stack[stack.length - 1];
    if (frame.index === frame.length) { stack.pop(); continue; }
    const index = frame.index++;
    visit(frame.keys ? frame.item[frame.keys[index]] : frame.item[index]);
  }
  return bytes;
}

/**
 * Estimated decoded bytes of GeoJSON features, fast enough to run on every page of a layer:
 * vertices are counted from array lengths without reading them, and attributes are judged
 * from an even sample. For budgets and the memory panel; checks that must not miss a single
 * oversized value use estimateDecodedBytes.
 */
export function estimateFeaturesBytes(features, { sample = 100 } = {}) {
  let bytes = 0;
  const shape = (value) => {
    if (!Array.isArray(value)) return;
    bytes += ARRAY + value.length * SLOT;
    if (!Array.isArray(value[0])) return;
    // An array of positions: each is a small array of numbers held in its slots.
    if (typeof value[0][0] === "number") { bytes += value.length * (POSITION + value[0].length * SLOT); return; }
    for (const item of value) shape(item);
  };
  const geometry = (item) => {
    if (!item) return;
    bytes += OBJECT + 2 * KEY;
    if (item.geometries) item.geometries.forEach(geometry); else shape(item.coordinates);
  };
  for (const feature of features) geometry(feature?.geometry);
  const step = Math.max(1, Math.floor(features.length / sample));
  let attributes = 0;
  let sampled = 0;
  for (let index = 0; index < features.length; index += step, sampled++) {
    for (const value of Object.values(features[index]?.properties || {})) attributes += KEY + (typeof value === "string" ? STRING + value.length * 2 : NUMBER);
  }
  return Math.round(bytes + features.length * (2 * OBJECT + 4 * KEY) + (sampled ? attributes / sampled * features.length : 0));
}

/** Estimated bytes of one retained ID: its key string and its entry in a Set. */
export const retainedIdBytes = (key) => STRING + key.length * 2 + 48;

/** One job's estimated decoded data, by what holds it. Refuses an allocation before it is made. */
export class DecodedLedger {
  #held = new Map();
  constructor(limit) { this.limit = limit; this.peak = 0; }
  get total() { let sum = 0; for (const bytes of this.#held.values()) sum += bytes; return sum; }
  held(name) { return this.#held.get(name) || 0; }
  /** What `name` could grow to with everything else as it is. */
  available(name) { return this.limit - this.total + (this.#held.get(name) || 0); }
  set(name, bytes, message) {
    if (bytes > this.available(name)) throw limitError("geometry-memory", message);
    this.#held.set(name, bytes);
    this.peak = Math.max(this.peak, this.total);
  }
  release(name) { this.#held.delete(name); }
  clear() { this.#held.clear(); }
}
