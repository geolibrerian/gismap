// The shape of a ground tile: a square grid of corners at true size on the ellipsoid.
import { frameAt, RADIUS, sub, tileBox, tileLat, tileLon, tileWidth, toEcef } from "./globe.js";

const RAD = Math.PI / 180;
export const GRID = 64, SIDE = GRID + 1, SPOT = 24;

/** Heights from "terrarium" colours: red × 256 + green + blue / 256 − 32768. */
export function heightsOf(rgba) {
  const out = new Float32Array(rgba.length / 4);
  for (let i = 0; i < out.length; i++) out[i] = rgba[i * 4] * 256 + rgba[i * 4 + 1] + rgba[i * 4 + 2] / 256 - 32768;
  return out;
}
/** The height at a place given in tiles of level `z`, between the four samples around it. */
export function heightIn(dem, z, x, y, size = 512) {
  if (!dem) return 0;
  const scale = 2 ** (dem.z - z), limit = size - 1;
  const u = Math.min(limit, Math.max(0, (x * scale - dem.x) * size - 0.5)), v = Math.min(limit, Math.max(0, (y * scale - dem.y) * size - 0.5));
  const c = Math.min(limit - 1, Math.floor(u)), r = Math.min(limit - 1, Math.floor(v)), fx = u - c, fy = v - r, h = dem.heights, at = r * size + c;
  return (h[at] * (1 - fx) + h[at + 1] * fx) * (1 - fy) + (h[at + size] * (1 - fx) + h[at + size + 1] * fx) * fy;
}
/** A ground tile's corners: { corners, heights, low, high, center, radius }, from heights read by `at(column, row)`. */
export function groundMesh(z, x, y, at) {
  const [west, , east, north] = tileBox(z, x, y), south = tileLat(y + 1, z), middle = [(west + east) / 2, tileLat(y + 0.5, z)];
  const wide = GRID + 3, padded = new Float32Array(wide * wide); let low = Infinity, high = -Infinity;
  for (let row = -1; row <= SIDE; row++) for (let column = -1; column <= SIDE; column++) { const h = at(column, row); padded[(row + 1) * wide + column + 1] = h; if (h < low) low = h; if (h > high) high = h; }
  const center = toEcef(middle[0], middle[1], (low + high) / 2), count = SIDE * SIDE + SIDE * 4;
  const corners = new ArrayBuffer(count * SPOT), view = new DataView(corners), heights = new Float32Array(SIDE * SIDE);
  const step = tileWidth(z, y) / GRID, drop = Math.min(8000, step * 6 + (high - low) * 0.15 + 2); let radius = 0;
  const write = (i, lon, lat, h, u, v, normal) => {
    const p = sub(toEcef(lon, lat, h), center), o = i * SPOT;
    radius = Math.max(radius, Math.hypot(...p));
    view.setFloat32(o, p[0], true); view.setFloat32(o + 4, p[1], true); view.setFloat32(o + 8, p[2], true); view.setFloat32(o + 12, h, true);
    view.setUint16(o + 16, Math.round(u * 65535), true); view.setUint16(o + 18, Math.round(v * 65535), true);
    for (let c = 0; c < 3; c++) view.setInt8(o + 20 + c, Math.round(normal[c] * 127));
  };
  const lats = Float64Array.from({ length: SIDE }, (_, row) => tileLat(y + row / GRID, z)), lons = Float64Array.from({ length: SIDE }, (_, column) => tileLon(x + column / GRID, z));
  const normalAt = (row, column) => {
    const p = (row + 1) * wide + column + 1, { east: e, north: n, up } = frameAt(lons[column], lats[row]), cell = (2 * Math.PI * RADIUS * Math.cos(lats[row] * RAD)) / 2 ** z / GRID;
    const dx = (padded[p + 1] - padded[p - 1]) / (2 * cell), dy = (padded[p - wide] - padded[p + wide]) / (2 * cell), l = Math.hypot(1, dx, dy);
    return [0, 1, 2].map((c) => (up[c] - e[c] * dx - n[c] * dy) / l);
  };
  for (let row = 0; row < SIDE; row++) for (let column = 0; column < SIDE; column++) {
    const h = padded[(row + 1) * wide + column + 1];
    heights[row * SIDE + column] = h;
    write(row * SIDE + column, lons[column], lats[row], h, column / GRID, row / GRID, normalAt(row, column));
  }
  // An apron hangs from each side and hides the gaps to coarser neighbours. At the map's top and
  // bottom edges it reaches the poles instead, which map tiles do not.
  edges().forEach(([row, column], i) => {
    const h = heights[row * SIDE + column], polar = (y === 0 && row === 0 && i < SIDE) ? 90 : (y === 2 ** z - 1 && row === GRID && i >= SIDE && i < SIDE * 2) ? -90 : null;
    write(SIDE * SIDE + i, lons[column], polar ?? lats[row], polar === null ? h - drop : 0, column / GRID, row / GRID, normalAt(row, column));
  });
  return { corners, heights, low, high, center, radius, south, middle };
}
/** The tile's border corners in the order of its apron: top, bottom, left, right. */
const edges = () => [...Array.from({ length: SIDE }, (_, i) => [0, i]), ...Array.from({ length: SIDE }, (_, i) => [GRID, i]), ...Array.from({ length: SIDE }, (_, i) => [i, 0]), ...Array.from({ length: SIDE }, (_, i) => [i, GRID])];
/** The faces every ground tile shares. */
export function groundFaces() {
  const out = [];
  for (let row = 0; row < GRID; row++) for (let column = 0; column < GRID; column++) { const a = row * SIDE + column; out.push(a, a + SIDE, a + 1, a + 1, a + SIDE, a + SIDE + 1); }
  const border = edges().map(([row, column]) => row * SIDE + column);
  for (let side = 0; side < 4; side++) for (let i = 0; i < GRID; i++) { const k = side * SIDE + i, a = border[k], b = border[k + 1], c = SIDE * SIDE + k, d = c + 1; out.push(a, b, c, b, d, c); }
  return Uint16Array.from(out);
}
