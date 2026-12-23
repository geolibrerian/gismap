// 3D data views: a layer's features as 3D columns, hexagons, squares or arcs,
// drawn with deck.gl (js/engines/deck/deck-host.js). This module is pure: it
// checks the settings and turns features into what to draw, in map coordinates
// and metres, with the legend that explains it. Heights start at zero and are
// proportional to the value, so twice as tall always means twice as much.
import { EFFECT_RAMPS, fieldKind, formatValue, hexToRgb, NO_VALUE_COLOR, numericScale, rampColor, rendererColors } from "./cinematic/effect-data.js?v=0.2.0";

export const VIEW3D_TYPES = Object.freeze({
  columns: { label: "Columns", note: "One column per feature." },
  hexagons: { label: "Hexagons", note: "Features summarized in hexagons; taller means more." },
  grid: { label: "Squares", note: "Features summarized in square cells; taller means more." },
  arcs: { label: "Arcs", note: "An arc from each start to its end." },
});
export const VIEW3D_STATISTICS = Object.freeze({ count: "Number of features", sum: "Sum", mean: "Average", max: "Highest" });

const EARTH = 6378137, RADIANS = Math.PI / 180;
const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
const name = (value) => (typeof value === "string" && value.trim() ? value.trim().slice(0, 160) : null);
const mercator = ([lng, lat]) => [EARTH * lng * RADIANS, EARTH * Math.log(Math.tan(Math.PI / 4 + clamp(lat, -85, 85) * RADIANS / 2))];
const lngLat = ([x, y]) => [x / EARTH / RADIANS, (2 * Math.atan(Math.exp(y / EARTH)) - Math.PI / 2) / RADIANS];
const summarizes = (type) => type === "hexagons" || type === "grid";

/** Settings with every value checked, holding only what applies, or null when `input` names no 3D view. */
export function normalizeView3d(input) {
  const type = Object.hasOwn(VIEW3D_TYPES, input?.type || "") ? input.type : null;
  if (!type) return null;
  const field = name(input.field), size = Number(input.size), height = Number(input.height);
  const statistic = field && Object.hasOwn(VIEW3D_STATISTICS, input.statistic || "") ? input.statistic : "count";
  const color = Object.hasOwn(EFFECT_RAMPS, input.color || "") ? input.color : input.color === "layer" && !summarizes(type) ? "layer" : summarizes(type) ? "heat" : "layer";
  const to = type === "arcs" && name(input.to?.x) && name(input.to?.y) ? { x: name(input.to.x), y: name(input.to.y) } : null;
  return {
    type,
    // A count reads no field; an average or sum needs one.
    ...(summarizes(type) ? { statistic, ...(statistic !== "count" ? { field } : {}) } : field ? { field } : {}),
    ...(type !== "arcs" && size > 0 && Number.isFinite(size) ? { size: clamp(size, 1, 2_000_000) } : {}),
    height: height > 0 && Number.isFinite(height) ? clamp(height, 0.1, 5) : 1,
    color, ...(to ? { to } : {}), ...(input.showFlat === true ? { showFlat: true } : {}),
  };
}

/** Why these settings cannot draw this layer, in words for a person, or null when they can. */
export function view3dProblem(settings, { fields = [], geometryType = "" } = {}) {
  const number = (wanted) => fieldKind(fields.find((field) => field.name === wanted)) === "number";
  if (settings.field && !number(settings.field)) return `"${settings.field}" is not a number field of this layer.`;
  if (settings.type !== "arcs" || /line/i.test(geometryType)) return null;
  if (!settings.to) return "Arcs from points or areas need two fields: the longitude and latitude where each arc ends.";
  return number(settings.to.x) && number(settings.to.y) ? null : "The arc's end longitude and latitude must be number fields of this layer.";
}

function* positions(coordinates) {
  if (typeof coordinates?.[0] === "number") yield coordinates;
  else for (const part of coordinates || []) yield* positions(part);
}
const valid = (point) => Number.isFinite(point?.[0]) && Number.isFinite(point?.[1]) && Math.abs(point[0]) <= 180 && Math.abs(point[1]) <= 90;

/** Where a feature stands: its point, or the middle of its bounds. */
function anchor(geometry) {
  if (geometry?.type === "Point") return valid(geometry.coordinates) ? geometry.coordinates.slice(0, 2) : null;
  let w = Infinity, s = Infinity, e = -Infinity, n = -Infinity;
  for (const [x, y] of positions(geometry?.coordinates)) { if (x < w) w = x; if (x > e) e = x; if (y < s) s = y; if (y > n) n = y; }
  const middle = [(w + e) / 2, (s + n) / 2];
  return valid(middle) ? middle : null;
}

const numeric = (value) => (value === null || value === undefined || value === "" ? null : Number.isFinite(Number(value)) ? Number(value) : null);
/** 1, 2 or 5 times a power of ten, near `value`. */
function rounded(value) {
  const power = 10 ** Math.floor(Math.log10(value)), lead = value / power;
  return (lead < 1.5 ? 1 : lead < 3.5 ? 2 : lead < 7.5 ? 5 : 10) * power;
}

/** The size in metres of where most points are; a stray point far away does not stretch it. */
function spread(points) {
  if (!points.length) return { width: 1000, latitude: 0 };
  const cut = points.length > 50 ? 0.01 : 0;
  const range = (axis) => { const values = points.map((point) => point[axis]).sort((a, b) => a - b); return [values[Math.floor((values.length - 1) * cut)], values[Math.ceil((values.length - 1) * (1 - cut))]]; };
  const [west, east] = range(0), [south, north] = range(1), latitude = clamp((south + north) / 2, -80, 80);
  return { width: clamp(Math.max((east - west) * Math.cos(latitude * RADIANS), north - south) * RADIANS * EARTH, 1000, 8_000_000), latitude };
}

function hexCell([x, y], width) {
  const side = width / Math.sqrt(3), q = (Math.sqrt(3) / 3 * x - y / 3) / side, r = (2 / 3 * y) / side;
  let a = Math.round(q), b = Math.round(r); const c = Math.round(-q - r);
  const da = Math.abs(a - q), db = Math.abs(b - r), dc = Math.abs(c + q + r);
  if (da > db && da > dc) a = -b - c; else if (db > dc) b = -a - c;
  return { key: `${a},${b}`, center: [side * Math.sqrt(3) * (a + b / 2), side * 1.5 * b] };
}
const HEX = Array.from({ length: 6 }, (_, i) => [Math.cos((i * 60 + 30) * RADIANS) / Math.sqrt(3), Math.sin((i * 60 + 30) * RADIANS) / Math.sqrt(3)]);
const SQUARE = [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]];

/**
 * What to draw for `features`: { type, items, size, legend }. Heights are in
 * metres. Column and arc items carry their `feature`; cells carry `attributes`
 * (their count and statistics) and the outline `ring`.
 */
export function buildView3d(input, features = [], { fields = [], renderer = null, dataColor = "#1b7f6a" } = {}) {
  const settings = normalizeView3d(input);
  if (!settings) return null;
  const { type } = settings;
  const field = fields.find((item) => item.name === settings.field), label = field?.alias || settings.field;
  const read = (feature) => (settings.field ? numeric(feature.properties?.[settings.field]) : null);
  const layerColor = rendererColors(renderer);
  const items = [];
  let size = null, title;
  if (type === "arcs") {
    title = label;
    for (const feature of features) {
      const { type: geometry, coordinates } = feature.geometry || {};
      const add = (from, to) => { if (valid(from) && valid(to)) items.push({ from: from.slice(0, 2), to: to.slice(0, 2), value: read(feature), feature }); };
      if (/LineString$/.test(geometry || "")) for (const line of geometry === "LineString" ? [coordinates] : coordinates) add(line[0], line.at(-1));
      else if (settings.to) {
        const end = [numeric(feature.properties?.[settings.to.x]), numeric(feature.properties?.[settings.to.y])];
        if (end[0] !== null && end[1] !== null) add(anchor(feature.geometry), end);
      }
    }
  } else {
    const placed = features.map((feature) => ({ feature, at: anchor(feature.geometry) })).filter((item) => item.at);
    const { width, latitude } = spread(placed.map((item) => item.at));
    size = settings.size || rounded(summarizes(type) ? width / 40 : width / clamp(Math.sqrt(placed.length) * 3, 60, 160));
    if (type === "columns") {
      title = label;
      for (const { feature, at } of placed) items.push({ center: at, value: read(feature), feature });
    } else {
      title = settings.statistic === "count" ? VIEW3D_STATISTICS.count : `${VIEW3D_STATISTICS[settings.statistic]} of ${label}`;
      // Cells tile the map's own (Mercator) plane, true to size at the data's middle latitude.
      const step = size / Math.cos(latitude * RADIANS), cells = new Map();
      for (const { feature, at } of placed) {
        const point = mercator(at);
        const { key, center } = type === "hexagons" ? hexCell(point, step) : { key: point.map((value) => Math.floor(value / step)).join(), center: point.map((value) => (Math.floor(value / step) + 0.5) * step) };
        let cell = cells.get(key);
        if (!cell) cells.set(key, cell = { center, count: 0, values: 0, sum: 0, max: -Infinity });
        cell.count += 1;
        const value = read(feature);
        if (value !== null) { cell.values += 1; cell.sum += value; cell.max = Math.max(cell.max, value); }
      }
      for (const cell of cells.values()) {
        const value = settings.statistic === "count" ? cell.count : !cell.values ? null : settings.statistic === "sum" ? cell.sum : settings.statistic === "mean" ? cell.sum / cell.values : cell.max;
        items.push({
          center: lngLat(cell.center), value,
          ring: (type === "hexagons" ? HEX : SQUARE).map(([x, y]) => lngLat([cell.center[0] + x * step * 0.94, cell.center[1] + y * step * 0.94])),
          attributes: { Features: cell.count, ...(settings.statistic !== "count" ? { [title]: value } : {}) },
        });
      }
    }
    // The tallest reaches an eighth of the data's width; everything else is in proportion.
    const top = items.reduce((most, item) => Math.max(most, item.value ?? 0), 0), tallest = width / 8 * settings.height;
    for (const item of items) item.height = !settings.field && type === "columns" ? tallest / 4 : top > 0 ? Math.max(0, item.value ?? 0) / top * tallest : 0;
  }
  const values = items.map((item) => item.value), top = values.reduce((most, value) => Math.max(most, value ?? 0), 0);
  const scale = settings.color === "layer" ? null : numericScale(values);
  const colorAt = (value) => { const at = scale?.at(value) ?? null; return at === null ? hexToRgb(NO_VALUE_COLOR) : rampColor(settings.color, at); };
  // With nothing to measure, a color range has one color: its brightest.
  const plain = settings.color !== "layer" && !settings.field && !summarizes(type);
  for (const item of items) {
    const rgb = plain ? rampColor(settings.color, 0.5) : settings.color === "layer" ? hexToRgb(layerColor(item.feature) || dataColor) : colorAt(item.value);
    item.color = rgb.map((part) => Math.round(part * 255));
    if (type === "arcs") item.width = settings.field && top > 0 ? 1.5 + 6.5 * Math.max(0, item.value ?? 0) / top : 2.5;
  }
  const legend = [];
  if (title && top > 0) legend.push({ kind: "size", title: `${type === "arcs" ? "Arc width" : "Height"}: ${title}`, rows: (values.every((value) => value === null || Number.isInteger(value)) && top < 4 ? [top] : [top / 4, top / 2, top]).map((value) => ({ label: formatValue(value, "number", field), ratio: value / top })) });
  if (title && scale) {
    const rows = (scale.max > scale.min ? [0, 0.25, 0.5, 0.75, 1] : [1]).map((at) => ({ label: formatValue(scale.value(at), "number", field), color: `#${rampColor(settings.color, at).map((part) => Math.round(part * 255).toString(16).padStart(2, "0")).join("")}` }));
    legend.push({ kind: "color", title: `Color: ${title}`, rows: [...rows.filter((row, i) => !i || row.label !== rows[i - 1].label), ...(values.includes(null) ? [{ label: "No value", color: NO_VALUE_COLOR }] : [])] });
  }
  const notes = [];
  if (summarizes(type)) notes.push(`Each ${type === "hexagons" ? "hexagon" : "square"} is about ${size >= 1000 ? `${formatValue(size / 1000)} km` : `${formatValue(size)} m`} across`);
  if (values.some((value) => value < 0)) notes.push("Negative values are drawn flat");
  if (notes.length) legend.push({ kind: "filter", title: notes.join(". "), rows: [] });
  return { type, items, size, arcHeight: settings.height, legend };
}
