// Data-driven animated effects: which features animate, and each one's color and
// size, read from their own attributes. Scales are worked out over the whole
// layer (or track), never over what is in view or at one moment, so a value
// looks the same wherever and whenever it appears. The same scales make the legend.

export const hexToRgb = (color) => [1, 3, 5].map((at) => parseInt(color.slice(at, at + 2), 16) / 255);
const toHex = (rgb) => `#${rgb.map((value) => Math.round(Math.min(1, Math.max(0, value)) * 255).toString(16).padStart(2, "0")).join("")}`;

/** For a feature with no value, and for values beyond the listed categories. */
export const NO_VALUE_COLOR = "#8d97a3";
/** Low to high. Bright throughout, so the ends still read as light on a dark map. */
export const EFFECT_RAMPS = Object.freeze({
  heat: { label: "Yellow to red", colors: ["#ffe45c", "#ffa726", "#ff5a1f", "#d3122e"] },
  "cool-hot": { label: "Blue to red", colors: ["#2b7cff", "#9fc0ff", "#ffb08a", "#ff2f2f"] },
  ice: { label: "Pale to violet", colors: ["#d2f4ff", "#58c7ff", "#3d6bff", "#8b2bff"] },
  spectrum: { label: "Violet to yellow", colors: ["#7a4bff", "#1f9ec4", "#4fd46a", "#fff04a"] },
});
export const CATEGORY_COLORS = Object.freeze(["#ff6a1a", "#2b7cff", "#2fc45a", "#ff3da0", "#f7c21a", "#9146ff", "#19d3c5", "#e0242b"]);

const DATE = /^(date|date-only|timestamp-offset)$/i;
const NUMBER = /^(small-integer|integer|big-integer|single|double|long|number)$/i;
/** How a field can be used: "number", "date", "category", or null for keys and shapes. */
export function fieldKind(field) {
  if (!field?.name || /^(oid|guid|global-id|geometry|blob|raster|xml)$/i.test(field.type || "")) return null;
  if (field.domain?.type === "coded-value") return "category";
  return DATE.test(field.type || "") ? "date" : NUMBER.test(field.type || "") ? "number" : "category";
}

const attributesOf = (feature) => feature?.attributes || feature?.properties || {};
const empty = (value) => value === null || value === undefined || value === "";
function numberOf(value, kind) {
  if (empty(value)) return NaN;
  const number = Number(value);
  return kind === "date" && !Number.isFinite(number) ? Date.parse(value) : number;
}
const labelOf = (field) => field?.alias || field?.name || "";

export function formatValue(value, kind = "number", field = null) {
  if (kind === "date") return new Date(value).toISOString().slice(0, 10);
  // Years and other whole codes read best ungrouped.
  if (/year/i.test(`${field?.name} ${field?.alias || ""}`)) return String(Math.round(value));
  return Number(value.toPrecision(3)).toLocaleString("en-US", { maximumFractionDigits: 6 });
}

/**
 * { at(value) → 0..1 or null, value(position), log } over `values`. Counts and
 * areas whose largest value dwarfs the middle one are spread by orders of
 * magnitude; otherwise one giant would flatten all the rest.
 */
export function numericScale(values, kind = "number") {
  const sorted = values.map((value) => numberOf(value, kind)).filter(Number.isFinite).sort((a, b) => a - b);
  if (!sorted.length) return null;
  const min = sorted[0], max = sorted.at(-1), middle = sorted[sorted.length >> 1];
  const log = kind === "number" && min >= 0 && max > 20 * Math.max(middle, 1e-12);
  const floor = log ? min || sorted.find((value) => value > 0) : min;
  const forward = log ? (value) => Math.log(Math.max(value, floor)) : (value) => value;
  const low = forward(min), span = forward(max) - low;
  return {
    log, min, max,
    at: (raw) => { const value = numberOf(raw, kind); return Number.isFinite(value) ? (span > 0 ? Math.min(1, Math.max(0, (forward(value) - low) / span)) : 1) : null; },
    value: (position) => (position <= 0 ? min : position >= 1 ? max : log ? Math.exp(low + span * position) : low + span * position),
  };
}

export function rampColor(name, position) {
  const { colors } = EFFECT_RAMPS[name] || EFFECT_RAMPS.heat;
  const at = position * (colors.length - 1), i = Math.min(colors.length - 2, Math.floor(at));
  const a = hexToRgb(colors[i]), b = hexToRgb(colors[i + 1]);
  return a.map((value, k) => value + (b[k] - value) * (at - i));
}

/** An ArcGIS symbol colour as #rrggbb, or null when absent or fully transparent. */
function solid(color) {
  if (Array.isArray(color)) return color[3] === 0 ? null : toHex(color.slice(0, 3).map((value) => value / 255));
  if (color && typeof color === "object" && Number.isFinite(color.r)) return color.a === 0 ? null : toHex([color.r, color.g, color.b].map((value) => value / 255));
  if (typeof color !== "string") return null;
  if (/^#[0-9a-f]{6}/i.test(color)) return /^#[0-9a-f]{6}00$/i.test(color) ? null : color.slice(0, 7);
  const parts = color.match(/^rgba?\(([^)]+)\)/i)?.[1].split(/[,\s/]+/).map(Number);
  return parts?.length >= 3 && parts[3] !== 0 ? toHex(parts.slice(0, 3).map((value) => value / 255)) : null;
}

/** feature → #rrggbb as the layer's own style draws it (its fill, else its outline), or null. */
export function rendererColors(renderer) {
  const symbolColor = (symbol) => solid(symbol?.color) || solid(symbol?.outline?.color);
  const variable = (renderer?.visualVariables || []).find((item) => /^color(Info)?$/.test(item.type) && item.field && item.stops?.length);
  const base = symbolColor(renderer?.symbol), other = symbolColor(renderer?.defaultSymbol);
  if (variable) {
    const stops = variable.stops.map((stop) => ({ value: Number(stop.value), color: solid(stop.color) })).filter((stop) => Number.isFinite(stop.value) && stop.color).sort((a, b) => a.value - b.value);
    return (feature) => {
      const value = numberOf(attributesOf(feature)[variable.field]);
      if (!Number.isFinite(value) || !stops.length) return base;
      const above = stops.findIndex((stop) => stop.value >= value);
      if (above <= 0) return (above === 0 ? stops[0] : stops.at(-1)).color;
      const a = stops[above - 1], b = stops[above], t = (value - a.value) / (b.value - a.value || 1);
      return toHex(hexToRgb(a.color).map((part, k) => part + (hexToRgb(b.color)[k] - part) * t));
    };
  }
  const field = renderer?.field || renderer?.field1;
  if (field && renderer.uniqueValueInfos?.length) {
    const colors = new Map(renderer.uniqueValueInfos.map((info) => [String(info.value), symbolColor(info.symbol)]));
    return (feature) => colors.get(String(attributesOf(feature)[field])) || other;
  }
  if (field && renderer.classBreakInfos?.length) {
    const classes = renderer.classBreakInfos.map((info) => ({ max: Number(info.maxValue ?? info.classMaxValue), color: symbolColor(info.symbol) }));
    return (feature) => {
      const raw = attributesOf(feature), by = renderer.normalizationField;
      const value = numberOf(raw[field]) / (by ? numberOf(raw[by]) : 1);
      return Number.isFinite(value) ? classes.find((item) => value <= item.max)?.color || other : other;
    };
  }
  return () => base || other;
}

/** { of(feature) → [r, g, b], legend } for one "color by" choice; null when its field is not there. */
function colorScale(by, features, fields, renderer) {
  if (!by) return null;
  if (by.layer) {
    const color = rendererColors(renderer);
    return { of: (feature) => hexToRgb(color(feature) || NO_VALUE_COLOR), legend: { title: "the layer's own colors", rows: [] } };
  }
  const field = fields.find((item) => item.name === by.field), kind = fieldKind(field);
  if (!kind) return null;
  const read = (feature) => attributesOf(feature)[field.name];
  const title = labelOf(field), missing = { label: "No value", color: NO_VALUE_COLOR };
  if (kind !== "category") {
    const scale = numericScale(features.map(read), kind);
    if (!scale) return null;
    const color = (position) => (position === null ? hexToRgb(NO_VALUE_COLOR) : rampColor(by.ramp, position));
    const stops = scale.max > scale.min ? [0, 0.25, 0.5, 0.75, 1] : [1];
    const rows = stops.map((position) => ({ label: formatValue(scale.value(position), kind, field), color: toHex(color(position)) }));
    const unique = rows.filter((row, i) => i === 0 || row.label !== rows[i - 1].label);
    return { of: (feature) => color(scale.at(read(feature))), legend: { title, rows: [...unique, ...(features.some((feature) => scale.at(read(feature)) === null) ? [missing] : [])] } };
  }
  const names = new Map((field.domain?.codedValues || []).map((item) => [String(item.code), String(item.name)]));
  const counts = new Map();
  let without = false;
  for (const feature of features) { const value = read(feature); if (empty(value)) without = true; else counts.set(String(value), (counts.get(String(value)) || 0) + 1); }
  // "Unknown" is a missing value with a name: it never takes a category's colour.
  const unknown = (value) => /^(unknown|undetermined|unspecified|not (known|reported|available)|n\/?a)\b/i.test(names.get(value) || value);
  const ranked = [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], undefined, { numeric: true })).map(([value]) => value);
  const known = ranked.filter((value) => !unknown(value)), listed = known.slice(0, CATEGORY_COLORS.length);
  const colors = new Map(listed.map((value, i) => [value, CATEGORY_COLORS[i]]));
  const rows = [...listed.map((value) => ({ label: names.get(value) || value, color: colors.get(value) })),
    ...(known.length > listed.length ? [{ label: `Other (${known.length - listed.length} more)`, color: NO_VALUE_COLOR }] : []),
    ...ranked.filter(unknown).slice(0, 1).map((value) => ({ label: names.get(value) || value, color: NO_VALUE_COLOR })), ...(without ? [missing] : [])];
  return { of: (feature) => hexToRgb(colors.get(String(read(feature))) || NO_VALUE_COLOR), legend: { title, rows } };
}

/** Whether a feature passes `filter` ({ field, op, value }); a feature without a value never does. */
export function effectFilter(filter, fields = []) {
  const field = filter && fields.find((item) => item.name === filter.field), kind = fieldKind(field);
  if (!kind) return null;
  const text = (value) => String(value);
  if (kind === "category") return (feature) => { const value = attributesOf(feature)[field.name]; return !empty(value) && (text(value) === text(filter.value)) === (filter.op !== "ne"); };
  const wanted = numberOf(filter.value, kind);
  if (!Number.isFinite(wanted)) return null;
  // A date matches for the whole day it names.
  const day = kind === "date" ? 86400000 : 0;
  return (feature) => {
    const value = numberOf(attributesOf(feature)[field.name], kind);
    if (!Number.isFinite(value)) return false;
    if (filter.op === "gte") return value >= wanted;
    if (filter.op === "lte") return value <= wanted + Math.max(0, day - 1);
    const same = day ? value >= wanted && value < wanted + day : value === wanted;
    return filter.op === "ne" ? !same : same;
  };
}

const OPS = { gte: "is at least", lte: "is at most", eq: "is", ne: "is not" };

/**
 * What `settings` (an effect's colorBy, interiorColorBy, sizeBy, filter) mean
 * for `features`, the whole population: { tinted, insideTinted, sized,
 * keep(feature), look(feature) → { border, inside, size }, legend }. Null when
 * nothing depends on data. `sizeLabel` names what size changes ("Flame height").
 */
export function effectData(settings, features = [], { fields = [], renderer = null, interiorShown = false, sizeLabel = "Size" } = {}) {
  if (!settings?.colorBy && !settings?.interiorColorBy && !settings?.sizeBy && !settings?.filter) return null;
  const passes = effectFilter(settings.filter, fields);
  const population = passes ? features.filter(passes) : features;
  // An interior nobody set follows the border, as its plain colour does.
  const insideBy = settings.interior === undefined ? settings.colorBy : settings.interiorColorBy;
  const border = settings.border === false && settings.interior ? null : colorScale(settings.colorBy, population, fields, renderer);
  const inside = interiorShown ? (JSON.stringify(insideBy) === JSON.stringify(settings.colorBy) && border ? border : colorScale(insideBy, population, fields, renderer)) : null;
  const sizeField = settings.sizeBy && fields.find((item) => item.name === settings.sizeBy.field), sizeKind = fieldKind(sizeField);
  const size = sizeKind && sizeKind !== "category" ? numericScale(population.map((feature) => attributesOf(feature)[sizeField.name]), sizeKind) : null;
  if (!passes && !border && !inside && !size) return null;
  const legend = [];
  if (border && border === inside) legend.push({ kind: "color", title: `Color: ${border.legend.title}`, rows: border.legend.rows });
  else {
    if (border) legend.push({ kind: "color", title: `${interiorShown ? "Border color" : "Color"}: ${border.legend.title}`, rows: border.legend.rows });
    if (inside) legend.push({ kind: "color", title: `Interior color: ${inside.legend.title}`, rows: inside.legend.rows });
  }
  if (size) legend.push({ kind: "size", title: `${sizeLabel}: ${labelOf(sizeField)}`, rows: (size.max > size.min ? [0, 0.5, 1] : [1]).map((position) => ({ label: formatValue(size.value(position), sizeKind, sizeField), ratio: position })) });
  if (passes) {
    const field = fields.find((item) => item.name === settings.filter.field), kind = fieldKind(field);
    const name = field.domain?.codedValues?.find((item) => String(item.code) === String(settings.filter.value))?.name;
    const value = name ?? (kind === "number" ? formatValue(Number(settings.filter.value), kind, field) : settings.filter.value);
    legend.push({ kind: "filter", title: `Animated only where ${labelOf(field)} ${OPS[settings.filter.op] || OPS.eq} ${value}`, rows: [] });
  }
  return {
    tinted: Boolean(border), insideTinted: Boolean(inside), sized: Boolean(size), legend, count: population.length,
    keep: passes || (() => true),
    look: (feature) => ({ border: border?.of(feature) || null, inside: inside?.of(feature) || null, size: size ? size.at(attributesOf(feature)[sizeField.name]) : null }),
  };
}

/** How many times its usual size a feature draws, for its place (0..1) on the size scale; one with no value keeps the usual size. */
export const sizeFactor = (position) => (position === null || position === undefined ? 1 : 0.35 * (2.2 / 0.35) ** position);
