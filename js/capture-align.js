// Where a photographic capture stands, and how to line one up from matching spots: each spot is a place in the
// capture's own coordinates and the same place on the map. Pure math, no map and no three.js.
import { fromMercator, localFrame, mercator, mercatorScale } from "./geo-frame.js?v=0.108.0-captures";
import { normalizeScene3d } from "./scene3d.js?v=0.108.0-captures";

const RAD = Math.PI / 180;
/** Fewest pairs that fix a place, a turn and a size. */
export const LEAST_PAIRS = 3;

const times = ([ax, ay, az, aw], [bx, by, bz, bw]) => [aw * bx + ax * bw + ay * bz - az * by, aw * by - ax * bz + ay * bw + az * bx, aw * bz + ax * by - ay * bx + az * bw, aw * bw - ax * bx - ay * by - az * bz];
const about = (axis, degrees) => { const half = degrees * RAD / 2, q = [0, 0, 0, Math.cos(half)]; q[axis] = Math.sin(half); return q; };
const upTurn = (upAxis) => about(0, upAxis === "z" ? 0 : upAxis === "y" ? 90 : -90);

/** Where a capture's own axes point on the map: { heading, pitch, roll, upAxis } as a quaternion [x, y, z, w]. */
export function captureTurn({ heading = 0, pitch = 0, roll = 0, upAxis = "-y" }) {
  return [about(0, pitch), about(1, roll), upTurn(upAxis)].reduce(times, about(2, -heading));
}

/** A point turned by a quaternion. */
export function turned([x, y, z], [qx, qy, qz, qw]) {
  const tx = 2 * (qy * z - qz * y), ty = 2 * (qz * x - qx * z), tz = 2 * (qx * y - qy * x);
  return [x + qw * tx + qy * tz - qz * ty, y + qw * ty + qz * tx - qx * tz, z + qw * tz + qx * ty - qy * tx];
}

/** The heading, pitch and roll in degrees that make a quaternion with captureTurn. */
export function captureAngles(turn, upAxis) {
  const [x, y, z, w] = upTurn(upAxis), rest = times(turn, [-x, -y, -z, w]);
  const [[m00, m10, m20], [m01, m11, m21], [, , m22]] = [[1, 0, 0], [0, 1, 0], [0, 0, 1]].map((axis) => turned(axis, rest));
  const pitch = Math.asin(Math.max(-1, Math.min(1, m21)));
  // Tipped straight up or down, turning and rolling are the same motion: call it all turning.
  const upended = Math.hypot(m01, m11) < 1e-7;
  const turning = upended ? Math.atan2(m10, m00) : Math.atan2(-m01, m11), roll = upended ? 0 : Math.atan2(-m20, m22);
  return { heading: -turning / RAD, pitch: pitch / RAD, roll: roll / RAD };
}

/** A point of a capture on the map as [longitude, latitude, height]. `ground` is the map's height under the anchor. */
export function placePoint(options, point, ground = 0) {
  const [lon, lat, altitude = 0] = options.anchor, unit = mercatorScale(lat), [x, y] = mercator(lon, lat);
  const [east, north, up] = turned(point, captureTurn(options)).map((value) => value * options.scale);
  return [...fromMercator(x + east * unit, y - north * unit), altitude + options.zOffset + up + (options.heightReference === "ground" ? ground : 0)];
}

const middle = (points) => [0, 1, 2].map((axis) => points.reduce((sum, point) => sum + point[axis], 0) / points.length);
const less = (a, b) => a.map((value, i) => value - b[i]);
const square = (point) => point.reduce((sum, value) => sum + value * value, 0);
const rms = (values) => Math.sqrt(values.reduce((sum, value) => sum + value * value, 0) / values.length);

/** The eigenvalues of a small symmetric matrix, largest first, each with its vector (Jacobi's method). */
function eigen(matrix) {
  const n = matrix.length, a = matrix.map((row) => [...row]), v = a.map((_, i) => a.map((__, j) => Number(i === j)));
  for (let sweep = 0; sweep < 60; sweep++) {
    let off = 0;
    for (let p = 0; p < n; p++) for (let q = p + 1; q < n; q++) {
      off += a[p][q] ** 2;
      if (!a[p][q]) continue;
      const theta = (a[q][q] - a[p][p]) / (2 * a[p][q]), t = (theta < 0 ? -1 : 1) / (Math.abs(theta) + Math.hypot(theta, 1)), c = 1 / Math.hypot(t, 1), s = t * c;
      for (let k = 0; k < n; k++) [a[k][p], a[k][q]] = [c * a[k][p] - s * a[k][q], s * a[k][p] + c * a[k][q]];
      for (let k = 0; k < n; k++) [a[p][k], a[q][k]] = [c * a[p][k] - s * a[q][k], s * a[p][k] + c * a[q][k]];
      for (let k = 0; k < n; k++) [v[k][p], v[k][q]] = [c * v[k][p] - s * v[k][q], s * v[k][p] + c * v[k][q]];
    }
    if (off < 1e-30 * square(a.map((row, i) => row[i]))) break;
  }
  return a.map((row, i) => ({ value: row[i], vector: v.map((line) => line[i]) })).sort((one, two) => two.value - one.value);
}

/** Whether points lie so nearly on one line that a turn about it would hardly move them. */
function inLine(points) {
  const [first, second] = eigen([0, 1, 2].map((i) => [0, 1, 2].map((j) => points.reduce((sum, point) => sum + point[i] * point[j], 0))));
  return !(second.value > 0.05 ** 2 * first.value);
}

/** The turn, scale and shift that carry `from` closest to `to` (least squares, never a mirror image). `level` turns about the vertical only. */
function fit(from, to, level) {
  const a = middle(from), b = middle(to), p = from.map((point) => less(point, a)), q = to.map((point) => less(point, b));
  const spread = p.reduce((sum, point) => sum + square(point), 0), flat = p.reduce((sum, [x, y]) => sum + x * x + y * y, 0);
  if (!(spread > 0) || !q.some((point) => square(point) > 0)) throw new Error("The spots are all in one place. Pick spots that are far apart.");
  const s = [0, 1, 2].map((i) => [0, 1, 2].map((j) => p.reduce((sum, point, k) => sum + point[i] * q[k][j], 0)));
  let turn;
  if (level) {
    if (flat < 0.1 ** 2 * spread) throw new Error("The spots are stacked above each other. Pick some that are farther apart across the ground.");
    turn = about(2, Math.atan2(s[0][1] - s[1][0], s[0][0] + s[1][1]) / RAD);
  } else {
    if (inLine(p) || inLine(q)) throw new Error("The spots are nearly in a line, so the capture could tip either way. Pick one off to the side.");
    // Horn's method: the best turn is the main direction of this 4 by 4 matrix.
    const [w, x, y, z] = eigen([
      [s[0][0] + s[1][1] + s[2][2], s[1][2] - s[2][1], s[2][0] - s[0][2], s[0][1] - s[1][0]],
      [s[1][2] - s[2][1], s[0][0] - s[1][1] - s[2][2], s[0][1] + s[1][0], s[2][0] + s[0][2]],
      [s[2][0] - s[0][2], s[0][1] + s[1][0], s[1][1] - s[0][0] - s[2][2], s[1][2] + s[2][1]],
      [s[0][1] - s[1][0], s[2][0] + s[0][2], s[1][2] + s[2][1], s[2][2] - s[0][0] - s[1][1]],
    ])[0].vector;
    turn = [x, y, z, w];
  }
  const scale = p.reduce((sum, point, k) => { const at = turned(point, turn); return sum + at[0] * q[k][0] + at[1] * q[k][1] + at[2] * q[k][2]; }, 0) / spread;
  if (!(scale > 0)) throw new Error("These pairs do not describe the same spots. Remove the wrong ones and pick them again.");
  return { turn, scale, shift: less(b, turned(a, turn).map((value) => value * scale)) };
}

const digits = (value, count) => Number(value.toFixed(count));

/** The placement that best joins the pairs, rounded and bounded as it will be saved. */
function placement(pairs, current, keepTilt) {
  const frame = localFrame([0, 1].map((axis) => pairs.reduce((sum, pair) => sum + pair.map[axis], 0) / pairs.length));
  const tilt = captureTurn({ ...current, heading: 0 });
  const from = pairs.map(({ capture }) => (keepTilt ? turned(capture, tilt) : capture)), to = pairs.map(({ map }) => frame.toLocal(...map));
  const { turn, scale, shift: [east, north, up] } = fit(from, to, keepTilt);
  const [lon, lat] = fromMercator(frame.mercatorOrigin[0] + east * frame.mercatorScale, frame.mercatorOrigin[1] - north * frame.mercatorScale);
  const angles = keepTilt ? { heading: digits(-2 * Math.atan2(turn[2], turn[3]) / RAD, 5) } : Object.fromEntries(Object.entries(captureAngles(turn, current.upAxis)).map(([name, value]) => [name, digits(value, 5)]));
  if (angles.heading > 180) angles.heading -= 360; else if (angles.heading < -180) angles.heading += 360;
  return normalizeScene3d({
    ...current, ...angles,
    anchor: [digits(lon, 9), digits(lat, 9), digits(up, 3)], zOffset: 0,
    // The anchor's latitude sets the length of a drawn meter; the pairs were measured at their own.
    scale: Number((scale * frame.mercatorScale / mercatorScale(lat)).toPrecision(8)),
    // The map's terrain sharpens as it loads, so heights read from it are kept as they were read. A flat map has only its ground.
    heightReference: pairs[0].terrain ? "absolute" : "ground",
  }, "splat");
}

/** How far a placement puts one pair apart, in meters: { across, up, total }. `up` is above zero when the capture is too high; `ground` as for placePoint. */
export function missOf(options, { capture, map }, ground = 0) {
  const [east, north, up] = localFrame(map).toLocal(...placePoint(options, capture, ground));
  return { across: Math.hypot(east, north), up: up - map[2], total: Math.hypot(east, north, up - map[2]) };
}

/**
 * Lines a capture up. `pairs` are { capture: [x, y, z] in the file's units, map: [longitude, latitude, height], terrain }
 * and `current` its scene3d options. `keepTilt` keeps the pitch and roll it has.
 * Returns { options, misses, typical, check }: the misses are measured from `options` as they will be saved, `typical` is
 * their root mean square, and `check` (with four pairs or more) is how far each pair lands when it is left out of the fit.
 */
export function alignCapture(pairs, current, { keepTilt = true } = {}) {
  if (pairs.length < LEAST_PAIRS) throw new Error(`Pick at least ${LEAST_PAIRS} pairs.`);
  if (pairs.some(({ terrain }) => Boolean(terrain) !== Boolean(pairs[0].terrain))) throw new Error("The map's terrain was switched on or off between picks, so their heights do not agree. Remove the older pairs and pick them again.");
  const options = placement(pairs, current, keepTilt), misses = pairs.map((pair) => missOf(options, pair));
  let check = null;
  if (pairs.length > LEAST_PAIRS) try {
    check = rms(pairs.map((pair, i) => missOf(placement(pairs.filter((_, k) => k !== i), current, keepTilt), pair).total));
  } catch { /* The rest are nearly in a line without that one, so it cannot be checked. */ }
  return { options, misses, typical: rms(misses.map(({ total }) => total)), check };
}

/**
 * How well a capture stands on the spots saved with it (options.matching), measured now rather than remembered, so it is
 * also right after someone moved the capture. `ground` is the map's height under the anchor, or null while it is unknown;
 * `terrainOn` whether the map shows terrain now.
 * { spots, error, check, lined }, or null without spots: `error` is the typical distance left, null while it cannot be
 * measured, and `check` alignCapture's test, given while the capture is `lined` up (within a tenth of the best fit).
 */
export function placementQuality(options, ground = null, terrainOn = false) {
  const { spots = [], tilt = false } = options.matching || {};
  if (!spots.length) return null;
  const quality = { spots: spots.length, error: null, check: null, lined: false };
  // Spots from a flat map only keep their meaning on terrain when both ends rise with the ground: a point cloud may not.
  if (terrainOn && spots.some(({ terrain, on }) => !terrain && !(on === "ground" && options.heightReference === "ground"))) return { ...quality, flat: true };
  // Heights read on terrain count from sea level. Those from a flat map count from its ground, wherever that is now.
  if (options.heightReference === "ground" && !Number.isFinite(ground) && spots.some(({ terrain }) => terrain)) return quality;
  quality.error = rms(spots.map((spot) => missOf(options, spot, spot.terrain ? ground || 0 : 0).total));
  if (spots.length >= LEAST_PAIRS) try {
    const fit = alignCapture(spots, options, { keepTilt: !tilt });
    // A small nudge, or a spot taken away since, leaves it as good as lined up; the error given is the one it has.
    quality.lined = quality.error <= fit.typical * 1.1 + 0.02;
    if (quality.lined) quality.check = fit.check;
  } catch { /* These spots cannot place a capture. */ }
  return quality;
}

/** A distance as people read it: millimetres would claim more than a click can give. */
export const meters = (value) => `${value.toLocaleString(undefined, value < 10 ? { minimumFractionDigits: 2, maximumFractionDigits: 2 } : { maximumFractionDigits: value < 100 ? 1 : 0 })} m`;

/** placementQuality's answer in a line, for the legend and the layer list. */
export function describePlacement(quality) {
  if (!quality) return "Placement not checked against the map";
  const { spots, error, check, lined } = quality;
  if (spots < LEAST_PAIRS) return `Placement not checked: only ${spots} matching ${spots === 1 ? "spot" : "spots"}`;
  if (quality.flat) return `Has ${spots} matching spots picked without terrain, so the error can only be measured with terrain off`;
  if (error === null) return `Has ${spots} matching spots, but the error can only be measured with terrain on and the map zoomed in on it`;
  if (!lined) return `Not lined up on its ${spots} matching spots: typically ${meters(error)} off`;
  return `Lined up on ${spots} matching spots: typical error ${meters(error)}${check === null ? ", with too few to test it" : `, ${meters(check)} when tested`}`;
}
