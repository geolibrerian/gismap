// How a point cloud is coloured: colour modes, ranges, class colours and legends, shared by the
// shader (js/engines/three/point-material.js), the map legend and the Style panel. Also XYZ text.
import { ASPRS_CLASSES } from "./pointcloud-las.js?v=0.108.0-captures";

export const ELEVATION_RAMP = Object.freeze(["#30123b", "#4686fb", "#1ae4b6", "#a2fc3c", "#fabb39", "#e4460a", "#7a0403"]);
export const RETURN_COLORS = Object.freeze([["Only return", "#8d99ae"], ["First of several", "#2f9e44"], ["In between", "#f59f00"], ["Last of several", "#9c6644"]]);
const OTHER_CLASS = "#c8c8c8";
export const rgbOf = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);

export const classInfo = (code) => ({ code, label: ASPRS_CLASSES[code]?.[0] || "User defined", color: ASPRS_CLASSES[code]?.[1] || OTHER_CLASS });

/** Whether a class is drawn: in `classes` when that lists any, and not in `hideClasses`. */
export const classShown = ({ classes, hideClasses } = {}, code) => (!classes?.length || classes.includes(code)) && !hideClasses?.includes(code);

/** 256 RGBA texels: each class's colour, with alpha 0 for classes left out by the options. */
export function classTexels(options = {}) {
  const texels = new Uint8Array(256 * 4);
  for (let code = 0; code < 256; code++) texels.set([...rgbOf(classInfo(code).color).map((value) => Math.round(value * 255)), classShown(options, code) ? 255 : 0], code * 4);
  return texels;
}

/** The 2nd to 98th percentile of some values, so a few stray points do not flatten the colours. */
export function percentileRange(values, low = 0.02, high = 0.98) {
  if (!values.length) return [0, 1];
  const sorted = Float64Array.from(values).sort();
  const at = (ratio) => sorted[Math.floor(ratio * (sorted.length - 1))];
  return [at(low), at(high)];
}

// Classes that make a classified view worth looking at. Many surveys only separate ground, water and noise.
const TELLING_CLASSES = [3, 4, 5, 6, 10, 11, 13, 14, 15, 16];

/**
 * The colour mode actually used. `cloud` is { has: { rgb, classification, intensity, returns }, classCounts }.
 * "auto" picks RGB, then classification when at least 1% of points are buildings, vegetation, wires or the like, then elevation.
 */
export function resolveColorMode({ has = {}, classCounts = [] }, mode = "auto") {
  if (mode !== "auto") return mode === "elevation" || has[mode] ? mode : "elevation";
  if (has.rgb) return "rgb";
  const total = classCounts.reduce((sum, count) => sum + (count || 0), 0);
  const telling = TELLING_CLASSES.reduce((sum, code) => sum + (classCounts[code] || 0), 0);
  return has.classification && total && telling / total >= 0.01 ? "classification" : "elevation";
}

/** Legend rows, [{ label, color }], for a mode and the [low, high] its ramp covers. */
export function pointLegend(cloud, mode, range, options = {}) {
  if (mode === "classification") {
    const codes = Array.from(cloud.classCounts || [], (count, code) => (count ? code : -1)).filter((code) => code >= 0 && classShown(options, code));
    return codes.map(classInfo).map(({ code, label, color }) => ({ label: `${code} · ${label}`, color }));
  }
  if (mode === "returns") return RETURN_COLORS.map(([label, color]) => ({ label, color }));
  if (mode === "intensity") return [{ label: "Low intensity", color: "#262626" }, { label: "High intensity", color: "#ffffff" }];
  if (mode === "elevation") return [{ label: `${range[0].toFixed(1)} m`, color: ELEVATION_RAMP[0] }, { label: `${((range[0] + range[1]) / 2).toFixed(1)} m`, color: ELEVATION_RAMP[3] }, { label: `${range[1].toFixed(1)} m`, color: ELEVATION_RAMP.at(-1) }];
  return [];
}

/** XYZ text ("x y z [r g b] [intensity]", spaces, commas or tabs), keeping every step-th point. */
export function parseXyz(text, { maxPoints = 2_000_000 } = {}) {
  const lines = String(text).split(/\r?\n/).filter((line) => /^\s*-?\d/.test(line));
  const step = Math.max(1, Math.ceil(lines.length / maxPoints));
  const kept = Math.ceil(lines.length / step);
  const positions = new Float64Array(kept * 3), intensity = new Uint16Array(kept), rgb = new Uint16Array(kept * 3);
  let n = 0, hasRgb = false;
  for (let i = 0; i < lines.length; i += step) {
    const values = lines[i].trim().split(/[\s,;]+/).map(Number);
    if (values.length < 3 || !values.slice(0, 3).every(Number.isFinite)) continue;
    positions.set(values.slice(0, 3), n * 3);
    if (values.length >= 6) { rgb.set(values.slice(3, 6), n * 3); hasRgb = true; }
    if (values.length === 4 || values.length >= 7) intensity[n] = values[values.length === 4 ? 3 : 6] || 0;
    n++;
  }
  return { count: n, total: lines.length, step, positions: positions.subarray(0, n * 3), intensity: intensity.subarray(0, n), classification: null, rgb: hasRgb ? rgb.subarray(0, n * 3) : null, crs: { epsg: null, wkt: null } };
}
