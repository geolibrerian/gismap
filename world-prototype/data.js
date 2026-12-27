// The user's own data in the scene: GeoJSON and feature layers, laid on the ground or raised by a number.
import { frameAt, along, toEcef } from "./globe.js";
import { columnRing, FLAG, Solid } from "./shapes.js";
import { ELEVATION_RAMP, rgbOf } from "../js/pointcloud-color.js?v=0.108.0-captures";

export const MOST = 20000;
const COLORS = ["#e4572e", "#2e86ab", "#f2a541", "#6a4c93", "#3a7d44"];

/** The address that gives a layer as GeoJSON. */
export function geoJsonAddress(url, where = "") {
  if (!/\/(FeatureServer|MapServer)\/\d+\/?(\?.*)?$/i.test(url)) return url;
  const query = new URLSearchParams({ where: where || "1=1", outFields: "*", outSR: "4326", f: "geojson", resultRecordCount: "2000", geometryPrecision: "6" });
  return `${url.split("?")[0].replace(/\/$/, "")}/query?${query}`;
}
const degrees = ([x, y]) => Math.abs(x) <= 180.001 && Math.abs(y) <= 90.001;

/** GeoJSON as World uses it: { title, features: [{ kind, rings, properties }], box, fields: [{ name, low, high }], left }. */
export function readData(json, title = "Data") {
  const list = json?.type === "FeatureCollection" ? json.features : json?.type === "Feature" ? [json] : json?.type && (json.coordinates || json.geometries) ? [{ geometry: json, properties: {} }] : null;
  if (!Array.isArray(list)) throw new Error("This file is not GeoJSON.");
  const features = [], box = [Infinity, Infinity, -Infinity, -Infinity], spans = new Map(); let left = 0;
  const add = (kind, rings, properties) => {
    const clean = rings.map((ring) => ring.filter((place) => Array.isArray(place) && place.length >= 2 && place.slice(0, 2).every(Number.isFinite))).filter((ring) => ring.length > (kind === "area" ? 2 : kind === "line" ? 1 : 0));
    if (!clean.length) return;
    if (!clean[0].every(degrees)) throw new Error("This GeoJSON is not in longitude and latitude. Convert it to EPSG:4326 first.");
    if (features.length >= MOST) { left++; return; }
    const own = [Infinity, Infinity, -Infinity, -Infinity];
    for (const ring of clean) for (const [x, y] of ring) { own[0] = Math.min(own[0], x); own[1] = Math.min(own[1], y); own[2] = Math.max(own[2], x); own[3] = Math.max(own[3], y); }
    for (let i = 0; i < 2; i++) { box[i] = Math.min(box[i], own[i]); box[i + 2] = Math.max(box[i + 2], own[i + 2]); }
    features.push({ kind, rings: clean, box: own, properties });
  };
  const shape = (geometry, properties) => {
    const c = geometry?.coordinates;
    switch (geometry?.type) {
      case "Point": add("point", [[c]], properties); break;
      case "MultiPoint": c.forEach((place) => add("point", [[place]], properties)); break;
      case "LineString": add("line", [c], properties); break;
      case "MultiLineString": c.forEach((line) => add("line", [line], properties)); break;
      case "Polygon": add("area", c, properties); break;
      case "MultiPolygon": c.forEach((rings) => add("area", rings, properties)); break;
      case "GeometryCollection": geometry.geometries?.forEach((part) => shape(part, properties)); break;
      default:
    }
  };
  for (const feature of list) {
    const properties = feature?.properties || {}, before = features.length;
    shape(feature?.geometry, properties);
    if (features.length > before) for (const [name, value] of Object.entries(properties)) if (typeof value === "number" && Number.isFinite(value)) { const span = spans.get(name) || { name, low: value, high: value, count: 0 }; span.low = Math.min(span.low, value); span.high = Math.max(span.high, value); span.count++; spans.set(name, span); }
  }
  if (!features.length) throw new Error("There are no shapes in this data.");
  return { title, features, box, left, fields: [...spans.values()].filter(({ low, high }) => high > low) };
}
export const nextColor = (index) => COLORS[index % COLORS.length];

/** Metres per unit that make a field's highest value stand about a sixth as tall as the data is wide, in round numbers; 1 when the field already reads as metres. */
export function fittingScale(field, box) {
  if (/height|elev|_m$|metre|meter/i.test(field.name) && field.high < 1000) return 1;
  const wide = Math.max(200, Math.hypot((box[2] - box[0]) * 111_320 * Math.cos((((box[1] + box[3]) / 2) * Math.PI) / 180), (box[3] - box[1]) * 111_132)), exact = wide / 6 / Math.max(1e-9, Math.abs(field.high));
  const size = 10 ** Math.floor(Math.log10(exact)); return [5, 2, 1].map((step) => step * size).find((step) => step <= exact) || size;
}

/** What lies flat: areas and lines painted into the ground's pictures. */
export function drapeOf(data, { color, field }) {
  return data.features.filter(({ kind }) => kind === "line" || (kind === "area" && !field)).map(({ kind, rings, box }) => ({ kind, rings, box, fill: `${color}38`, stroke: color, width: kind === "line" ? 2.5 : 1.5 }));
}
/** The places whose ground height the raised shapes need, in order. */
export const footingsOf = (data, { field }) => data.features.filter(({ kind }) => kind === "point" || (kind === "area" && field)).map(({ kind, rings, box }) => (kind === "point" ? rings[0][0].slice(0, 2) : [(box[0] + box[2]) / 2, (box[1] + box[3]) / 2]));

/** What stands up: { solid, pins }. Raised areas and columns, or a pin for each point when nothing raises them. */
export function standing(data, { color, field, scale = 1 }, grounds) {
  const features = data.features.filter(({ kind }) => kind === "point" || (kind === "area" && field));
  if (!features.length) return { solid: null, pins: [] };
  const middle = [(data.box[0] + data.box[2]) / 2, (data.box[1] + data.box[3]) / 2], solid = new Solid(toEcef(...middle, 0)), pins = [], plain = rgbOf(color).map((value) => value * 255), stops = ELEVATION_RAMP.map((hex) => rgbOf(hex).map((value) => value * 255));
  const span = field && data.fields.find(({ name }) => name === field), wide = Math.max(50, Math.hypot(data.box[2] - data.box[0], data.box[3] - data.box[1]) * 111_000), radius = Math.max(4, wide / Math.max(12, Math.sqrt(features.length)) / 5);
  features.forEach(({ kind, rings, properties }, i) => {
    const ground = grounds[i] || 0;
    if (!field) {
      const [lon, lat] = rings[0][0], { up } = frameAt(lon, lat), foot = toEcef(lon, lat, ground), tall = Math.min(60, Math.max(12, wide / 60)), head = along(foot, [up, tall]);
      pins.push({ a: foot, b: head, width: 2, color: [255, 255, 255], height: ground }, { a: head, b: head, width: 13, color: [255, 255, 255], height: ground }, { a: head, b: head, width: 10, color: plain, height: ground });
      return;
    }
    const value = Number(properties[field]);
    if (properties[field] === null || !Number.isFinite(value)) return;
    const share = span ? (value - span.low) / (span.high - span.low) : 0.5, x = Math.max(0, Math.min(0.9999, share)) * (stops.length - 1), from = Math.floor(x), tint = [0, 1, 2].map((c) => stops[from][c] + (stops[from + 1][c] - stops[from][c]) * (x - from));
    const top = ground + Math.max(0.5, value * scale);
    solid.block(kind === "point" ? [columnRing(rings[0][0], radius)] : rings, ground - (kind === "point" ? radius : 30), top, { roof: tint, wall: tint.map((c) => c * 0.86), flag: FLAG.data });
  });
  return { solid: solid.count ? solid.done() : null, pins };
}
