// The ground of a small site as a signed distance field, built from surveyed ground points and
// from nothing else: no noise and no invented detail. Metres throughout: x east, y north, z up.
//
// Each level is a sparse grid of nodes. A node holds the distance to the surface along the ground's
// slope, blended from the points around it. The finest level goes no finer than the survey's own
// spacing. Coarser levels answer only where finer ones have no points (under buildings, trees and
// water); what they say is an estimate and is marked as one.
const BRICK = 8, NODES = BRICK ** 3, BIAS = 1 << 15, SPAN = 1 << 16;
const brickKey = (x, y, z) => ((x + BIAS) * SPAN + (y + BIAS)) * SPAN + (z + BIAS);

/** Puts one point in ten aside for checking, by its coordinates, so the choice never changes. */
export function isHeldOut(x, y, z) {
  let hash = Math.imul(Math.round(x * 1000), 0x9e3779b1) ^ Math.imul(Math.round(y * 1000), 0x85ebca77) ^ Math.imul(Math.round(z * 1000), 0xc2b2ae3d);
  hash = Math.imul(hash ^ (hash >>> 15), 0x2c1b3c6d);
  return ((hash ^ (hash >>> 13)) >>> 0) % 10 === 0;
}

/** Points sorted into square bins, for finding neighbours. */
function binned(points, size, half) {
  const wide = Math.ceil((half * 2) / size) + 2, count = points.length / 3;
  const at = (value) => Math.min(wide - 1, Math.max(0, Math.floor((value + half) / size) + 1));
  const start = new Uint32Array(wide * wide + 1), order = new Uint32Array(count), bin = new Uint32Array(count);
  for (let i = 0; i < count; i++) start[(bin[i] = at(points[i * 3 + 1]) * wide + at(points[i * 3])) + 1]++;
  for (let i = 0; i < wide * wide; i++) start[i + 1] += start[i];
  const next = start.slice();
  for (let i = 0; i < count; i++) order[next[bin[i]]++] = i;
  return {
    near(x, y, radius, use) {
      const x0 = at(x - radius), x1 = at(x + radius), y0 = at(y - radius), y1 = at(y + radius);
      for (let row = y0; row <= y1; row++) for (let slot = start[row * wide + x0], end = start[row * wide + x1 + 1]; slot < end; slot++) use(order[slot]);
    },
  };
}

/** One averaged point for each occupied cube of the grid, so dense patches do not outvote sparse ones. */
function averaged(points, colors, size) {
  const cells = new Map();
  for (let i = 0; i < points.length / 3; i++) {
    const [x, y, z] = [points[i * 3], points[i * 3 + 1], points[i * 3 + 2]];
    const key = brickKey(Math.floor(x / size), Math.floor(y / size), Math.floor(z / size));
    let sum = cells.get(key);
    if (!sum) cells.set(key, sum = [0, 0, 0, 0, 0, 0, 0]);
    sum[0] += x; sum[1] += y; sum[2] += z; sum[6]++;
    for (let c = 0; c < 3; c++) sum[3 + c] += colors[i * 3 + c];
  }
  const outPoints = new Float64Array(cells.size * 3), outColors = new Float32Array(cells.size * 3);
  let i = 0;
  for (const sum of cells.values()) { for (let c = 0; c < 3; c++) { outPoints[i * 3 + c] = sum[c] / sum[6]; outColors[i * 3 + c] = sum[3 + c] / sum[6]; } i++; }
  return { points: outPoints, colors: outColors };
}

/** The upward normal of the ground at each point, from a plane through its neighbours; [0,0,0] where there are too few. */
function normalsOf(points, bins, radius) {
  const normals = new Float32Array(points.length);
  for (let i = 0; i < points.length / 3; i++) {
    const px = points[i * 3], py = points[i * 3 + 1], pz = points[i * 3 + 2];
    let n = 0, sw = 0, sx = 0, sy = 0, sz = 0, sxx = 0, sxy = 0, syy = 0, sxz = 0, syz = 0;
    bins.near(px, py, radius, (j) => {
      const x = points[j * 3] - px, y = points[j * 3 + 1] - py, z = points[j * 3 + 2] - pz, far = (x * x + y * y) / (radius * radius);
      if (far >= 1) return;
      const w = (1 - far) ** 2;
      n++; sw += w; sx += w * x; sy += w * y; sz += w * z; sxx += w * x * x; sxy += w * x * y; syy += w * y * y; sxz += w * x * z; syz += w * y * z;
    });
    if (n < 4) continue;
    const xx = sxx - sx * sx / sw, xy = sxy - sx * sy / sw, yy = syy - sy * sy / sw, xz = sxz - sx * sz / sw, yz = syz - sy * sz / sw;
    const det = xx * yy - xy * xy;
    // Points in a line say nothing about the slope across it.
    if (!(det > 1e-3 * (xx + yy) ** 2)) continue;
    const a = (xz * yy - yz * xy) / det, b = (yz * xx - xz * xy) / det, length = Math.hypot(a, b, 1);
    normals.set([-a / length, -b / length, 1 / length], i * 3);
  }
  return normals;
}

function buildLevel(source, sourceColors, cell, half) {
  const { points, colors } = averaged(source, sourceColors, cell);
  const bins = binned(points, cell * 2, half);
  const normals = normalsOf(points, bins, cell * 3);
  const bricks = new Map(), radius = cell * 2;
  let last = null, lastKey = NaN;
  const brickAt = (bx, by, bz) => {
    const key = brickKey(bx, by, bz);
    if (key === lastKey) return last;
    last = bricks.get(key);
    if (!last) bricks.set(key, last = { at: [bx, by, bz], weight: new Float32Array(NODES), distance: new Float32Array(NODES), count: new Uint8Array(NODES), tint: new Float32Array(NODES), color: new Float32Array(NODES * 3) });
    lastKey = key;
    return last;
  };
  for (let i = 0; i < points.length / 3; i++) {
    const nx = normals[i * 3], ny = normals[i * 3 + 1], nz = normals[i * 3 + 2];
    if (!nz) continue;
    const px = points[i * 3], py = points[i * 3 + 1], pz = points[i * 3 + 2];
    for (let gz = Math.ceil((pz - radius) / cell); gz <= (pz + radius) / cell; gz++) for (let gy = Math.ceil((py - radius) / cell); gy <= (py + radius) / cell; gy++) for (let gx = Math.ceil((px - radius) / cell); gx <= (px + radius) / cell; gx++) {
      const x = gx * cell - px, y = gy * cell - py, z = gz * cell - pz, along = nx * x + ny * y + nz * z;
      // Weighted by the distance across the ground, not up and down, so the blend is the same above and below it.
      const far = (x * x + y * y + z * z - along * along) / (radius * radius);
      if (far >= 1) continue;
      const w = (1 - far) ** 2;
      const brick = brickAt(gx >> 3, gy >> 3, gz >> 3), node = (gx & 7) | (gy & 7) << 3 | (gz & 7) << 6;
      brick.weight[node] += w; brick.distance[node] += w * along; if (brick.count[node] < 255) brick.count[node]++;
      const sharp = w ** 4;
      brick.tint[node] += sharp;
      for (let c = 0; c < 3; c++) brick.color[node * 3 + c] += sharp * colors[i * 3 + c];
    }
  }
  for (const { weight, distance, count, tint, color } of bricks.values()) for (let node = 0; node < NODES; node++) {
    // At least three points around a node, or it does not count as measured.
    if (count[node] < 3) { distance[node] = NaN; continue; }
    distance[node] /= weight[node];
    for (let c = 0; c < 3; c++) color[node * 3 + c] /= tint[node] || 1;
  }
  // A first guess of the height for each column.
  const wide = Math.ceil((half * 2) / cell) + 2, sums = new Float64Array(wide * wide), hits = new Uint16Array(wide * wide);
  for (let i = 0; i < points.length / 3; i++) {
    const slot = Math.floor((points[i * 3 + 1] + half) / cell + 1) * wide + Math.floor((points[i * 3] + half) / cell + 1);
    if (slot >= 0 && slot < sums.length) { sums[slot] += points[i * 3 + 2]; hits[slot]++; }
  }
  return { cell, bricks, points: points.length / 3, wide, sums, hits };
}

/** The distance to the surface at a place, with its gradient: [d, gx, gy, gz], or null without data around it. */
export function sampleLevel(level, x, y, z, color = null) {
  const { cell, bricks } = level;
  const ux = x / cell, uy = y / cell, uz = z / cell, ix = Math.floor(ux), iy = Math.floor(uy), iz = Math.floor(uz);
  const fx = ux - ix, fy = uy - iy, fz = uz - iz;
  const out = [0, 0, 0, 0];
  if (color) color.fill(0);
  for (let corner = 0; corner < 8; corner++) {
    const cx = corner & 1, cy = corner >> 1 & 1, cz = corner >> 2, gx = ix + cx, gy = iy + cy, gz = iz + cz;
    const brick = bricks.get(brickKey(gx >> 3, gy >> 3, gz >> 3));
    if (!brick) return null;
    const node = (gx & 7) | (gy & 7) << 3 | (gz & 7) << 6, d = brick.distance[node];
    if (Number.isNaN(d)) return null;
    const wx = cx ? fx : 1 - fx, wy = cy ? fy : 1 - fy, wz = cz ? fz : 1 - fz;
    out[0] += d * wx * wy * wz;
    out[1] += d * (cx ? 1 : -1) * wy * wz; out[2] += d * (cy ? 1 : -1) * wx * wz; out[3] += d * (cz ? 1 : -1) * wx * wy;
    if (color) for (let c = 0; c < 3; c++) color[c] += brick.color[node * 3 + c] * wx * wy * wz;
  }
  out[1] /= cell; out[2] /= cell; out[3] /= cell;
  return out;
}

function levelHeight(level, half, x, y) {
  const { cell, wide, sums, hits } = level;
  const cx = Math.floor((x + half) / cell + 1), cy = Math.floor((y + half) / cell + 1);
  let sum = 0, count = 0;
  for (let ring = 0; ring <= 2 && !count; ring++) for (let row = cy - ring; row <= cy + ring; row++) for (let column = cx - ring; column <= cx + ring; column++) {
    if (row < 0 || column < 0 || row >= wide || column >= wide) continue;
    sum += sums[row * wide + column]; count += hits[row * wide + column];
  }
  if (!count) return null;
  let z = sum / count;
  for (let step = 0; step < 8; step++) {
    const found = sampleLevel(level, x, y, z);
    if (!found || !(found[3] > 0.05)) return null;
    const move = found[0] / found[3];
    z -= move;
    if (Math.abs(move) < 1e-4) return { z, slope: Math.hypot(found[1], found[2]) / found[3] };
  }
  return null;
}

/** The ground's height at a place: { z, slope, level }, or null. Level 0 is measured; the others are estimates. */
export function groundAt(field, x, y) {
  for (let level = 0; level < field.levels.length; level++) {
    const found = levelHeight(field.levels[level], field.half, x, y);
    if (found) return { ...found, level };
  }
  return null;
}

/** Spacing between ground points, from how many there are where there are any. */
export function groundSpacing(points, half) {
  const wide = Math.ceil((half * 2) / 5), hits = new Uint32Array(wide * wide);
  for (let i = 0; i < points.length / 3; i++) hits[Math.min(wide - 1, Math.max(0, Math.floor((points[i * 3 + 1] + half) / 5))) * wide + Math.min(wide - 1, Math.max(0, Math.floor((points[i * 3] + half) / 5)))]++;
  const used = Array.from(hits).filter((count) => count > 4).sort((a, b) => a - b);
  return used.length ? Math.sqrt(25 / used[used.length >> 1]) : 1;
}

/**
 * Builds the field of a square site `half * 2` metres wide around [0, 0].
 * `points` is [x, y, z, …] in metres and `colors` [r, g, b, …] in 0–1, ground only.
 */
export function buildField({ points, colors, half, cell = null, levels = 5 }) {
  const spacing = groundSpacing(points, half);
  const finest = cell || Math.min(4, Math.max(0.25, Math.ceil(spacing * 4) / 4));
  return { half, spacing, cell: finest, levels: Array.from({ length: levels }, (_, i) => buildLevel(points, colors, finest * 2 ** i, half)) };
}

/**
 * Splats lying on the field's surface: one for each cell the surface passes through, moved onto it.
 * { count, positions, normals, colors, radii, levels }. Coarser cells are used only where no finer one has data.
 */
export function surfaceSplats(field) {
  const positions = [], normals = [], colors = [], radii = [], levels = [];
  const { half } = field, fine = field.cell, wide = Math.ceil((half * 2) / fine);
  const covered = new Uint8Array(wide * wide), color = [0, 0, 0];
  const column = (value) => Math.floor((value + half) / fine);
  field.levels.forEach((level, number) => {
    const { cell } = level, reach = 2 ** number, taken = [];
    for (const { at } of level.bricks.values()) for (let node = 0; node < NODES; node++) {
      const cx = (at[0] * BRICK + (node & 7) + 0.5) * cell, cy = (at[1] * BRICK + (node >> 3 & 7) + 0.5) * cell;
      if (Math.abs(cx) >= half || Math.abs(cy) >= half) continue;
      let x = cx, y = cy, z = (at[2] * BRICK + (node >> 6) + 0.5) * cell;
      const top = z + cell / 2, bottom = z - cell / 2;
      let found = sampleLevel(level, x, y, z);
      if (!found || Math.abs(found[0]) > cell) continue;
      // Straight up or down onto the surface, so columns stay evenly spaced.
      for (let step = 0; step < 3 && found; step++) { if (!(found[3] > 0.05)) { found = null; break; } z -= found[0] / found[3]; found = sampleLevel(level, x, y, z, color); }
      if (!found || z < bottom || z >= top) continue;
      const columnX = column(cx), columnY = column(cy);
      if (number) {
        let open = false;
        const from = Math.floor(reach / 2);
        for (let row = columnY - from; row < columnY - from + reach && !open; row++) for (let col = columnX - from; col < columnX - from + reach; col++) if (row >= 0 && col >= 0 && row < wide && col < wide && !covered[row * wide + col]) { open = true; break; }
        if (!open) continue;
      }
      const length = Math.hypot(found[1], found[2], found[3]);
      positions.push(x, y, z); normals.push(found[1] / length, found[2] / length, found[3] / length);
      colors.push(...color); radii.push(cell * 1.1); levels.push(number);
      taken.push([columnX, columnY, reach]);
    }
    for (const [columnX, columnY, size] of taken) { const from = Math.floor(size / 2); for (let row = columnY - from; row < columnY - from + size; row++) for (let col = columnX - from; col < columnX - from + size; col++) if (row >= 0 && col >= 0 && row < wide && col < wide) covered[row * wide + col] = 1; }
  });
  return { count: radii.length, positions: Float32Array.from(positions), normals: Float32Array.from(normals), colors: Float32Array.from(colors), radii: Float32Array.from(radii), levels: Uint8Array.from(levels) };
}

function planeThrough(points) {
  let n = points.length / 3, sx = 0, sy = 0, sz = 0;
  for (let i = 0; i < n; i++) { sx += points[i * 3]; sy += points[i * 3 + 1]; sz += points[i * 3 + 2]; }
  sx /= n; sy /= n; sz /= n;
  let xx = 0, xy = 0, yy = 0, xz = 0, yz = 0;
  for (let i = 0; i < n; i++) { const x = points[i * 3] - sx, y = points[i * 3 + 1] - sy, z = points[i * 3 + 2] - sz; xx += x * x; xy += x * y; yy += y * y; xz += x * z; yz += y * z; }
  const det = xx * yy - xy * xy || 1, a = (xz * yy - yz * xy) / det, b = (yz * xx - xz * xy) / det;
  return (x, y) => sz + a * (x - sx) + b * (y - sy);
}

const summary = (errors) => {
  if (!errors.length) return null;
  const sizes = Float64Array.from(errors, Math.abs).sort(), at = (ratio) => sizes[Math.floor(ratio * (sizes.length - 1))];
  return { count: errors.length, median: at(0.5), p95: at(0.95), bias: errors.reduce((sum, value) => sum + value, 0) / errors.length };
};

/** The height drawn at a place: the splats there blended as the picture blends them. */
function drawnHeights(splats, half) {
  const bins = binned(splats.positions, 2, half);
  return (x, y, z) => {
    let weight = 0, sum = 0;
    bins.near(x, y, 4, (i) => {
      const r = splats.radii[i], dx = x - splats.positions[i * 3], dy = y - splats.positions[i * 3 + 1];
      const [nx, ny, nz] = splats.normals.subarray(i * 3, i * 3 + 3);
      const height = splats.positions[i * 3 + 2] - (nx * dx + ny * dy) / nz, dz = height - splats.positions[i * 3 + 2];
      const far = (dx * dx + dy * dy + dz * dz) / (r * r);
      if (far >= 1 || Math.abs(height - z) > 3 || splats.levels[i]) return;
      const w = Math.exp(-4 * far);
      weight += w; sum += w * height;
    });
    return weight ? sum / weight : null;
  };
}

/** Compares the ground with points it was not built from. Heights in metres; bias is surface minus survey. */
export function checkField(field, splats, held, built) {
  const plane = planeThrough(built), drawn = drawnHeights(splats, field.half);
  const measured = [], sloped = [], estimated = [], flat = [], flatSloped = [], shown = [];
  let missed = 0;
  for (let i = 0; i < held.length / 3; i++) {
    const [x, y, z] = [held[i * 3], held[i * 3 + 1], held[i * 3 + 2]];
    if (Math.abs(x) >= field.half || Math.abs(y) >= field.half) continue;
    const found = groundAt(field, x, y);
    if (!found) { missed++; continue; }
    if (found.level) { estimated.push(found.z - z); continue; }
    measured.push(found.z - z); flat.push(plane(x, y) - z);
    // Steeper than 1 in 5.
    if (found.slope > 0.2) { sloped.push(found.z - z); flatSloped.push(plane(x, y) - z); }
    const height = drawn(x, y, z);
    if (height !== null) shown.push(height - z);
  }
  return { measured: summary(measured), sloped: summary(sloped), drawn: summary(shown), estimated: summary(estimated), plane: summary(flat), planeSloped: summary(flatSloped), missed };
}

/** The ground's height grid: { z, source } at a place, or null. `source` 0 is measured, above 0 estimated. */
export function readGrid(grid, x, y) {
  const u = (x + grid.half) / grid.step, v = (y + grid.half) / grid.step, column = Math.floor(u), row = Math.floor(v);
  if (column < 0 || row < 0 || column + 1 >= grid.wide || row + 1 >= grid.wide) return null;
  const at = row * grid.wide + column, fx = u - column, fy = v - row, h = grid.heights;
  const z = (h[at] * (1 - fx) + h[at + 1] * fx) * (1 - fy) + (h[at + grid.wide] * (1 - fx) + h[at + grid.wide + 1] * fx) * fy;
  return Number.isNaN(z) ? null : { z, source: Math.max(grid.sources[at], grid.sources[at + 1], grid.sources[at + grid.wide], grid.sources[at + grid.wide + 1]) };
}
