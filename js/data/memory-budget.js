// Estimated decoded sizes for geometry and attributes. These are allowances used to
// refuse work early, not measurements of the JavaScript heap: parsing, SDK rendering
// and geometry-library scratch space can still use more.
import { GisMapError } from "../gismap-errors.js?v=0.54.0-print";

// Per-value costs, set above what V8 used.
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
 * Estimated decoded bytes of GeoJSON features, fast enough to run on every page of a layer:
 * vertices are counted from array lengths without reading them, and attributes are judged
 * from an even sample.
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
