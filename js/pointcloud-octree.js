// Streamed point clouds: COPC files (.copc.laz, read by byte range from a URL or a local
// file) and Entwine Point Tiles (ept.json). Both are octrees whose nodes add detail to their
// parents, so a view needs only some of them. This module reads the headers and the tree and
// chooses nodes; it has no dependencies, and decoding happens in js/pointcloud-worker.js.
//
// COPC layout: https://copc.io (info record 160 bytes, hierarchy entries 32 bytes).
// EPT layout: https://entwine.io/en/latest/entwine-point-tile.html
import { lasCrs, readLasHeader, wktCrs } from "./pointcloud-las.js?v=0.108.0-captures";

const HEAD_BYTES = 65536;
const COPC_INFO_AT = 375 + 54;
export const ROOT_KEY = "0-0-0-0";

/** The server answered, but not with the bytes asked for: the file can still be read whole. */
export class RangeUnsupportedError extends Error {}

/** Reads bytes [begin, end) of a local file or a URL. A URL must answer range requests. */
export function byteReader({ url, file }, { fetchImpl = globalThis.fetch } = {}) {
  if (file) return async (begin, end) => new Uint8Array(await file.slice(begin, end).arrayBuffer());
  return async (begin, end, { signal } = {}) => {
    const response = await fetchImpl(url, { headers: { Range: `bytes=${begin}-${end - 1}` }, signal });
    if (response.status !== 206) {
      // A 200 here is the whole file: stop it before it downloads.
      void response.body?.cancel?.().catch?.(() => {});
      if (response.ok) throw new RangeUnsupportedError("This server does not send parts of a file, which streaming needs.");
      throw new Error(`The point cloud could not be read (HTTP ${response.status}).`);
    }
    return new Uint8Array(await response.arrayBuffer());
  };
}

/** Whether these first bytes of a file are a COPC file's: its first record must be the COPC info. */
export function isCopcHead(bytes) {
  if (bytes.byteLength < COPC_INFO_AT + 160) return false;
  const text = (at, length) => String.fromCharCode(...bytes.subarray(at, at + length));
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  return text(0, 4) === "LASF" && text(377, 4) === "copc" && view.getUint16(393, true) === 1;
}

/** Hierarchy entries of a COPC page: Map of key → { count, offset, length } or { page: { offset, length } }. */
export function parseCopcHierarchy(bytes) {
  if (bytes.byteLength % 32) throw new Error("The point cloud's index is damaged.");
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const nodes = new Map();
  for (let at = 0; at < view.byteLength; at += 32) {
    const key = [0, 4, 8, 12].map((delta) => view.getInt32(at + delta, true)).join("-");
    const offset = Number(view.getBigUint64(at + 16, true)), length = view.getInt32(at + 24, true), count = view.getInt32(at + 28, true);
    nodes.set(key, count < 0 ? { page: { offset, length } } : { count, offset, length });
  }
  return nodes;
}

/** Hierarchy entries of an EPT page (ept-hierarchy/<key>.json), in the same form. */
export function parseEptHierarchy(json) {
  const nodes = new Map();
  for (const [key, count] of Object.entries(json || {})) {
    if (!/^\d+-\d+-\d+-\d+$/.test(key) || !Number.isFinite(count)) continue;
    nodes.set(key, count < 0 ? { page: { key } } : { count });
  }
  return nodes;
}

/**
 * An octree source, or null when the file is not COPC:
 * { kind, total, cube: { min, size }, extent: [minX, minY, minZ, maxX, maxY, maxZ], spacing, crs,
 *   rootPage, loadPage(page, options) → Map, request(key, node) → what the worker needs }.
 * Coordinates are in the file's CRS.
 */
export async function openCopc(source, options = {}) {
  const read = byteReader(source, options);
  const head = await read(0, source.file ? Math.min(HEAD_BYTES, source.file.size) : HEAD_BYTES);
  if (!isCopcHead(head)) return null;
  const copy = head.buffer.slice(head.byteOffset, head.byteOffset + head.byteLength);
  let header = readLasHeader(copy);
  // Records (a long WKT, say) can run past the first read; the points start right after them.
  if (header.pointOffset > copy.byteLength && header.pointOffset < 16 * 1024 * 1024) header = readLasHeader((await read(0, header.pointOffset)).buffer);
  const info = new DataView(copy, COPC_INFO_AT, 160);
  const f64 = (at) => info.getFloat64(at, true), u64 = (at) => Number(info.getBigUint64(at, true));
  const half = f64(24);
  if (!(half > 0) || !(u64(48) > 0)) throw new Error("The point cloud's index is damaged.");
  const layout = { format: "copc", pointFormat: header.pointFormat, pointLength: header.pointLength, scale: header.scale, offset: header.offset };
  return {
    kind: "COPC", total: header.count,
    cube: { min: [f64(0) - half, f64(8) - half, f64(16) - half], size: half * 2 },
    extent: [...header.min, ...header.max], spacing: f64(32), crs: lasCrs(header),
    rootPage: { offset: u64(40), length: u64(48) },
    loadPage: async (page, request) => parseCopcHierarchy(await read(page.offset, page.offset + page.length, request)),
    request: (key, node) => ({ ...layout, ...(source.file ? { file: source.file } : { url: source.url }), begin: node.offset, end: node.offset + node.length, count: node.count }),
  };
}

export const isEptUrl = (value) => /\/ept\.json$/i.test(String(value || "").split(/[?#]/)[0]);

/** An Entwine Point Tile dataset from the address of its ept.json, in the same form as openCopc. */
export async function openEpt(url, { fetchImpl = globalThis.fetch } = {}) {
  const [, base, query] = String(url).split("#")[0].match(/^(.*)\/ept\.json(\?.*)?$/i) || [];
  if (!base) throw new Error("Give the address of the dataset's ept.json file.");
  const get = async (path, { signal } = {}) => {
    const response = await fetchImpl(`${base}/${path}${query || ""}`, { signal });
    if (!response.ok) throw new Error(`The point cloud could not be read (HTTP ${response.status}).`);
    return response.json();
  };
  const ept = await get("ept.json");
  const numbers = (value) => Array.isArray(value) && value.length === 6 && value.every(Number.isFinite);
  if (!numbers(ept.bounds)) throw new Error("This ept.json does not describe a point cloud.");
  if (ept.dataType !== "laszip") throw new Error(`This dataset stores its points as "${ept.dataType}"; only LAZ (laszip) datasets can be streamed.`);
  const srs = ept.srs || {};
  const declared = wktCrs(srs.wkt);
  const epsg = /^EPSG$/i.test(srs.authority || "") && Number(srs.horizontal) ? Number(srs.horizontal) : declared.epsg;
  const size = ept.bounds[3] - ept.bounds[0];
  return {
    kind: "EPT", total: Number(ept.points) || 0,
    cube: { min: ept.bounds.slice(0, 3), size },
    extent: numbers(ept.boundsConforming) ? ept.boundsConforming : ept.bounds,
    spacing: size / (Number(ept.span || ept.ticks) || 128),
    crs: { epsg: epsg || null, wkt: declared.wkt, verticalUnits: null, verticalFactor: declared.verticalFactor },
    rootPage: { key: ROOT_KEY },
    loadPage: async (page, request) => parseEptHierarchy(await get(`ept-hierarchy/${page.key}.json`, request)),
    request: (key, node) => ({ format: "laz", url: `${base}/ept-data/${key}.laz${query || ""}`, count: node.count }),
  };
}

/* ---------------- The tree ---------------- */

export function childKeys(key) {
  const [d, x, y, z] = key.split("-").map(Number);
  return Array.from({ length: 8 }, (_, i) => `${d + 1}-${x * 2 + (i & 1)}-${y * 2 + (i >> 1 & 1)}-${z * 2 + (i >> 2 & 1)}`);
}

/** A node's box in the file's CRS, cut to where the data is; null when the data does not reach it. */
export function nodeBox({ cube, extent }, key) {
  const [d, ...at] = key.split("-").map(Number);
  const size = cube.size / 2 ** d;
  const low = at.map((index, axis) => Math.max(cube.min[axis] + index * size, extent[axis]));
  const high = at.map((index, axis) => Math.min(cube.min[axis] + (index + 1) * size, extent[axis + 3]));
  return low.some((value, axis) => value > high[axis] + 1e-6) ? null : [...low, ...high];
}

/**
 * How a box shows on screen: null when it is outside the view, else the pixels one Mercator unit
 * covers at its nearest corner. `box` is [x0, y0, z0, x1, y1, z1] and `matrix` (column-major, 16)
 * takes the same units to clip space.
 */
export function boxOnScreen(box, matrix, height) {
  const outside = [0, 0, 0, 0];
  let nearest = Infinity;
  for (let corner = 0; corner < 8; corner++) {
    const x = box[corner & 1 ? 3 : 0], y = box[corner & 2 ? 4 : 1], z = box[corner & 4 ? 5 : 2];
    const cx = matrix[0] * x + matrix[4] * y + matrix[8] * z + matrix[12];
    const cy = matrix[1] * x + matrix[5] * y + matrix[9] * z + matrix[13];
    const cw = matrix[3] * x + matrix[7] * y + matrix[11] * z + matrix[15];
    if (cx < -cw) outside[0]++; if (cx > cw) outside[1]++; if (cy < -cw) outside[2]++; if (cy > cw) outside[3]++;
    if (cw < nearest) nearest = cw;
  }
  if (outside.includes(8)) return null;
  const focal = Math.hypot(matrix[1], matrix[5], matrix[9]);
  // A corner at or behind the eye: as close as can be.
  return (focal * height) / 2 / Math.max(nearest, focal * 1e-12);
}

/** How far a box's middle is from the middle of the view: 0 there, 1 at the edge or beyond. */
export function offCentre(box, matrix) {
  const [x, y, z] = [0, 1, 2].map((axis) => (box[axis] + box[axis + 3]) / 2);
  const w = matrix[3] * x + matrix[7] * y + matrix[11] * z + matrix[15];
  if (!(w > 0)) return 0;
  return Math.min(1, Math.hypot(matrix[0] * x + matrix[4] * y + matrix[8] * z + matrix[12], matrix[1] * x + matrix[5] * y + matrix[9] * z + matrix[13]) / w);
}

/**
 * The nodes to draw, most visible first: { keys, pages, points }. Every parent of a chosen node
 * is chosen before it. `nodes` maps keys to hierarchy entries, `measure(key)` gives the pixels
 * between neighbouring points of that node (null when out of view). `rank(key, px)` orders nodes
 * when the budget is short, by default the widest spacing first. `pages` are index pages the view
 * needs next.
 */
export function selectNodes({ nodes, measure, rank = (key, px) => px, budget, spacingPx = 1.5, maxNodes = 1500 }) {
  const keys = [], pages = [];
  const open = [];
  let points = 0;
  const consider = (key) => {
    const node = nodes.get(key);
    if (!node) return;
    const px = measure(key);
    if (px !== null) open.push({ key, node, px, rank: rank(key, px) });
  };
  consider(ROOT_KEY);
  while (open.length && keys.length < maxNodes) {
    let best = 0;
    for (let i = 1; i < open.length; i++) if (open[i].rank > open[best].rank) best = i;
    const { key, node, px } = open.splice(best, 1)[0];
    if (node.page) { pages.push({ key, page: node.page }); continue; }
    if (points && points + node.count > budget) break;
    keys.push(key);
    points += node.count;
    if (px > spacingPx) childKeys(key).forEach(consider);
  }
  return { keys, pages, points };
}
