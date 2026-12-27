// The Earth as World draws it: the WGS 84 ellipsoid at true size, in metres from its centre
// (x to 0° east, y to 90° east, z to the north pole). Also map tiles on it, and the sun.
export const RADIUS = 6378137;
const FLAT = 1 / 298.257223563, E2 = FLAT * (2 - FLAT), POLAR = RADIUS * (1 - FLAT);
const RAD = Math.PI / 180;
/** Web Mercator's northern edge; tiles end there. */
export const TOP_LATITUDE = 85.0511287798066;

export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
/** a + b × s, … */
export const along = (a, ...pairs) => { const out = [...a]; for (const [b, s] of pairs) for (let i = 0; i < 3; i++) out[i] += b[i] * s; return out; };
export const unit = (a) => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

/** A place in metres from the Earth's centre. Heights are used as given: they are not corrected for the geoid. */
export function toEcef(lon, lat, height = 0) {
  const sl = Math.sin(lat * RAD), cl = Math.cos(lat * RAD), n = RADIUS / Math.sqrt(1 - E2 * sl * sl);
  return [(n + height) * cl * Math.cos(lon * RAD), (n + height) * cl * Math.sin(lon * RAD), (n * (1 - E2) + height) * sl];
}

/** [longitude, latitude, height] of a point. */
export function fromEcef([x, y, z]) {
  const p = Math.hypot(x, y);
  // Bowring's start, then two rounds: far better than a millimetre anywhere near the ground.
  let lat = Math.atan2(z * RADIUS, p * POLAR);
  const ep2 = E2 / (1 - E2);
  lat = Math.atan2(z + ep2 * POLAR * Math.sin(lat) ** 3, p - E2 * RADIUS * Math.cos(lat) ** 3);
  for (let i = 0; i < 2; i++) { const beta = Math.atan2((1 - FLAT) * Math.sin(lat), Math.cos(lat)); lat = Math.atan2(z + ep2 * POLAR * Math.sin(beta) ** 3, p - E2 * RADIUS * Math.cos(beta) ** 3); }
  const sl = Math.sin(lat), cl = Math.cos(lat), n = RADIUS / Math.sqrt(1 - E2 * sl * sl);
  const height = Math.abs(cl) > 0.01 ? p / cl - n : z / sl - n * (1 - E2);
  return [Math.atan2(y, x) / RAD, lat / RAD, height];
}

/** The ball around something once heights are drawn `raise` times their size: { center, radius }. */
export function raisedBall({ center, radius }, raise = 1) {
  if (raise === 1) return { center, radius };
  const [lon, lat, height] = fromEcef(center);
  return { center: toEcef(lon, lat, height * raise), radius: radius * raise };
}

/** East, north and up at a place. */
export function frameAt(lon, lat) {
  const sl = Math.sin(lat * RAD), cl = Math.cos(lat * RAD), so = Math.sin(lon * RAD), co = Math.cos(lon * RAD);
  return { east: [-so, co, 0], north: [-sl * co, -sl * so, cl], up: [cl * co, cl * so, sl] };
}

/** Where a ray meets the ellipsoid raised by `height`, or null. */
export function meetEarth(eye, ray, height = 0) {
  const a = RADIUS + height, b = POLAR + height;
  const e = [eye[0] / a, eye[1] / a, eye[2] / b], r = [ray[0] / a, ray[1] / a, ray[2] / b];
  const qa = dot(r, r), qb = dot(e, r), qc = dot(e, e) - 1, root = qb * qb - qa * qc;
  if (root < 0) return null;
  const near = (-qb - Math.sqrt(root)) / qa, far = (-qb + Math.sqrt(root)) / qa, t = near > 0 ? near : far;
  return t > 0 ? along(eye, [ray, t]) : null;
}

/** Straight, level and vertical distance between two places [lon, lat, height], in metres. */
export function distances(a, b) {
  const middle = (a[2] + b[2]) / 2;
  const chord = Math.hypot(...sub(toEcef(a[0], a[1], middle), toEcef(b[0], b[1], middle)));
  // The chord cuts below the ground over long distances.
  const level = 2 * RADIUS * Math.asin(Math.min(1, chord / (2 * RADIUS)));
  return { straight: Math.hypot(...sub(toEcef(...a), toEcef(...b))), level, rise: b[2] - a[2] };
}

/* ---------------- Tiles ---------------- */

export const tileKey = (z, x, y) => `${z}/${x}/${y}`;
export const tileLon = (x, z) => (x / 2 ** z) * 360 - 180;
export const tileLat = (y, z) => Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / 2 ** z))) / RAD;
/** The place in a zoom level's tiles, with the part of a tile after the point. */
export function tilePlace(lon, lat, z) {
  const n = 2 ** z, s = Math.sin(Math.max(-TOP_LATITUDE, Math.min(TOP_LATITUDE, lat)) * RAD);
  return [((lon + 180) / 360) * n, (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * n];
}
/** [west, south, east, north] */
export const tileBox = (z, x, y) => [tileLon(x, z), tileLat(y + 1, z), tileLon(x + 1, z), tileLat(y, z)];
/** Metres across a tile, east to west, at its middle. */
export const tileWidth = (z, y) => (2 * Math.PI * RADIUS * Math.cos(tileLat(y + 0.5, z) * RAD)) / 2 ** z;

/* ---------------- The sun ---------------- */

/** The direction to the sun at a moment, good to about a hundredth of a degree. */
export function sunAt(date) {
  const days = date.getTime() / 86400000 - 10957.5, wrap = (value) => ((value % 360) + 360) % 360;
  const g = wrap(357.529 + 0.98560028 * days) * RAD, l = wrap(280.459 + 0.98564736 * days);
  const ecliptic = (l + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * RAD, tilt = (23.439 - 0.00000036 * days) * RAD;
  const right = Math.atan2(Math.cos(tilt) * Math.sin(ecliptic), Math.cos(ecliptic)), declination = Math.asin(Math.sin(tilt) * Math.sin(ecliptic));
  const turned = wrap(280.46061837 + 360.98564736629 * days) * RAD, lon = right - turned;
  return [Math.cos(declination) * Math.cos(lon), Math.cos(declination) * Math.sin(lon), Math.sin(declination)];
}
/** The moment when clocks set by the sun at `lon` (noon is when it is highest, to within some 16 minutes) read `hour` on a day "YYYY-MM-DD". */
export const solarMoment = (day, hour, lon) => new Date(Date.parse(`${day}T00:00:00Z`) + (hour - lon / 15) * 3600000);
/** How high the sun stands and which way it lies, in degrees, at a place. */
export function sunSeen(sun, lon, lat) {
  const { east, north, up } = frameAt(lon, lat);
  return { height: Math.asin(dot(sun, up)) / RAD, bearing: (Math.atan2(dot(sun, east), dot(sun, north)) / RAD + 360) % 360 };
}
