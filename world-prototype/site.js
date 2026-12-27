// One small site from a streamed point cloud (COPC or EPT), at full density, in metres around its centre.
import { childKeys, isEptUrl, nodeBox, openCopc, openEpt, ROOT_KEY } from "../js/pointcloud-octree.js?v=0.104.0-pointstream";
import { cloudProjection } from "../js/pointcloud-read.js?v=0.104.0-pointstream";
import { decodeNode } from "../js/engines/three/point-workers.js?v=0.104.0-pointstream";
import { fromMercator, mercator, mercatorScale } from "../js/geo-frame.js?v=0.104.0-pointstream";
import { isHeldOut } from "./field.js";

const GROUND = 2, NOISE = new Set([7, 18]);
const MAX_POINTS = 6_000_000;

/** A streamed cloud and what is needed to place it. */
export async function openSurvey({ url, crs }) {
  const source = isEptUrl(url) ? await openEpt(url) : await openCopc({ url });
  if (!source) throw new Error("World needs a streamed point cloud: a COPC file (.copc.laz) or an EPT dataset (ept.json).");
  const { projection, zFactor, label } = await cloudProjection(source.crs, crs);
  const [x0, y0, , x1, y1] = source.extent;
  const corners = [[x0, y0], [x1, y0], [x0, y1], [x1, y1]].map(([x, y]) => projection.forward(x, y));
  const lons = corners.map(([lon]) => lon), lats = corners.map(([, lat]) => lat);
  return { source, projection, zFactor, label, bounds: [Math.min(...lons), Math.min(...lats), Math.max(...lons), Math.max(...lats)] };
}

/**
 * Every point within `half` metres of `center` [lon, lat], east and north:
 * { center, ground: { points, colors }, held, others: { count, positions, colors, classes }, total }.
 * `held` are the ground points put aside for checking; nothing is built from them.
 */
export async function loadSite({ source, projection, zFactor }, { center, half, workers = 4, signal, onProgress = () => {} }) {
  const [mx, my] = mercator(...center), unit = mercatorScale(center[1]);
  const corners = [[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([x, y]) => projection.inverse(...fromMercator(mx + x * half * unit, my - y * half * unit)));
  const [west, east] = [Math.min(...corners.map(([x]) => x)), Math.max(...corners.map(([x]) => x))];
  const [south, north] = [Math.min(...corners.map(([, y]) => y)), Math.max(...corners.map(([, y]) => y))];
  const nodes = await source.loadPage(source.rootPage), wanted = [];
  const open = [ROOT_KEY];
  while (open.length) {
    const key = open.pop();
    let node = nodes.get(key);
    const box = node && nodeBox(source, key);
    if (!box || box[0] > east || box[3] < west || box[1] > north || box[4] < south) continue;
    if (node.page) {
      (await source.loadPage(node.page)).forEach((entry, name) => { if (name === key || !nodes.has(name)) nodes.set(name, entry); });
      node = nodes.get(key);
      if (!node || node.page) continue;
    }
    if (node.count) wanted.push({ key, node });
    open.push(...childKeys(key));
  }
  if (!wanted.length) throw new Error("The survey has no points at this place.");
  if (wanted.reduce((sum, { node }) => sum + node.count, 0) > MAX_POINTS * 4) throw new Error("There are too many points here for the prototype. Choose a smaller site.");

  const ground = { points: [], colors: [] }, held = [], other = { positions: [], colors: [], classes: [] };
  let done = 0, total = 0, rgbMax = 0, next = 0;
  const take = async () => {
    while (next < wanted.length) {
      const { key, node } = wanted[next++];
      const chunk = await decodeNode({ request: source.request(key, node), definition: projection.definition, zFactor, scale: unit, rgbMax }, { workers, signal });
      rgbMax ||= chunk.rgbMax;
      const east0 = (chunk.origin[0] - mx) / unit, north0 = (my - chunk.origin[1]) / unit;
      for (let i = 0; i < chunk.count; i++) {
        const x = east0 + chunk.positions[i * 3], y = north0 + chunk.positions[i * 3 + 1], z = chunk.positions[i * 3 + 2];
        if (Math.abs(x) >= half || Math.abs(y) >= half) continue;
        const code = chunk.colors[i * 4 + 3];
        if (NOISE.has(code)) continue;
        total++;
        const [r, g, b] = [chunk.colors[i * 4] / 255, chunk.colors[i * 4 + 1] / 255, chunk.colors[i * 4 + 2] / 255];
        if (code !== GROUND) { other.positions.push(x, y, z); other.colors.push(r, g, b); other.classes.push(code); }
        else if (isHeldOut(x, y, z)) held.push(x, y, z);
        else { ground.points.push(x, y, z); ground.colors.push(r, g, b); }
      }
      if (total > MAX_POINTS) throw new Error("There are too many points here for the prototype. Choose a smaller site.");
      onProgress(++done / wanted.length);
    }
  };
  // The first chunk settles how colours are stored; the rest load together.
  const rest = wanted.length; next = 0;
  if (rest) { const all = wanted.splice(1); await take(); wanted.push(...all); }
  await Promise.all(Array.from({ length: workers }, take));
  if (ground.points.length < 3000) throw new Error("There are too few points classed as ground here to build a surface.");
  return {
    center, half, unit, total, hasColor: rgbMax > 0,
    ground: { points: Float64Array.from(ground.points), colors: Float32Array.from(ground.colors) }, held: Float64Array.from(held),
    others: { count: other.classes.length, positions: Float32Array.from(other.positions), colors: Float32Array.from(other.colors), classes: Uint8Array.from(other.classes) },
  };
}
