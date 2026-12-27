import assert from "node:assert/strict";
import test from "node:test";
import { alignCapture, captureAngles, captureTurn, missOf, placePoint } from "../js/capture-align.js";
import { splitView, viewRay } from "../js/engines/three/view-camera.js";
import { localFrame } from "../js/geo-frame.js";

const START = { heightReference: "ground", zOffset: 4, anchor: [-123, 44, 0], heading: 10, pitch: 0, roll: 0, scale: 1, upAxis: "-y" };
/** Spots spread over a capture about 60 units across. */
const SPOTS = [[-30, -2, -10], [28, 1, -14], [22, -9, 25], [-18, -20, 18], [4, -5, 2]];
const pairsFor = (truth, spots = SPOTS, nudge = () => [0, 0, 0]) => spots.map((capture, i) => {
  const at = placePoint(truth, capture), [east, north, up] = nudge(i), metre = 1 / 111320;
  return { capture, map: [at[0] + east * metre / Math.cos(at[1] * Math.PI / 180), at[1] + north * metre, at[2] + up], terrain: true };
});
const close = (a, b, within, message) => assert.ok(Math.abs(a - b) <= within, `${message}: ${a} against ${b}`);

test("angles come back out of a turn, for every way up and tipped right over", () => {
  for (const upAxis of ["-y", "y", "z"]) for (const heading of [-170, 0, 35]) for (const pitch of [-90, -89.9, -30, 0, 60, 90]) for (const roll of [-120, 0, 45]) {
    const turn = captureTurn({ heading, pitch, roll, upAxis }), again = captureTurn({ ...captureAngles(turn, upAxis), upAxis });
    close(Math.abs(turn.reduce((sum, value, i) => sum + value * again[i], 0)), 1, 1e-9, `${upAxis} ${heading}/${pitch}/${roll}`);
  }
});

test("pairs without mistakes put the capture back where it was", () => {
  for (const upAxis of ["-y", "y", "z"]) for (const [pitch, roll] of [[0, 0], [12, -7], [88, 20]]) {
    const truth = { heightReference: "absolute", zOffset: 0, anchor: [-122.4, 37.8, 61.5], heading: 135, pitch, roll, scale: 2.75, upAxis };
    const { options, typical, check } = alignCapture(pairsFor(truth), { ...START, upAxis }, { keepTilt: false });
    assert.ok(typical < 0.002 && check < 0.003, `${upAxis} ${pitch}/${roll}: ${typical} ${check}`);
    for (const name of ["heading", "pitch", "roll", "scale"]) close(options[name], truth[name], 1e-3, name);
    close(options.anchor[2], 61.5, 0.002, "height");
    assert.deepEqual([options.heightReference, options.zOffset, options.upAxis], ["absolute", 0, upAxis]);
    // The tilt it already has can be kept, and then three pairs in a straight line are enough.
    const kept = alignCapture(pairsFor(truth, [[-30, -2, 0], [0, -2, 0], [40, -2, 0]]), { ...START, upAxis, pitch, roll });
    assert.ok(kept.typical < 0.002, `${kept.typical}`);
    assert.deepEqual([kept.options.pitch, kept.options.roll, kept.check], [pitch, roll, null]);
  }
});

test("on a flat map heights stay above its ground", () => {
  const pairs = pairsFor({ ...START, zOffset: 0, heading: 80 }).map((pair) => ({ ...pair, terrain: false }));
  assert.equal(alignCapture(pairs, START).options.heightReference, "ground");
  assert.throws(() => alignCapture([{ ...pairs[0], terrain: true }, ...pairs.slice(1)], START), /switched on or off/);
});

test("the error is the real distance left between the spots, and leaving each out is stricter", () => {
  const truth = { ...START, heightReference: "absolute", zOffset: 0, heading: 50, scale: 0.5 };
  const off = [[0.4, 0, 0], [0, -0.3, 0.2], [-0.2, 0.2, 0], [0, 0.1, -0.5], [0.1, 0, 0.1]];
  const pairs = pairsFor(truth, SPOTS, (i) => off[i]), result = alignCapture(pairs, START, { keepTilt: true });
  result.misses.forEach((miss, i) => {
    const at = localFrame(pairs[i].map).toLocal(...placePoint(result.options, pairs[i].capture));
    close(miss.total, Math.hypot(at[0], at[1], at[2] - pairs[i].map[2]), 1e-9, "measured from what is saved");
    close(miss.total, Math.hypot(miss.across, miss.up), 1e-12, "across and up make the whole");
  });
  const truthError = Math.sqrt(off.reduce((sum, [e, n, u]) => sum + e * e + n * n + u * u, 0) / off.length);
  assert.ok(result.typical <= truthError * 1.01 && result.typical > truthError * 0.3, `${result.typical} against ${truthError}`);
  assert.ok(result.check > result.typical, `${result.check} against ${result.typical}`);
  // No nearby placement does better: it is the least-squares one.
  const cost = (options) => pairs.reduce((sum, pair) => sum + missOf(options, pair).total ** 2, 0), best = cost(result.options);
  for (const change of [{ heading: result.options.heading + 0.2 }, { heading: result.options.heading - 0.2 }, { scale: result.options.scale * 1.004 }, { scale: result.options.scale * 0.996 }, { zOffset: 0.05 }, { zOffset: -0.05 }]) assert.ok(cost({ ...result.options, ...change }) > best, JSON.stringify(change));
});

test("one wrong pair stands out, and pairs that cannot place a capture are refused", () => {
  const truth = { ...START, heightReference: "absolute", zOffset: 0 };
  const { misses } = alignCapture(pairsFor(truth, SPOTS, (i) => (i === 3 ? [25, 0, 0] : [0, 0, 0])), START);
  assert.equal(misses.indexOf(misses.reduce((worst, miss) => (miss.total > worst.total ? miss : worst))), 3);
  assert.throws(() => alignCapture(pairsFor(truth).slice(0, 2), START), /at least 3/);
  assert.throws(() => alignCapture(pairsFor(truth, [[0, 0, 0], [10, 0, 0.1], [20, 0, 0]]), START, { keepTilt: false }), /nearly in a line/);
  assert.throws(() => alignCapture(pairsFor(truth, [[0, 0, 0], [0, -10, 0], [0.1, -20, 0]]), START), /stacked/);
  assert.throws(() => alignCapture(pairsFor(truth, [[1, 1, 1], [1, 1, 1], [1, 1, 1]]), START), /in one place/);
  // A mirror image is never used to hide a mistake: the misses stay large.
  const mirrored = pairsFor(truth).map((pair) => ({ ...pair, capture: [-pair.capture[0], pair.capture[1], pair.capture[2]] }));
  assert.ok(alignCapture(mirrored, START, { keepTilt: false }).typical > 5);
});

test("a ray through a spot on the screen meets what was drawn there, also in an off-centre view", () => {
  // Looks along (0.6, 0, -0.8) from (−30, 5, 40), with the picture pushed off centre.
  const eye = [-30, 5, 40], ahead = [0.6, 0, -0.8], right = [0, -1, 0], up = [0.8, 0, 0.6], [fx, fy, cx, cy, near, far] = [1.7, 2.6, 0.3, -0.15, 1, 900];
  const clip = (point) => { const d = point.map((value, i) => value - eye[i]), along = (axis) => axis.reduce((sum, value, i) => sum + value * d[i], 0), w = along(ahead); return [(fx * along(right) + cx * w), (fy * along(up) + cy * w), ((far + near) * w - 2 * far * near) / (far - near), w]; };
  const zero = clip([0, 0, 0]), matrix = [[1, 0, 0], [0, 1, 0], [0, 0, 1]].flatMap((axis) => clip(axis).map((value, i) => value - zero[i])).concat(zero);
  const view = splitView(matrix);
  for (const point of [[10, 0, 0], [25, 9, -12], [0, -6, 8]]) {
    const [x, y, , w] = clip(point), { origin, direction } = viewRay(view, x / w, y / w);
    const d = point.map((value, i) => value - origin[i]), along = d.reduce((sum, value, i) => sum + value * direction[i], 0);
    close(Math.hypot(...direction), 1, 1e-12, "a unit direction");
    assert.ok(along > 0);
    d.forEach((value, i) => close(value, direction[i] * along, 1e-6, "on the ray"));
  }
});
