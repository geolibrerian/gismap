// The ground points of one small site from a streamed survey, in metres around its centre.
import { childKeys, nodeBox, ROOT_KEY } from "../js/pointcloud-octree.js?v=0.108.0-captures";
import { decodeNode } from "../js/engines/three/point-workers.js?v=0.108.0-captures";
import { fromMercator, mercator, mercatorScale } from "../js/geo-frame.js?v=0.108.0-captures";
import { isHeldOut } from "./field.js";

const GROUND = 2, MAX_POINTS = 5_000_000;

/**
 * The ground points within `half` metres of `center` [lon, lat], east and north:
 * { center, half, unit, ground: { points, colors }, held, total, hasColor, whole }.
 * `held` are the points put aside for checking; nothing is built from them. `whole` is false when
 * the survey is so dense that its finest points were left out.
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
  // Each level of a survey holds points the coarser ones do not. All levels are read, coarse to
  // fine, until the next would hold too much; a level is never read in part.
  const depth = (key) => Number(key.split("-", 1)[0]), levels = [];
  for (const { key, node } of wanted) {
    const box = nodeBox(source, key), part = Math.max(0, Math.min(box[3], east) - Math.max(box[0], west)) * Math.max(0, Math.min(box[4], north) - Math.max(box[1], south)) / Math.max(1e-9, (box[3] - box[0]) * (box[4] - box[1]));
    levels[depth(key)] = (levels[depth(key)] || 0) + node.count * part;
  }
  let deepest = 0, sum = 0;
  for (let level = 0; level < levels.length; level++) { sum += levels[level] || 0; if (sum > MAX_POINTS && level) break; deepest = level; }
  const whole = deepest === levels.length - 1;
  wanted.splice(0, wanted.length, ...wanted.filter(({ key }) => depth(key) <= deepest).sort((a, b) => depth(a.key) - depth(b.key)));

  const ground = { points: [], colors: [] }, held = [];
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
        total++;
        if (code !== GROUND) continue;
        const [r, g, b] = [chunk.colors[i * 4] / 255, chunk.colors[i * 4 + 1] / 255, chunk.colors[i * 4 + 2] / 255];
        if (isHeldOut(x, y, z)) held.push(x, y, z);
        else { ground.points.push(x, y, z); ground.colors.push(r, g, b); }
      }
      onProgress(++done / wanted.length);
    }
  };
  // The first chunk settles how colours are stored; the rest load together.
  const rest = wanted.length; next = 0;
  if (rest) { const all = wanted.splice(1); await take(); wanted.push(...all); }
  await Promise.all(Array.from({ length: workers }, take));
  if (ground.points.length < 3000) throw new Error("Too few points here are classed as ground to build a surface from. The terrain model stays in place.");
  return {
    center, half, unit, total, whole, hasColor: rgbMax > 0,
    ground: { points: Float64Array.from(ground.points), colors: Float32Array.from(ground.colors) }, held: Float64Array.from(held),
  };
}
