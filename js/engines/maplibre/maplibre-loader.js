// Loads MapLibre GL JS only when the MapLibre engine is selected, from a
// pinned CDN build, so the ArcGIS engine never downloads it (and vice versa).
import { loadUmdLibrary } from "../../umd-loader.js?v=0.102.2-umd-loader";

const VERSION = "5.24.0";
const SCRIPT_URL = `https://unpkg.com/maplibre-gl@${VERSION}/dist/maplibre-gl.js`;
const CSS_URL = `https://unpkg.com/maplibre-gl@${VERSION}/dist/maplibre-gl.css`;

export async function loadMaplibre() {
  if (globalThis.maplibregl?.Map) return globalThis.maplibregl;
  if (typeof document === "undefined") throw new Error("The MapLibre map engine needs a browser document.");
  if (!document.querySelector(`link[href="${CSS_URL}"]`)) {
    const link = document.createElement("link");
    link.rel = "stylesheet";
    link.href = CSS_URL;
    link.dataset.gismapMaplibre = "";
    document.head.append(link);
  }
  return loadUmdLibrary({ url: SCRIPT_URL, name: "maplibregl", ready: (value) => Boolean(value?.Map), failure: "MapLibre GL JS did not load. Check the network connection." });
}
