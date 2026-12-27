// What World's workers do: turn elevation, pictures, building tiles and LiDAR into arrays ready
// for the graphics card. Loaded by worker.js, which supplies the LAZ decoder.
import { cloudProjection, decodeChunk, decodeFile } from "../js/pointcloud-read.js?v=0.108.0-captures";
import { projectionFor } from "../js/geo-frame.js?v=0.108.0-captures";
import { readLasHeader } from "../js/pointcloud-las.js?v=0.108.0-captures";
import { RADIUS, tileBox, tileLat, tileLon, tilePlace, toEcef } from "./globe.js";
import { GRID, groundMesh, heightIn, heightsOf } from "./ground-grid.js";
import { BASES } from "./maps.js";
import { namesIn } from "./names.js";
import { FLAG, readTileLayer, shapesOf, Solid } from "./shapes.js";

const RAD = Math.PI / 180;
const DOT = 24;
const DEM = "https://tiles.mapterhorn.com", DEM_SIZE = 512, DEM_DEEPEST = 17, PICTURE = 256;

/** Remembers the last `limit` answers, and promises still on their way. */
function memory(limit, make) {
  const kept = new Map();
  return (key, ...rest) => {
    let found = kept.get(key);
    if (found) kept.delete(key); else { found = make(key, ...rest); found.catch(() => kept.delete(key)); }
    kept.set(key, found);
    if (kept.size > limit) kept.delete(kept.keys().next().value);
    return found;
  };
}
/** The file, or null when there is none at that address. Tries again once when the network fails. */
async function fetchBlob(url) {
  for (let i = 0; ; i++) {
    try {
      const response = await fetch(url);
      if (response.status === 404 || response.status === 403 || response.status === 204) return null;
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const blob = await response.blob();
      return blob.size > 60 ? blob : null;
    } catch (error) { if (i) throw error; await new Promise((resolve) => setTimeout(resolve, 600)); }
  }
}

/* ---------------- Elevation ---------------- */

/** One elevation tile's heights in metres, or null where the source has none this fine. */
const demTile = memory(40, async (key) => {
  const blob = await fetchBlob(`${DEM}/${key}.webp`);
  if (!blob) return null;
  const bitmap = await createImageBitmap(blob, { colorSpaceConversion: "none", premultiplyAlpha: "none" });
  const context = new OffscreenCanvas(DEM_SIZE, DEM_SIZE).getContext("2d", { willReadFrequently: true });
  context.drawImage(bitmap, 0, 0, DEM_SIZE, DEM_SIZE); bitmap.close();
  return heightsOf(context.getImageData(0, 0, DEM_SIZE, DEM_SIZE).data);
});
/** The finest elevation tile that holds a tile, at most as fine as asked for: { z, x, y, heights }. */
async function demFor(z, x, y, deepest) {
  let at = Math.min(z, deepest, DEM_DEEPEST);
  for (; at >= 0; at--) {
    const down = 2 ** (z - at), [tx, ty] = [Math.floor(x / down), Math.floor(y / down)];
    const heights = await demTile(`${at}/${tx}/${ty}`);
    if (heights) return { z: at, x: tx, y: ty, heights };
  }
  return null;
}
/** Reads the ground at any place in a box [west, south, east, north], from samples about `spacing` metres apart. */
async function groundOver(box, spacing, most = 9) {
  const lat = (box[1] + box[3]) / 2;
  let z = Math.max(8, Math.min(15, Math.round(Math.log2((2 * Math.PI * RADIUS * Math.cos(lat * RAD)) / (DEM_SIZE * Math.max(1, spacing))))));
  let span;
  for (; ; z--) {
    const [x0, y0] = tilePlace(box[0], box[3], z), [x1, y1] = tilePlace(box[2], box[1], z);
    span = [Math.floor(x0), Math.floor(y0), Math.floor(x1), Math.floor(y1)];
    if ((span[2] - span[0] + 1) * (span[3] - span[1] + 1) <= most || z <= 1) break;
  }
  const tiles = new Map(), jobs = [];
  for (let y = span[1]; y <= span[3]; y++) for (let x = span[0]; x <= span[2]; x++) jobs.push(demFor(z, x, y, z).then((dem) => tiles.set(`${x}/${y}`, dem)));
  await Promise.all(jobs);
  const level = z;
  return (lon, lat2) => { const [x, y] = tilePlace(lon, lat2, level), dem = tiles.get(`${Math.floor(x)}/${Math.floor(y)}`); return dem ? heightIn(dem, level, x, y) : NaN; };
}

/* ---------------- Pictures ---------------- */

const picture = memory(160, async (url) => { const blob = await fetchBlob(url); return blob ? createImageBitmap(blob) : null; });
const missing = new Set();
/** Draws a map tile over a canvas, from the finest picture there is at that place. */
async function paint(context, source, z, x, y) {
  for (let up = 0; up <= z; up++) {
    if (z - up > source.deepest) continue;
    const url = source.url(z - up, x >> up, y >> up);
    if (missing.has(url)) continue;
    const image = await picture(url).catch(() => null);
    if (!image) { missing.add(url); if (missing.size > 5000) missing.clear(); continue; }
    const part = image.width / 2 ** up;
    // Rather than one flat colour far past the finest picture, stop.
    if (part < 2) return false;
    context.imageSmoothingQuality = "high";
    context.drawImage(image, (x - ((x >> up) << up)) * part, (y - ((y >> up) << up)) * part, part, part, 0, 0, context.canvas.width, context.canvas.height);
    return true;
  }
  return false;
}
/** The colours of a picture tile, for points and roofs. */
const pixels = memory(90, async (key) => {
  const [base, z, x, y] = key.split("/"), context = new OffscreenCanvas(PICTURE, PICTURE).getContext("2d", { willReadFrequently: true });
  return (await paint(context, BASES[base], Number(z), Number(x), Number(y))) ? context.getImageData(0, 0, PICTURE, PICTURE).data : null;
});
/** Reads the picture at any place in a box: (lon, lat) → offset into colours, through `use(data, at)`. */
async function pictureOver(base, box, spacing, most = 16) {
  if (!BASES[base]?.photo) base = "satellite";
  const lat = (box[1] + box[3]) / 2;
  let z = Math.max(3, Math.min(BASES[base].deepest, Math.ceil(Math.log2((2 * Math.PI * RADIUS * Math.cos(lat * RAD)) / (PICTURE * Math.max(0.2, spacing))))));
  let span;
  for (; ; z--) {
    const [x0, y0] = tilePlace(box[0], box[3], z), [x1, y1] = tilePlace(box[2], box[1], z);
    span = [Math.floor(x0), Math.floor(y0), Math.floor(x1), Math.floor(y1)];
    if ((span[2] - span[0] + 1) * (span[3] - span[1] + 1) <= most || z <= 1) break;
  }
  const wide = span[2] - span[0] + 1, tiles = [], jobs = [];
  for (let y = span[1]; y <= span[3]; y++) for (let x = span[0]; x <= span[2]; x++) { const at = (y - span[1]) * wide + x - span[0]; jobs.push(pixels(`${base}/${z}/${x}/${y}`).then((data) => { tiles[at] = data; }, () => {})); }
  await Promise.all(jobs);
  const level = z;
  return (lon, lat2, out, to) => {
    const [x, y] = tilePlace(lon, lat2, level), tx = Math.floor(x), ty = Math.floor(y);
    const data = tx < span[0] || tx > span[2] || ty < span[1] || ty > span[3] ? null : tiles[(ty - span[1]) * wide + tx - span[0]];
    if (!data) return false;
    const at = (Math.min(255, Math.floor((y - ty) * PICTURE)) * PICTURE + Math.min(255, Math.floor((x - tx) * PICTURE))) * 4;
    out[to] = data[at]; out[to + 1] = data[at + 1]; out[to + 2] = data[at + 2];
    return true;
  };
}

/* ---------------- Ground tiles ---------------- */

/** Shapes the user added that lie flat, drawn into the pictures: [{ box, kind, rings, fill, stroke, width }]. */
let drape = [];
export const setDrape = (shapes) => { drape = shapes; };
function paintDrape(context, z, x, y) {
  const [west, south, east, north] = tileBox(z, x, y), size = context.canvas.width;
  for (const shape of drape) {
    if (shape.box[0] > east || shape.box[2] < west || shape.box[1] > north || shape.box[3] < south) continue;
    context.beginPath();
    for (const ring of shape.rings) ring.forEach(([lon, lat], i) => { const [px, py] = tilePlace(lon, lat, z); context[i ? "lineTo" : "moveTo"]((px - x) * size, (py - y) * size); });
    if (shape.kind === "area") { context.fillStyle = shape.fill; context.fill("evenodd"); }
    context.strokeStyle = shape.stroke; context.lineWidth = shape.width * (size / 256); context.lineJoin = context.lineCap = "round"; context.stroke();
  }
}

/** OpenStreetMap's vector tiles hold buildings, names and borders. */
let vectorUrl = null;
const vectorTile = memory(6, async (key) => {
  vectorUrl ??= fetch("https://tiles.openfreemap.org/planet").then((response) => response.json()).then(({ tiles }) => tiles[0]).catch((error) => { vectorUrl = null; throw error; });
  const [z, x, y] = key.split("/"), blob = await fetchBlob((await vectorUrl).replace("{z}", z).replace("{x}", x).replace("{y}", y));
  return blob && new Uint8Array(await blob.arrayBuffer());
});
const names = async ({ z, x, y }) => { const bytes = await vectorTile(`${z}/${x}/${y}`); return { result: bytes ? namesIn(bytes, { z, x, y }) : [], transfer: [] }; };

const BORDERS_TO = 10;
/** Lines between countries and, closer in, their states. */
async function paintBorders(context, z, x, y) {
  let up = Math.min(z, 3);
  // Level 2 is far heavier than its neighbours.
  if (z - up === 2) up++;
  const bytes = await vectorTile(`${z - up}/${x >> up}/${y >> up}`), layer = bytes && readTileLayer(bytes, "boundary"); if (!layer) return;
  const size = context.canvas.width, scale = (size * 2 ** up) / layer.extent, dx = (x - ((x >> up) << up)) * size, dy = (y - ((y >> up) << up)) * size;
  for (const { type, properties, rings } of layer.features) {
    const level = properties.admin_level;
    if (type !== 2 || properties.maritime || !(level === 2 || (level === 4 && z >= 4))) continue;
    context.setLineDash(properties.disputed ? [4, 3] : []); context.strokeStyle = level === 2 ? "rgb(255 244 214 / 85%)" : "rgb(255 255 255 / 50%)"; context.lineWidth = level === 2 ? 1.6 : 1; context.lineJoin = "round";
    context.beginPath(); for (const line of rings) line.forEach(([px, py], i) => context[i ? "lineTo" : "moveTo"](px * scale - dx, py * scale - dy)); context.stroke();
  }
  context.setLineDash([]);
}

async function groundTile({ z, x, y, base, labels }) {
  const context = new OffscreenCanvas(PICTURE, PICTURE).getContext("2d");
  const paper = async () => {
    const source = BASES[base];
    context.fillStyle = source.paper || "#0b2a45"; context.fillRect(0, 0, PICTURE, PICTURE);
    if (source.url) await paint(context, source, z, x, y);
    paintDrape(context, z, x, y);
    if (labels && !source.named && z <= BORDERS_TO) await paintBorders(context, z, x, y).catch(() => {});
    return context.canvas.transferToImageBitmap();
  };
  // 512 samples across an elevation tile serve eight ground tiles of 64.
  const [dem, image] = await Promise.all([demFor(z, x, y, Math.max(0, z - 3)).catch(() => null), paper()]);
  const mesh = groundMesh(z, x, y, (column, row) => (dem ? Math.max(-500, heightIn(dem, z, x + column / GRID, y + row / GRID)) : 0));
  return { result: { ...mesh, image, dem: dem?.z ?? null }, transfer: [mesh.corners, mesh.heights.buffer, image] };
}

/* ---------------- Buildings ---------------- */

const OLD_BUILDINGS = 5;
/** Building solids from a vector tile's bytes. Pure but for what it is handed: `ground` and `color` read a place. */
export function buildingSolids(bytes, { z, x, y }, { ground, color }) {
  const layer = readTileLayer(bytes, "building"), [west, , east, north] = tileBox(z, x, y), south = tileLat(y + 1, z);
  const middle = [(west + east) / 2, (north + south) / 2], solid = new Solid(toEcef(middle[0], middle[1], ground(...middle) || 0));
  let count = 0, assumed = 0;
  for (const { properties, rings, type } of layer?.features || []) {
    if (type !== 3 || properties.hide_3d) continue;
    for (const shape of shapesOf(rings)) {
      // Tiles overlap a little; a building belongs to the one its first corner is in.
      const [fx, fy] = shape[0][0];
      if (fx < 0 || fy < 0 || fx >= layer.extent || fy >= layer.extent) continue;
      const places = shape.map((ring) => ring.map(([px, py]) => [tileLon(x + px / layer.extent, z), tileLat(y + py / layer.extent, z)]));
      let base = Infinity;
      for (const place of places[0]) { const h = ground(...place); if (h < base) base = h; }
      if (!Number.isFinite(base)) base = 0;
      const height = Number(properties.render_height) || OLD_BUILDINGS, from = Number(properties.render_min_height) || 0;
      // The tiles fill in 5 m where nobody recorded a height or a number of floors.
      const guess = height === OLD_BUILDINGS, roof = color(places[0]);
      if (guess) assumed++;
      count++;
      solid.block(places, base + from - (from ? 0 : 2), base + height, { roof, wall: roof.map((value) => value * 0.45 + 118), flag: guess ? FLAG.assumed : FLAG.plain });
    }
  }
  return { ...solid.done(), count, assumed };
}
/** Where a tile's buildings stand on the ground, seen from above: a square of bytes, not 0 inside one. */
function footprints(bytes, wide = 1024) {
  const layer = readTileLayer(bytes, "building"), context = new OffscreenCanvas(wide, wide).getContext("2d", { willReadFrequently: true });
  if (!layer) return null;
  const scale = wide / layer.extent;
  for (const { properties, rings, type } of layer.features) {
    if (type !== 3 || Number(properties.render_min_height) > 2.5) continue;
    context.beginPath(); for (const ring of rings) ring.forEach(([px, py], i) => context[i ? "lineTo" : "moveTo"](px * scale, py * scale)); context.fill("evenodd");
  }
  const { data } = context.getImageData(0, 0, wide, wide), out = new Uint8Array(wide * wide);
  for (let i = 0; i < out.length; i++) out[i] = data[i * 4 + 3] > 60 ? 1 : 0;
  return out;
}
async function buildings({ x, y, z = 14, base }) {
  const bytes = await vectorTile(`${z}/${x}/${y}`);
  if (!bytes) return { result: null, transfer: [] };
  const box = tileBox(z, x, y), [ground, read] = await Promise.all([groundOver(box, 6), pictureOver(base, box, 2)]);
  const one = [0, 0, 0];
  const color = (ring) => {
    // The middle of the outline and points half way to its corners: mostly roof, little street.
    let cx = 0, cy = 0, n = 0; const sum = [0, 0, 0];
    ring.forEach(([lon, lat]) => { cx += lon / ring.length; cy += lat / ring.length; });
    const every = Math.max(1, Math.floor(ring.length / 6));
    for (let i = -1; i < ring.length; i += i < 0 ? 1 : every) { const [lon, lat] = i < 0 ? [cx, cy] : [(cx + ring[i][0]) / 2, (cy + ring[i][1]) / 2]; if (read(lon, lat, one, 0)) { n++; for (let c = 0; c < 3; c++) sum[c] += one[c]; } }
    return n ? sum.map((value) => value / n) : [176, 170, 160];
  };
  const built = buildingSolids(bytes, { z, x, y }, { ground, color });
  const prints = footprints(bytes);
  return { result: { ...built, prints }, transfer: [built.corners, built.faces.buffer, ...(prints ? [prints.buffer] : [])] };
}

/** Heights of the ground at places [[lon, lat], …]. */
async function heights({ places }) {
  const out = new Float32Array(places.length);
  await Promise.all(places.map(async ([lon, lat], i) => { const [x, y] = tilePlace(lon, lat, 14), dem = await demFor(14, Math.floor(x), Math.floor(y), 14).catch(() => null); out[i] = heightIn(dem, 14, x, y); }));
  return { result: out, transfer: [out.buffer] };
}

/** The picture's colours at places: { lons, lats, spacing } to three bytes each. */
async function tint({ lons, lats, spacing, base }) {
  const box = [Infinity, Infinity, -Infinity, -Infinity], out = new Uint8Array(lons.length * 3).fill(160);
  for (let i = 0; i < lons.length; i++) { box[0] = Math.min(box[0], lons[i]); box[1] = Math.min(box[1], lats[i]); box[2] = Math.max(box[2], lons[i]); box[3] = Math.max(box[3], lats[i]); }
  const read = await pictureOver(base, box, spacing, 40);
  for (let i = 0; i < lons.length; i++) read(lons[i], lats[i], out, i * 3);
  return { result: out, transfer: [out.buffer] };
}

/* ---------------- LiDAR ---------------- */

/** The heights most of a piece's points lie between, and how far most of them stand over the ground; noise is left out. */
function reach(zs, words) {
  const every = Math.max(1, Math.floor(zs.length / 2000)), some = [], over = [];
  for (let i = 0; i < zs.length; i += every) { some.push(zs[i]); over.push((words[i * 12 + 11] & 16383) / 10); }
  some.sort((a, b) => a - b); over.sort((a, b) => a - b);
  return { low: some[Math.floor(some.length * 0.02)], high: some[Math.floor(some.length * 0.98)], over: over[Math.floor(over.length * 0.98)], count: zs.length };
}
const middleOf = (list) => { const sorted = Float64Array.from(list).sort(); return sorted.length ? sorted[sorted.length >> 1] : null; };

/**
 * Points packed for drawing, counted from their own middle: place (3 floats), height, colour and
 * class, intensity, and height above the ground (14 bits, decimetres) with the kind of return (2 bits).
 */
async function packPoints(cloud, order, { projection, zFactor, lift = 0, rgbMax = 0, spacing, base }) {
  const count = order ? order.length : cloud.count, lons = new Float64Array(count), lats = new Float64Array(count), zs = new Float64Array(count);
  const box = [Infinity, Infinity, -Infinity, -Infinity]; let low = Infinity, high = -Infinity;
  for (let i = 0; i < count; i++) {
    const from = order ? order[i] : i, [lon, lat] = projection.forward(cloud.positions[from * 3], cloud.positions[from * 3 + 1]), z = cloud.positions[from * 3 + 2] * zFactor + lift;
    lons[i] = lon; lats[i] = lat; zs[i] = z;
    if (lon < box[0]) box[0] = lon; if (lon > box[2]) box[2] = lon; if (lat < box[1]) box[1] = lat; if (lat > box[3]) box[3] = lat; if (z < low) low = z; if (z > high) high = z;
  }
  if (!(box[0] >= -180 && box[2] <= 180 && box[1] >= -90 && box[3] <= 90)) throw new Error("The points did not come out as longitude and latitude; check the coordinate system.");
  const [ground, photo] = await Promise.all([groundOver(box, Math.max(3, spacing)).catch(() => () => NaN), base ? pictureOver(base, box, spacing).catch(() => null) : null]);
  const center = toEcef((box[0] + box[2]) / 2, (box[1] + box[3]) / 2, (low + high) / 2);
  const bytes = new ArrayBuffer(count * DOT), floats = new Float32Array(bytes), small = new Uint8Array(bytes), words = new Uint16Array(bytes);
  const shade = cloud.rgb && rgbMax ? 255 / rgbMax : 0, classCounts = new Uint32Array(256), offs = [], levels = []; let radius = 0, bright = 0;
  for (let i = 0; i < count; i++) {
    const from = order ? order[i] : i, p = toEcef(lons[i], lats[i], zs[i]), f = i * 6, b = i * DOT, code = cloud.classification?.[from] ?? 0;
    const dx = p[0] - center[0], dy = p[1] - center[1], dz = p[2] - center[2], far = dx * dx + dy * dy + dz * dz;
    if (far > radius) radius = far;
    floats[f] = dx; floats[f + 1] = dy; floats[f + 2] = dz; floats[f + 3] = zs[i];
    if (shade) for (let c = 0; c < 3; c++) small[b + 16 + c] = Math.min(255, cloud.rgb[from * 3 + c] * shade);
    else if (!photo?.(lons[i], lats[i], small, b + 16)) { small[b + 16] = 168; small[b + 17] = 170; small[b + 18] = 166; }
    small[b + 19] = code; classCounts[code]++;
    const intensity = cloud.intensity?.[from] ?? 0, returns = cloud.returns?.[from] ?? 0, number = returns & 15, of = returns >> 4;
    words[i * 12 + 10] = intensity; if (intensity) bright++;
    const below = ground(lons[i], lats[i]), over = Number.isFinite(below) ? Math.max(0, Math.min(16383, Math.round((zs[i] - below) * 10))) : 0;
    words[i * 12 + 11] = over | ((of <= 1 ? 0 : number <= 1 ? 1 : number < of ? 2 : 3) << 14);
    if (code === 2 && Number.isFinite(below) && offs.length < 4000) { offs.push(zs[i] - below); levels.push(below); }
  }
  return {
    result: { dots: bytes, count, center, radius: Math.sqrt(radius), low, high, reach: reach(zs, words), box, classCounts, rgbMax, has: { rgb: shade > 0, intensity: bright > 0, returns: Boolean(cloud.returns?.some((value) => value >> 4 > 1)) }, off: middleOf(offs), level: middleOf(levels), checked: offs.length },
    transfer: [bytes, classCounts.buffer],
  };
}
const brightest = (cloud) => { let most = 0; if (cloud.rgb) for (let i = 0; i < cloud.count * 3; i++) if (cloud.rgb[i] > most) most = cloud.rgb[i]; return most > 255 ? 65535 : most ? 255 : 0; };

/** One node of a streamed survey. */
async function node({ request, definition, zFactor, lift, rgbMax, spacing, base }, lazPerf, signal) {
  let bytes;
  if (request.file) bytes = new Uint8Array(await request.file.slice(request.begin, request.end).arrayBuffer());
  else {
    const ranged = request.begin !== undefined;
    const response = await fetch(request.url, { signal, ...(ranged ? { headers: { Range: `bytes=${request.begin}-${request.end - 1}` } } : {}) });
    if (!response.ok || (ranged && response.status !== 206)) throw new Error(`Part of the survey could not be read (HTTP ${response.status}).`);
    bytes = new Uint8Array(await response.arrayBuffer());
  }
  const [perf, projection] = await Promise.all([lazPerf(), projectionFor(definition)]);
  signal?.throwIfAborted();
  const cloud = request.format === "copc" ? decodeChunk(bytes, perf, request) : decodeFile(bytes.buffer, perf, { maxPoints: Infinity });
  return packPoints(cloud, null, { projection, zFactor, lift, rgbMax: rgbMax || brightest(cloud), spacing, base });
}

/** The order that puts a file's points into square cells, shuffled inside each, so drawing the first part of a cell thins it evenly. */
export function cellsOf(positions, count, size, each = 60000) {
  const x0 = size.min[0], y0 = size.min[1], w = Math.max(1e-9, size.max[0] - x0), h = Math.max(1e-9, size.max[1] - y0);
  const wide = Math.max(1, Math.min(64, Math.ceil(Math.sqrt((count / each) * (w / h))))), tall = Math.max(1, Math.min(64, Math.ceil(count / each / wide)));
  const cells = Array.from({ length: wide * tall }, () => []);
  for (let i = 0; i < count; i++) cells[Math.min(tall - 1, Math.max(0, Math.floor(((positions[i * 3 + 1] - y0) / h) * tall))) * wide + Math.min(wide - 1, Math.max(0, Math.floor(((positions[i * 3] - x0) / w) * wide)))].push(i);
  let seed = 1;
  const random = () => ((seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff) / 0x80000000);
  return cells.filter((cell) => cell.length).map((cell) => { for (let i = cell.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [cell[i], cell[j]] = [cell[j], cell[i]]; } return Uint32Array.from(cell); });
}

/** A whole LAS or LAZ file the user opened. */
async function wholeFile({ file, crs, base, maxPoints }, lazPerf, signal, tell) {
  const buffer = await file.arrayBuffer(), header = readLasHeader(buffer);
  tell("Unpacking the points…");
  const cloud = decodeFile(buffer, header.compressed ? await lazPerf() : null, { maxPoints });
  if (!cloud.count) throw new Error("This file has no points.");
  const { projection, zFactor, label } = await cloudProjection(cloud.crs, crs);
  const min = [Infinity, Infinity], max = [-Infinity, -Infinity];
  for (let i = 0; i < cloud.count; i++) for (let a = 0; a < 2; a++) { const value = cloud.positions[i * 3 + a]; if (value < min[a]) min[a] = value; if (value > max[a]) max[a] = value; }
  const area = (max[0] - min[0]) * (max[1] - min[1]) * projection.unitFactor ** 2, spacing = Math.sqrt(Math.max(0.01, projection.definition.startsWith("+proj=longlat") ? 1 : area / cloud.count));
  const cells = cellsOf(cloud.positions, cloud.count, { min, max }), rgbMax = brightest(cloud), parts = [];
  for (const order of cells) { signal?.throwIfAborted(); parts.push(await packPoints(cloud, order, { projection, zFactor, rgbMax, spacing, base })); tell("Placing the points…", parts.length / cells.length); }
  return { result: { parts: parts.map(({ result }) => result), total: cloud.total, step: cloud.step, spacing, label, zFactor }, transfer: parts.flatMap(({ transfer }) => transfer) };
}

export const JOBS = { ground: groundTile, buildings, names, heights, tint, node, file: wholeFile, drape: async ({ shapes }) => { setDrape(shapes); return { result: null, transfer: [] }; } };
