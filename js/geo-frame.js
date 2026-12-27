// Coordinate helpers for 3D data on a web map: projection definitions for proj4,
// unit factors, and a local east-north-up frame in metres around an origin.
// proj4 itself loads only when a layer needs it (see loadProj4).
import { loadUmdLibrary } from "./umd-loader.js?v=0.102.2-umd-loader";

const PROJ4_URL = "https://cdn.jsdelivr.net/npm/proj4@2.12.1/dist/proj4.js";
const EARTH_CIRCUMFERENCE = 40075016.68557849;
export const US_SURVEY_FOOT = 1200 / 3937;
export const INTERNATIONAL_FOOT = 0.3048;

/** A proj4 definition for codes it can be built from without a lookup, else null. */
export function builtinProjection(code) {
  const epsg = Number(String(code).replace(/^EPSG:/i, ""));
  if (epsg === 4326 || epsg === 4269 || epsg === 4979) return "+proj=longlat +datum=WGS84 +no_defs";
  if (epsg === 3857 || epsg === 900913) return "+proj=merc +a=6378137 +b=6378137 +lat_ts=0 +lon_0=0 +x_0=0 +y_0=0 +k=1 +units=m +nadgrids=@null +no_defs";
  if (epsg >= 32601 && epsg <= 32660) return `+proj=utm +zone=${epsg - 32600} +datum=WGS84 +units=m +no_defs`;
  if (epsg >= 32701 && epsg <= 32760) return `+proj=utm +zone=${epsg - 32700} +south +datum=WGS84 +units=m +no_defs`;
  // NAD83 / UTM zones 1–23N, and NAD83(2011) / UTM 59N–60N, 1N–19N.
  if (epsg >= 26901 && epsg <= 26923) return `+proj=utm +zone=${epsg - 26900} +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +units=m +no_defs`;
  if (epsg >= 6328 && epsg <= 6348) return `+proj=utm +zone=${epsg <= 6329 ? epsg - 6269 : epsg - 6329} +ellps=GRS80 +units=m +no_defs`;
  return null;
}

/** Metres per unit of a proj4 definition or WKT ("m", "ft", "us-ft", or a definition string). */
export function unitFactor(definition) {
  const textValue = String(definition || "");
  // WKT: the projected CRS's own UNIT is the last one inside PROJCS.
  const projcs = textValue.match(/PROJCS\[[\s\S]*\]/)?.[0];
  if (projcs) {
    const declared = [...projcs.matchAll(/UNIT\["[^"]*",\s*([\d.]+)/g)].at(-1)?.[1];
    if (declared) return Number(declared);
  }
  if (textValue === "us-ft" || /\+units=us-ft|US survey foot|Foot_US|foot_survey_us/i.test(textValue)) return US_SURVEY_FOOT;
  if (textValue === "ft" || /\+units=ft|"Foot"|Foot\b|"foot"|international foot/i.test(textValue)) return INTERNATIONAL_FOOT;
  const toMeter = textValue.match(/\+to_meter=([\d.]+)/);
  return toMeter ? Number(toMeter[1]) : 1;
}

/** Longitude and latitude as 0–1 Web Mercator units (x east, y south), as MapLibre uses. */
export const mercator = (lon, lat) => [(lon + 180) / 360, (1 - Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360)) / Math.PI) / 2];
/** The longitude and latitude of 0–1 Web Mercator units. */
export const fromMercator = (x, y) => [x * 360 - 180, (Math.atan(Math.sinh(Math.PI * (1 - 2 * y))) * 180) / Math.PI];
/** Mercator units per metre at a latitude, as MapLibre's meterInMercatorCoordinateUnits. */
export const mercatorScale = (lat) => 1 / (EARTH_CIRCUMFERENCE * Math.cos((lat * Math.PI) / 180));

/** A local frame around `origin` [lon, lat]: toLocal(lon, lat, z) → [east, north, up] in metres. */
export function localFrame([originLon, originLat]) {
  const [ox, oy] = mercator(originLon, originLat);
  const scale = mercatorScale(originLat);
  return {
    origin: [originLon, originLat],
    mercatorOrigin: [ox, oy],
    mercatorScale: scale,
    toLocal(lon, lat, z = 0) {
      const [x, y] = mercator(lon, lat);
      return [(x - ox) / scale, -(y - oy) / scale, z];
    },
  };
}

/** proj4js from a pinned CDN build, loaded once. */
export function loadProj4() {
  return loadUmdLibrary({ url: PROJ4_URL, name: "proj4", ready: (value) => typeof value === "function", failure: "proj4 could not be downloaded." });
}

/**
 * A converter from a CRS to longitude/latitude: { forward(x, y) → [lon, lat], inverse(lon, lat) → [x, y], definition, unitFactor }.
 * `crs` is "EPSG:<code>", a proj4 string, or WKT. Unknown EPSG codes are looked up on epsg.io.
 */
export async function projectionFor(crs, { fetchImpl = globalThis.fetch } = {}) {
  let definition = String(crs || "").trim();
  if (!definition) throw new Error("This data has no coordinate system. Give its CRS, such as EPSG:26910.");
  const code = definition.match(/^EPSG:(\d+)$/i)?.[1];
  if (code) {
    definition = builtinProjection(code);
    if (!definition) {
      const response = await fetchImpl(`https://epsg.io/${code}.proj4`);
      if (!response.ok) throw new Error(`EPSG:${code} could not be looked up (HTTP ${response.status}).`);
      definition = (await response.text()).trim();
      if (!definition.startsWith("+")) throw new Error(`EPSG:${code} is not a known coordinate system.`);
    }
  }
  if (/^\+proj=longlat/.test(definition)) return { forward: (x, y) => [x, y], inverse: (lon, lat) => [lon, lat], definition, unitFactor: 1 };
  const proj4 = await loadProj4();
  const converter = proj4(definition, "EPSG:4326");
  return { forward: (x, y) => converter.forward([x, y]), inverse: (lon, lat) => converter.inverse([lon, lat]), definition, unitFactor: unitFactor(definition) };
}
