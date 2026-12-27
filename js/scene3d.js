// Portable options for 3D layers drawn with three.js: point clouds (LAS, LAZ,
// XYZ, and streamed COPC and EPT), models (glTF, GLB, OBJ, PLY) and photographic captures
// (Gaussian splats: SPZ, SOG, PLY, .splat, .ksplat). The same bounded object travels in
// map-v1 (layers[].scene3d), share links and projects.

export const SCENE3D_TYPES = Object.freeze(["pointcloud", "model", "splat"]);
export const POINT_CLOUD_EXTENSIONS = Object.freeze(["las", "laz", "xyz", "pts", "txt", "csv"]);
export const MODEL_EXTENSIONS = Object.freeze(["glb", "gltf", "obj", "ply"]);
/** A capture can also be a .ply; only its header tells it from a mesh (isSplatPly). */
export const SPLAT_EXTENSIONS = Object.freeze(["spz", "sog", "splat", "ksplat"]);
export const SPLAT_UP_AXES = Object.freeze(["-y", "y", "z"]);
export const COLOR_MODES = Object.freeze(["auto", "rgb", "classification", "elevation", "intensity", "returns"]);
export const POINT_SHAPES = Object.freeze(["square", "circle"]);

const bounded = (value, fallback, min, max) => {
  const number = Number(value);
  return value === undefined || value === null || value === "" || !Number.isFinite(number) ? fallback : Math.min(max, Math.max(min, number));
};

/** A [low, high] pair of numbers, either end null for open; undefined when unusable. */
const pair = (value, { open = false } = {}) => {
  if (!Array.isArray(value) || value.length !== 2) return undefined;
  const ends = value.map((end) => (end === null || end === "" || end === undefined ? null : Number(end)));
  if (ends.some((end) => (end === null ? !open : !Number.isFinite(end) || Math.abs(end) > 1e6))) return undefined;
  if (ends[0] === null && ends[1] === null) return undefined;
  return ends[0] !== null && ends[1] !== null && ends[0] >= ends[1] ? undefined : ends;
};

/** Most matching spots kept with a capture, so it still fits in a link. */
export const MOST_SPOTS = 40;

/**
 * The spots a capture was lined up on: { spots: [{ capture: [x, y, z] in the file's units, map: [longitude, latitude, height], on, terrain }], tilt? }.
 * Unusable spots are left out; null when none is left. Kept to about a millimetre.
 */
function matchingSpots(input) {
  const three = (value) => Array.isArray(value) && value.length === 3 && value.every((number) => typeof number === "number" && Number.isFinite(number));
  const spots = (Array.isArray(input?.spots) ? input.spots : [])
    .filter((spot) => three(spot?.capture) && three(spot.map) && Math.abs(spot.map[0]) <= 180 && Math.abs(spot.map[1]) <= 85 && Math.abs(spot.map[2]) <= 1e5 && spot.capture.every((value) => Math.abs(value) <= 1e9))
    .slice(0, MOST_SPOTS)
    .map(({ capture, map: [lon, lat, height], on, terrain }) => ({
      capture: capture.map((value) => Number(value.toPrecision(7))), map: [Number(lon.toFixed(8)), Number(lat.toFixed(8)), Number(height.toFixed(3))],
      on: on === "cloud" ? "cloud" : "ground", terrain: terrain !== false,
    }));
  return spots.length ? { spots, ...(input.tilt === true ? { tilt: true } : {}) } : null;
}

/** "pointcloud", "model", "splat", or null, from a URL or file name. */
export function scene3dTypeFor(name) {
  const path = String(name || "").split(/[?#]/)[0];
  // Entwine Point Tiles: a streamed point cloud addressed by its ept.json.
  if (/(?:^|\/)ept\.json$/i.test(path)) return "pointcloud";
  const extension = path.split(".").pop().toLowerCase();
  if (POINT_CLOUD_EXTENSIONS.includes(extension) && !["txt", "csv"].includes(extension)) return "pointcloud";
  if (MODEL_EXTENSIONS.includes(extension)) return "model";
  if (SPLAT_EXTENSIONS.includes(extension)) return "splat";
  return null;
}

/** Whether a .ply holds Gaussian splats, from its first bytes: plain captures name f_dc_0, compressed ones packed_position. */
export function isSplatPly(bytes) {
  const header = new TextDecoder("latin1").decode(new Uint8Array(bytes.buffer ?? bytes, bytes.byteOffset ?? 0, Math.min(bytes.byteLength, 65536))).split("end_header")[0];
  return header.startsWith("ply") && ((/\bf_dc_0\b/.test(header) && /\bscale_0\b/.test(header) && /\brot_0\b/.test(header)) || /\bpacked_position\b/.test(header));
}

/** Validates and bounds scene3d options for a layer type. Throws on unusable input. */
export function normalizeScene3d(input = {}, type = "pointcloud") {
  if (!SCENE3D_TYPES.includes(type)) throw new Error(`3D options apply to pointcloud, model and splat layers, not ${type}.`);
  if (input == null) input = {};
  if (typeof input !== "object" || Array.isArray(input)) throw new Error("scene3d must be an object.");
  const crs = input.crs == null || input.crs === "" ? undefined : String(input.crs).trim();
  if (crs && (crs.length > 6000 || !/^(EPSG:\d{4,6}|\+proj=|(PROJCS|GEOGCS|COMPD_CS|PROJCRS|GEOGCRS|COMPOUNDCRS)\[)/i.test(crs))) throw new Error("crs must be EPSG:<code>, a proj4 string or WKT.");
  const common = {
    ...(crs ? { crs } : {}),
    // ground: heights above the data's own ground, set on the map's terrain; absolute: heights as surveyed.
    heightReference: input.heightReference === "absolute" ? "absolute" : "ground",
    zOffset: bounded(input.zOffset, 0, -10000, 10000),
    verticalExaggeration: bounded(input.verticalExaggeration, 1, 0.1, 20),
  };
  if (type === "pointcloud") {
    const codes = (list) => (Array.isArray(list) ? [...new Set(list.map(Number).filter((value) => Number.isInteger(value) && value >= 0 && value <= 255))].slice(0, 64) : null);
    const classes = codes(input.classes), hideClasses = codes(input.hideClasses);
    const animate = input.animate?.type === "reveal" ? { type: "reveal", durationMs: bounded(input.animate.durationMs, 8000, 1000, 120000), loop: input.animate.loop === true } : undefined;
    // Elevations in metres: the span the colours cover, and the points kept (either end open).
    const colorRange = pair(input.colorRange), elevationRange = pair(input.elevationRange, { open: true });
    return {
      ...common,
      colorBy: COLOR_MODES.includes(input.colorBy) ? input.colorBy : "auto",
      pointSize: bounded(input.pointSize, 2, 1, 12),
      maxPoints: Math.round(bounded(input.maxPoints, 1_500_000, 1000, 5_000_000)),
      ...(input.pointShape === "circle" ? { pointShape: "circle" } : {}),
      ...(colorRange ? { colorRange } : {}),
      ...(elevationRange ? { elevationRange } : {}),
      ...(classes?.length ? { classes } : {}),
      ...(hideClasses?.length ? { hideClasses } : {}),
      ...(animate ? { animate } : {}),
    };
  }
  const anchor = Array.isArray(input.anchor) ? input.anchor.map(Number) : null;
  if (anchor && !(anchor.length >= 2 && anchor.length <= 3 && anchor.every(Number.isFinite) && Math.abs(anchor[0]) <= 180 && Math.abs(anchor[1]) <= 90)) throw new Error("anchor must be [longitude, latitude] or [longitude, latitude, altitude].");
  if (type === "splat") {
    if (!anchor) throw new Error("Place the capture with anchor [longitude, latitude, altitude].");
    const matching = matchingSpots(input.matching);
    return {
      heightReference: common.heightReference, zOffset: common.zOffset,
      anchor: [anchor[0], anchor[1], anchor[2] ?? 0],
      heading: bounded(input.heading, 0, -360, 360), pitch: bounded(input.pitch, 0, -180, 180), roll: bounded(input.roll, 0, -180, 180),
      scale: bounded(input.scale, 1, 1e-6, 1e6),
      // Most captures come out of training with y pointing down, as cameras count it.
      upAxis: SPLAT_UP_AXES.includes(input.upAxis) ? input.upAxis : "-y",
      ...(matching ? { matching } : {}),
    };
  }
  if (!anchor && !crs) throw new Error("Place the model with anchor [longitude, latitude, altitude], or give the CRS of its coordinates.");
  return {
    ...common,
    ...(anchor ? { anchor: [anchor[0], anchor[1], anchor[2] ?? 0] } : {}),
    heading: bounded(input.heading, 0, -360, 360),
    scale: bounded(input.scale, 1, 1e-6, 1e6),
    upAxis: input.upAxis === "z" ? "z" : "y",
    ...(typeof input.color === "string" && /^#[0-9a-f]{6}$/i.test(input.color) ? { color: input.color } : {}),
  };
}
