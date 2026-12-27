// The World prototype's ground: a distance field built from points, checked on surfaces with a known height.
import test from "node:test";
import assert from "node:assert/strict";
import { buildField, checkField, groundAt, isHeldOut, sampleLevel, surfaceSplats } from "../world-prototype/field.js";

/** Points on a surface z(x, y), scattered evenly but not on a grid; `keep` leaves places without points. */
function survey(height, { half = 40, perMeter = 6, keep = () => true, noise = 0 } = {}) {
  let seed = 7;
  const random = () => ((seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff) / 0x7fffffff);
  const points = [], held = [];
  for (let i = 0; i < (half * 2) ** 2 * perMeter; i++) {
    const x = (random() * 2 - 1) * half, y = (random() * 2 - 1) * half;
    if (!keep(x, y)) continue;
    const z = height(x, y) + (random() - 0.5) * noise;
    (isHeldOut(x, y, z) ? held : points).push(x, y, z);
  }
  return { points: Float64Array.from(points), held: Float64Array.from(held), colors: new Float32Array(points.length).fill(0.5), half };
}
const hills = (x, y) => 120 + 3 * Math.sin(x / 9) + 2 * Math.cos(y / 7) + 0.1 * x;

test("the field is a true distance on a slope, positive above the ground and negative below", () => {
  const field = buildField(survey((x) => 100 + 0.5 * x));
  const [d, , , gz] = sampleLevel(field.levels[0], 3.2, -4.1, 101.6 + 0.3);
  assert.ok(Math.abs(d - 0.3 / Math.hypot(0.5, 1)) < 0.01, `${d}`);
  assert.ok(gz > 0);
  assert.ok(sampleLevel(field.levels[0], 3.2, -4.1, 101.6 - 0.3)[0] < 0);
});

test("held-out points lie on the surface and on the drawn splats, where a flat plane misses them", () => {
  const data = survey(hills), field = buildField(data), splats = surfaceSplats(field);
  const share = data.held.length / (data.held.length + data.points.length);
  assert.ok(share > 0.08 && share < 0.12);
  const check = checkField(field, splats, data.held, data.points);
  assert.ok(check.measured.p95 < 0.05, JSON.stringify(check));
  assert.ok(check.drawn.p95 < 0.08, JSON.stringify(check));
  assert.ok(check.plane.p95 > 2);
  assert.ok(check.sloped.count > 100 && check.sloped.p95 < 0.06);
  assert.ok(check.missed < check.measured.count * 0.01);
});

test("ground without points nearby is marked as estimated, and a wide gap stays empty", () => {
  const small = (x, y) => Math.hypot(x, y) > 6, field = buildField(survey(hills, { keep: small }));
  assert.equal(groundAt(field, 20, 20).level, 0);
  assert.ok(groundAt(field, 0, 0).level > 0);
  const wide = buildField({ ...survey(hills, { keep: (x) => Math.abs(x) > 30 }), levels: 3 });
  assert.equal(groundAt(wide, 0, 0), null);
});

test("the finest cells are no finer than the survey, and splats cover each column once", () => {
  const dense = buildField(survey(hills, { half: 20, perMeter: 8 })), sparse = buildField(survey(hills, { half: 20, perMeter: 0.5 }));
  assert.ok(dense.cell >= dense.spacing && sparse.cell >= sparse.spacing && sparse.cell > dense.cell);
  const splats = surfaceSplats(dense);
  const columns = (40 / dense.cell) ** 2;
  assert.ok(splats.count > columns * 0.97 && splats.count < columns * 1.03, `${splats.count} of ${columns}`);
});
