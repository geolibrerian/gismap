// Portable configuration and MapLibre layer compilation for 3D spatial charts.
// Source geometries are never changed: these specs create derived render layers.

import { t } from "./i18n/index.js?v=0.131.0-discover-language";

export const SPATIAL_CHART_MODES = Object.freeze([
  "attribute-extrusion",
  "temporal-strata",
  "stacked-footprints",
  "exploded-timeline",
  "terraced-surface",
]);

export const SPATIAL_CHART_TYPE = "spatial-3d-chart";
export const MAX_SPATIAL_CHART_GROUPS = 40;

const PALETTE = Object.freeze(["#2f7f73", "#4a9b78", "#77b66d", "#b7c85b", "#edbd51", "#ee8c42", "#d9573f", "#a83f55", "#70466e"]);
// Terraces run from cool lows to warm highs, like a relief map.
const TERRACE_RAMP = Object.freeze(["#1f4e9c", "#3f86c6", "#7fc1d9", "#cfe8c4", "#f2dc8d", "#e0a64f", "#b56a2b", "#7a4019"]);
const FIELD_NAME = /^[A-Za-z_][A-Za-z0-9_.]*$/;
const finite = (value, fallback, min = 0, max = 1_000_000) => {
  const number = Number(value);
  return Number.isFinite(number) ? Math.min(max, Math.max(min, number)) : fallback;
};
const fieldName = (value) => {
  const name = String(value || "").trim();
  return FIELD_NAME.test(name) ? name : "";
};
const comparable = (a, b) => {
  const na = Number(a), nb = Number(b);
  if (Number.isFinite(na) && Number.isFinite(nb) && a !== "" && b !== "") return na - nb;
  return String(a).localeCompare(String(b), undefined, { numeric: true, sensitivity: "base" });
};
// Too many groups is an error, not a silent slice: dropped groups would vanish from the map.
const uniqueValues = (values = [], field = "", { sort = true } = {}) => {
  const distinct = [...new Map(values.filter((value) => value !== null && value !== undefined && value !== "").map((value) => [`${typeof value}:${String(value)}`, value])).values()];
  const unique = sort ? distinct.sort(comparable) : distinct;
  if (unique.length > MAX_SPATIAL_CHART_GROUPS) throw new Error(t("charting:v.tooMany", { defaultValue: "{{field}} has {{total}} distinct values; 3D spatial charts support at most {{limit}}. Filter the layer or group by a coarser field.", field: field || t("charting:v.theField", { defaultValue: "The group field" }), total: unique.length, limit: MAX_SPATIAL_CHART_GROUPS }));
  return unique;
};
const numericType = (type) => /integer|single|double|long|number|float|decimal/i.test(String(type || ""));

const HEX = /^#[0-9a-f]{6}$/i;
// A colour per group, keyed by the group's value so it survives a reversed order.
const groupColors = (colors, groups) => {
  if (!colors || typeof colors !== "object" || !groups.length) return {};
  const known = new Set(groups.map(String));
  const kept = Object.entries(colors).filter(([key, value]) => known.has(key) && HEX.test(String(value))).map(([key, value]) => [key, String(value).toLowerCase()]);
  return kept.length ? { colors: Object.fromEntries(kept) } : {};
};

/** The order settings that keep a listed chart's groups, flipped when `reversed` differs from how they are stacked now. */
export function listedOrder(chart, reversed) {
  const flip = reversed !== Boolean(chart.reversed);
  return { order: "listed", groups: flip ? [...chart.groups].reverse() : chart.groups, reversed };
}

/** Validate and bound a chart configuration. Throws before anything is rendered. */
export function normalizeSpatialChart(input, { fields = [], geometryType = "polygon", groupValues = [] } = {}) {
  if (input == null || input === false) return null;
  if (!input || typeof input !== "object") throw new Error("The spatial chart configuration must be an object.");
  if (geometryType !== "polygon") throw new Error(t("charting:v.polygons", { defaultValue: "3D spatial charts currently require polygon features." }));
  const mode = SPATIAL_CHART_MODES.includes(input.mode) ? input.mode : "attribute-extrusion";
  const byName = new Map(fields.map((field) => [field.name, field]));
  if (mode === "terraced-surface") return normalizeTerracedSurface(input, byName);
  const groupBy = fieldName(input.groupBy);
  const heightField = fieldName(input.height?.field);
  if (mode !== "attribute-extrusion" && (!groupBy || !byName.has(groupBy))) throw new Error(t("charting:v.groups", { defaultValue: "Choose a valid field for the chart's vertical groups." }));
  if (mode === "attribute-extrusion" && (!heightField || !numericType(byName.get(heightField)?.type))) throw new Error(t("charting:v.height", { defaultValue: "Choose a numeric height field for attribute extrusion." }));
  if (heightField && (!byName.has(heightField) || !numericType(byName.get(heightField)?.type))) throw new Error(t("charting:v.heightNumeric", { defaultValue: "The chart height field must be numeric." }));
  // Groups stack from the bottom up, lowest value first; "descending" puts the highest at the bottom,
  // and "listed" keeps the order of `groups` as given, for values that do not sort, such as geologic ages.
  const listed = input.order === "listed" && input.groups?.length > 0;
  const order = mode === "attribute-extrusion" ? "ascending" : listed ? "listed" : input.order === "descending" ? "descending" : "ascending";
  const sorted = mode === "attribute-extrusion" ? [] : uniqueValues(input.groups?.length ? input.groups : groupValues, groupBy, { sort: !listed });
  const groups = order === "descending" ? sorted.reverse() : sorted;
  if (mode !== "attribute-extrusion" && !groups.length) throw new Error(t("charting:v.none", { defaultValue: "No values were found in {{field}}.", field: groupBy }));
  const heightMode = mode === "attribute-extrusion" ? "field" : heightField ? "magnitude" : "fixed-slot";
  return {
    type: SPATIAL_CHART_TYPE,
    mode,
    ...(groupBy ? { groupBy } : {}),
    ...(groups.length ? { groups } : {}),
    ...(order !== "ascending" ? { order } : {}),
    // Reversing a listed order flips `groups` itself; this records it so the controls can show it and flip back.
    ...(order === "listed" && input.reversed === true ? { reversed: true } : {}),
    // The flat source outlines under the slabs are off unless asked for: they make a stack busy.
    ...(input.groundOutlines === true ? { groundOutlines: true } : {}),
    height: {
      mode: heightMode,
      ...(heightField ? { field: heightField } : {}),
      slotMeters: finite(input.height?.slotMeters, 400, 1),
      gapMeters: finite(input.height?.gapMeters, mode === "exploded-timeline" ? 300 : 80, 0),
      thicknessMeters: finite(input.height?.thicknessMeters, 120, 1),
      scale: finite(input.height?.scale, 1, 0, 100_000),
    },
    color: {
      field: fieldName(input.color?.field) || groupBy || heightField || null,
      strategy: input.color?.strategy === "original" ? "original" : "sequential",
      ...groupColors(input.color?.colors, groups),
    },
    geometry: { strategy: "source-footprints", aggregation: "none" },
    interaction: {
      hover: input.interaction?.hover !== false,
      select: input.interaction?.select !== false,
      explode: mode === "exploded-timeline" || input.interaction?.explode === true,
      scrubTimeline: ["temporal-strata", "exploded-timeline"].includes(mode) && input.interaction?.scrubTimeline !== false,
    },
  };
}

/**
 * A terraced surface: `height.field` smoothed into a surface (js/terraced-surface.js) and cut at `groups`,
 * the ascending lower bound of each terrace. Without `groups` the breaks are picked when the surface is built.
 */
function normalizeTerracedSurface(input, byName) {
  const valueField = fieldName(input.height?.field);
  if (!valueField || !numericType(byName.get(valueField)?.type)) throw new Error(t("charting:v.terrace", { defaultValue: "Choose a numeric field for the terraced surface." }));
  const weightField = fieldName(input.surface?.weightField);
  if (weightField && !numericType(byName.get(weightField)?.type)) throw new Error(t("charting:v.weight", { defaultValue: "The terraced surface weight field must be numeric." }));
  const groups = [...new Set((input.groups || []).map(Number).filter(Number.isFinite))].sort((a, b) => a - b).slice(0, 20);
  const slotMeters = finite(input.height?.slotMeters, 2000, 1);
  const optional = (value, min, max) => (Number(value) > 0 ? { value: finite(value, null, min, max) } : null);
  const bandwidth = optional(input.surface?.bandwidthKm, 0.1, 2000), cell = optional(input.surface?.cellKm, 0.05, 500);
  return {
    type: SPATIAL_CHART_TYPE,
    mode: "terraced-surface",
    ...(groups.length > 1 ? { groups } : {}),
    ...(input.groundOutlines === true ? { groundOutlines: true } : {}),
    height: { mode: "terraces", field: valueField, slotMeters, gapMeters: finite(input.height?.gapMeters, 0, 0), thicknessMeters: finite(input.height?.thicknessMeters, slotMeters, 1), scale: 1 },
    surface: {
      ...(weightField ? { weightField } : {}),
      ...(bandwidth ? { bandwidthKm: bandwidth.value } : {}),
      ...(cell ? { cellKm: cell.value } : {}),
      classes: Math.round(finite(input.surface?.classes, 7, 2, 20)),
      smoothing: Math.round(finite(input.surface?.smoothing, 2, 0, 4)),
    },
    color: { field: valueField, strategy: "sequential", ...groupColors(input.color?.colors, groups) },
    geometry: { strategy: "smoothed-surface", aggregation: "kernel" },
    interaction: { hover: input.interaction?.hover !== false, select: false, explode: false, scrubTimeline: false },
  };
}

export function spatialChartColor(index, total) {
  if (total <= 1) return PALETTE[0];
  return PALETTE[Math.round(index * (PALETTE.length - 1) / (total - 1))];
}

/** `count` colours spread over a ramp, blended between its stops so no two groups share one. */
export function spreadColors(ramp = PALETTE, count = 1) {
  const rgb = (hex) => [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16));
  const hex = (parts) => `#${parts.map((part) => Math.round(part).toString(16).padStart(2, "0")).join("")}`;
  if (count <= 1) return [ramp.at(-1)];
  return Array.from({ length: count }, (_, index) => {
    const position = index * (ramp.length - 1) / (count - 1);
    const low = Math.floor(position), high = Math.min(ramp.length - 1, low + 1), mix = position - low;
    const [a, b] = [rgb(ramp[low]), rgb(ramp[high])];
    return hex(a.map((value, part) => value + (b[part] - value) * mix));
  });
}

/** A group's slab colour: the chart's own choice for that group, else the default palette by position. */
export function spatialChartGroupColor(chart, index) {
  const own = chart?.color?.colors?.[String(chart.groups?.[index])];
  if (own) return own;
  return chart?.mode === "terraced-surface" ? spreadColors(TERRACE_RAMP, chart.groups?.length || 1)[index] : spatialChartColor(index, chart?.groups?.length || 1);
}

/** Human-readable Z-axis semantics used by the legend, Briefs and agents. */
export function spatialChartAxis(chart) {
  if (!chart) return null;
  if (chart.mode === "attribute-extrusion") return { label: `Height: ${chart.height.field}`, detail: `Value × ${chart.height.scale.toLocaleString()} display meters` };
  if (chart.mode === "terraced-surface") {
    const weight = chart.surface.weightField ? `weighted by ${chart.surface.weightField}` : "weighted by area";
    const bandwidth = chart.surface.bandwidthKm ? `, ${chart.surface.bandwidthKm.toLocaleString()} km kernel` : "";
    return { label: `Terraces: smoothed ${chart.height.field}`, detail: `A smoothed surface (${weight}${bandwidth}), not the source boundaries. Each terrace is one class; heights are display offsets, not physical altitude.` };
  }
  const separation = chart.mode === "exploded-timeline" ? "exploded chronological slots" : chart.mode === "temporal-strata" ? "equal chronological slots" : "ordered event slots";
  const thickness = chart.height.field ? `; thickness: ${chart.height.field} × ${chart.height.scale.toLocaleString()}, capped at the ${chart.height.slotMeters.toLocaleString()} m slot` : "";
  return { label: `Z order: ${chart.groupBy}`, detail: `${separation}${thickness}. Heights are display offsets, not physical altitude.` };
}

/** How much of its opacity a group keeps while another group is picked out from the legend. */
export const SPATIAL_CHART_DIM = 0.15;

/**
 * Compile derived MapLibre fill-extrusion layers without modifying source data.
 * `focus` is a group value picked out from the legend: the other groups' slabs dim.
 */
export function spatialChartLayerSpecs({ chart, idPrefix, source, surfaceSource = null, range = {}, visibility = "visible", opacity = 0.75, polygonFilter, featureFilter = null, originalColor = "#1b7f6a", focus }) {
  if (!chart) return [];
  // Terraces draw from the derived surface source; until it is built there is nothing to draw.
  if (chart.mode === "terraced-surface") {
    if (!surfaceSource || !chart.groups?.length) return [];
    const stride = chart.height.slotMeters + chart.height.gapMeters;
    return chart.groups.map((value, index) => {
      const dimmed = focus !== undefined && String(focus) !== String(value);
      return { id: `${idPrefix}-spatial-chart-${index}`, type: "fill-extrusion", source: surfaceSource, ...range, filter: ["==", ["get", "band"], index], layout: { visibility }, paint: { "fill-extrusion-color": spatialChartGroupColor(chart, index), "fill-extrusion-base": index * stride, "fill-extrusion-height": index * stride + chart.height.thicknessMeters, "fill-extrusion-opacity": dimmed ? opacity * SPATIAL_CHART_DIM : opacity, "fill-extrusion-vertical-gradient": true } };
    });
  }
  const baseFilter = featureFilter ? ["all", polygonFilter, featureFilter] : polygonFilter;
  // A magnitude slab never grows past its slot, so it cannot cover the next group's slot.
  const fieldHeight = (base = 0) => ["+", base, ["min", chart.height.slotMeters, ["max", chart.height.thicknessMeters, ["*", ["max", 0, ["to-number", ["get", chart.height.field], 0]], chart.height.scale]]]];
  const paint = (base, height, color) => ({
    "fill-extrusion-color": color,
    "fill-extrusion-base": base,
    "fill-extrusion-height": height,
    "fill-extrusion-opacity": opacity,
  });
  if (chart.mode === "attribute-extrusion") {
    return [{ id: `${idPrefix}-spatial-chart-0`, type: "fill-extrusion", source, ...range, filter: baseFilter, layout: { visibility }, paint: paint(0, ["max", 0, ["*", ["to-number", ["get", chart.height.field], 0], chart.height.scale]], originalColor) }];
  }
  const stride = chart.height.slotMeters + chart.height.gapMeters;
  return chart.groups.map((value, index) => {
    const base = index * stride;
    const height = chart.height.field ? fieldHeight(base) : base + chart.height.thicknessMeters;
    const color = chart.color.strategy === "original" ? originalColor : spatialChartGroupColor(chart, index);
    const groupFilter = ["==", ["get", chart.groupBy], value];
    const dimmed = focus !== undefined && String(focus) !== String(value);
    return { id: `${idPrefix}-spatial-chart-${index}`, type: "fill-extrusion", source, ...range, filter: ["all", baseFilter, groupFilter], layout: { visibility }, paint: { ...paint(base, height, color), "fill-extrusion-opacity": dimmed ? opacity * SPATIAL_CHART_DIM : opacity } };
  });
}


/** A terrace's range: under the second break, between two breaks, or the last break and over. */
const terraceLabel = (groups, index, text) => index === 0 ? `Under ${text(groups[1])}` : index === groups.length - 1 ? `${text(groups[index])} and over` : `${text(groups[index])} – ${text(groups[index + 1])}`;

const displayHeight = (meters) => (meters >= 1000 ? `${(meters / 1000).toLocaleString(undefined, { maximumFractionDigits: 1 })} km` : `${Math.round(meters).toLocaleString()} m`);

/**
 * What a chart's legend shows: { heights: [{ value, label, ratio }], slots: [{ value, label, color }], usesRendererColors }.
 * `values` are the height field's values on the drawn features. Heights are display metres.
 */
export function spatialChartLegend(chart, values = []) {
  if (!chart) return null;
  const numbers = values.map(Number).filter((value) => Number.isFinite(value) && value > 0).sort((a, b) => a - b);
  const meters = (value) => (chart.mode === "attribute-extrusion" ? value * chart.height.scale : Math.min(chart.height.slotMeters, Math.max(chart.height.thicknessMeters, value * chart.height.scale)));
  const picks = numbers.length ? [...new Set([numbers.at(-1), numbers[Math.floor((numbers.length - 1) / 2)], numbers[0]])] : [];
  const top = picks.length ? meters(picks[0]) || 1 : 1;
  // A year (YEAR_, FIRE_YEAR) reads as 1989, not 1,989.
  const valueText = (value) => /year/i.test(chart.height.field || "") && Number.isInteger(value) ? String(value) : value.toLocaleString(undefined, { maximumFractionDigits: Math.abs(value) >= 100 ? 0 : Math.abs(value) >= 1 ? 2 : 4 });
  const heights = chart.height.field && chart.mode !== "terraced-surface" ? picks.map((value) => ({ value, label: `${valueText(value)} → ${displayHeight(meters(value))}`, ratio: Math.max(0.08, meters(value) / top) })) : [];
  const usesRendererColors = chart.mode === "attribute-extrusion" || chart.color.strategy === "original";
  // The highest slot is drawn on top, so the list reads top-down like the stack.
  const slots = chart.mode === "attribute-extrusion" ? [] : (chart.groups || []).map((value, index) => ({
    value,
    label: chart.mode === "terraced-surface" ? terraceLabel(chart.groups, index, valueText) : `${value === "" ? "No value" : value}`,
    color: usesRendererColors ? null : spatialChartGroupColor(chart, index),
    base: index * (chart.height.slotMeters + chart.height.gapMeters),
  })).reverse();
  return { heights, slots, usesRendererColors };
}
