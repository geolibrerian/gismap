// Point cloud bytes to arrays ready to draw: whole LAS, LAZ and XYZ files, and single nodes of
// streamed clouds. Runs in js/pointcloud-worker.js, which supplies the LAZ decoder, so a large
// file never holds up the map.
import { lasCrs, readLasHeader, readLasPoints } from "./pointcloud-las.js?v=0.108.0-captures";
import { parseXyz } from "./pointcloud-color.js?v=0.108.0-captures";
import { mercator, mercatorScale, projectionFor, unitFactor } from "./geo-frame.js?v=0.108.0-captures";
import { megabytes, readBuffer } from "./data/bounded-read.js?v=0.103.0-memory";

export const TEXT_EXTENSIONS = Object.freeze(["xyz", "pts", "txt", "csv"]);
const extensionOf = (name) => String(name || "").split(/[?#]/)[0].split(".").pop().toLowerCase();

/** What to say when a browser refuses a file from another site (it gives no reason, only a failed request). */
export function blockedMessage(url) {
  let host = "This server";
  try { host = new URL(url).hostname; } catch { /* Not an absolute address. */ }
  return `${host} could not be read from the browser: it may be offline, or may not allow other sites to read its files. Download the file and drop it on the map instead.`;
}

/** Runs a compressed file or chunk through laz-perf: `use(record)`, where record(i) is the next point's bytes. */
function withDecoder(lazPerf, bytes, open, use) {
  const data = lazPerf._malloc(bytes.byteLength);
  let decoder = null, point = 0;
  try {
    lazPerf.HEAPU8.set(bytes, data);
    const opened = open(data);
    decoder = opened.decoder;
    point = lazPerf._malloc(opened.pointLength);
    // Memory can grow (and move) while decoding, so the view is made for each point.
    return use(() => { decoder.getPoint(point); return new DataView(lazPerf.HEAPU8.buffer, point, opened.pointLength); }, decoder);
  } finally {
    decoder?.delete();
    lazPerf._free(data);
    if (point) lazPerf._free(point);
  }
}

/** Points of a LAS or LAZ file's bytes, in the file's CRS. */
export function decodeFile(buffer, lazPerf, options = {}) {
  const header = readLasHeader(buffer);
  const crs = lasCrs(header);
  if (header.compressed) {
    return withDecoder(lazPerf, new Uint8Array(buffer), (data) => {
      const decoder = new lazPerf.LASZip();
      decoder.open(data, buffer.byteLength);
      return { decoder, pointLength: decoder.getPointLength() };
    }, (record, decoder) => ({ crs, ...readLasPoints({ ...header, count: decoder.getCount() }, record, options) }));
  }
  if (header.pointOffset + header.count * header.pointLength > buffer.byteLength) throw new Error("The LAS file is truncated.");
  return { crs, ...readLasPoints(header, (i) => new DataView(buffer, header.pointOffset + i * header.pointLength, header.pointLength), options) };
}

/** Points of one COPC chunk. `request` is what an octree source's request() gives. */
export function decodeChunk(bytes, lazPerf, request) {
  return withDecoder(lazPerf, bytes, (data) => {
    const decoder = new lazPerf.ChunkDecoder();
    decoder.open(request.pointFormat, request.pointLength, data);
    return { decoder, pointLength: request.pointLength };
  }, (record) => readLasPoints(request, record, { maxPoints: Infinity }));
}

/** The projection of a cloud's coordinates. Its own WKT is used when its EPSG code cannot be looked up. */
export async function cloudProjection(crs, override) {
  const code = override || (crs?.epsg ? `EPSG:${crs.epsg}` : crs?.wkt);
  if (!code) throw new Error("This point cloud does not say which coordinate system it uses. Add scene3d.crs, such as EPSG:26910 or EPSG:2992.");
  const projection = await projectionFor(code).catch((error) => { if (override || !crs?.epsg || !crs.wkt) throw error; return projectionFor(crs.wkt); });
  const zFactor = crs?.verticalFactor || (crs?.verticalUnits ? unitFactor(crs.verticalUnits) : projection.unitFactor);
  return { projection, zFactor, label: /^EPSG:/i.test(code) ? code.toUpperCase() : "WKT/proj4" };
}

/**
 * Arrays to draw: { count, origin, positions, colors, details, classCounts, bounds, heights, rgbMax, has }.
 * `positions` are metres east and north of `origin` (Mercator units), at `scale` Mercator units per
 * metre, and elevation in metres. `colors` holds red, green, blue and class; `details` holds
 * intensity (high byte, low byte), return number and number of returns.
 */
export function placePoints(cloud, { projection, zFactor = 1, scale = null, rgbMax = 0 }) {
  const { count } = cloud;
  const xs = new Float64Array(count), ys = new Float64Array(count);
  let west = Infinity, south = Infinity, east = -Infinity, north = -Infinity, low = Infinity, high = -Infinity, x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (let i = 0; i < count; i++) {
    const [lon, lat] = projection.forward(cloud.positions[i * 3], cloud.positions[i * 3 + 1]);
    const [x, y] = mercator(lon, lat);
    xs[i] = x; ys[i] = y;
    if (lon < west) west = lon; if (lon > east) east = lon; if (lat < south) south = lat; if (lat > north) north = lat;
    if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
  }
  if (!(Number.isFinite(west) && Number.isFinite(east) && Math.abs(west) <= 180 && Math.abs(east) <= 180 && south >= -90 && north <= 90 && Number.isFinite(y0 + y1))) throw new Error("The points did not reproject to valid longitude and latitude; check the CRS.");
  const origin = [(x0 + x1) / 2, (y0 + y1) / 2];
  const unit = scale || mercatorScale((south + north) / 2);
  // 8-bit colours are often stored as they are in the 16-bit fields.
  if (cloud.rgb && !rgbMax) { for (let i = 0; i < count * 3; i++) if (cloud.rgb[i] > rgbMax) rgbMax = cloud.rgb[i]; rgbMax = rgbMax > 255 ? 65535 : rgbMax ? 255 : 0; }
  const positions = new Float32Array(count * 3), colors = new Uint8Array(count * 4), details = new Uint8Array(count * 4), classCounts = new Uint32Array(256);
  const shade = rgbMax ? 255 / rgbMax : 0;
  for (let i = 0; i < count; i++) {
    const z = cloud.positions[i * 3 + 2] * zFactor;
    if (z < low) low = z; if (z > high) high = z;
    positions[i * 3] = (xs[i] - origin[0]) / unit; positions[i * 3 + 1] = (origin[1] - ys[i]) / unit; positions[i * 3 + 2] = z;
    if (shade) for (let c = 0; c < 3; c++) colors[i * 4 + c] = Math.min(255, cloud.rgb[i * 3 + c] * shade);
    const code = cloud.classification?.[i] ?? 0;
    colors[i * 4 + 3] = code; classCounts[code]++;
    const intensity = cloud.intensity?.[i] ?? 0, returns = cloud.returns?.[i] ?? 0;
    details[i * 4] = intensity >> 8; details[i * 4 + 1] = intensity & 255; details[i * 4 + 2] = returns & 15; details[i * 4 + 3] = returns >> 4;
  }
  return {
    count, origin, scale: unit, positions, colors, details, classCounts, bounds: [west, south, east, north], heights: [low, high], rgbMax,
    has: { rgb: rgbMax > 0, classification: Boolean(cloud.classification), intensity: Boolean(cloud.intensity?.some((value) => value > 0)), returns: Boolean(cloud.returns?.some((value) => value > 0)) },
  };
}

const download = async (url, options) => {
  try { return await fetch(url, options); } catch (error) { if (error?.name === "AbortError") throw error; throw new Error(blockedMessage(url)); }
};

/** The whole file is held while it is read, so a file larger than `maxBytes` is refused before it is. */
async function readSource({ url, file, maxBytes = Infinity }) {
  const tooLarge = `This point cloud is larger than the ${megabytes(maxBytes)} this device can open whole. Convert it to COPC (.copc.laz), which streams at any size, or allow more under Tools → Memory & performance.`;
  if (file?.size > maxBytes) throw new Error(tooLarge);
  if (file) return { name: file.name, buffer: await file.arrayBuffer() };
  const response = await download(url);
  if (!response.ok) throw new Error(`The point cloud could not be downloaded (HTTP ${response.status}).`);
  return { name: url, buffer: await readBuffer(response, { maxBytes, tooLarge }) };
}

/** A whole file, placed: placePoints' result with { total, step, crs }. `loadLazPerf` is called only for LAZ. */
export async function readWholeCloud(source, options, loadLazPerf) {
  const { name, buffer } = await readSource(source);
  let cloud;
  if (TEXT_EXTENSIONS.includes(extensionOf(name))) cloud = parseXyz(new TextDecoder().decode(buffer), options);
  else cloud = decodeFile(buffer, readLasHeader(buffer).compressed ? await loadLazPerf() : null, options);
  if (!cloud.count) throw new Error("The point cloud has no points.");
  const { projection, zFactor, label } = await cloudProjection(cloud.crs, options.crs);
  return { ...placePoints(cloud, { projection, zFactor }), total: cloud.total, step: cloud.step, crs: label };
}

/** One node of a streamed cloud, placed. `definition` is a projection the page has already looked up. */
export async function readNode({ request, definition, zFactor, scale, rgbMax }, loadLazPerf, { signal } = {}) {
  let bytes;
  if (request.file) bytes = new Uint8Array(await request.file.slice(request.begin, request.end).arrayBuffer());
  else {
    const ranged = request.begin !== undefined;
    const response = await download(request.url, { signal, ...(ranged ? { headers: { Range: `bytes=${request.begin}-${request.end - 1}` } } : {}) });
    if (!response.ok || (ranged && response.status !== 206)) throw new Error(`Part of the point cloud could not be read (HTTP ${response.status}).`);
    bytes = new Uint8Array(await response.arrayBuffer());
  }
  const [lazPerf, projection] = await Promise.all([loadLazPerf(), projectionFor(definition)]);
  const cloud = request.format === "copc" ? decodeChunk(bytes, lazPerf, request) : decodeFile(bytes.buffer, lazPerf, { maxPoints: Infinity });
  return placePoints(cloud, { projection, zFactor, scale, rgbMax });
}
