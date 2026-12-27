// The camera: a place on the ground, how far the eye is from it, and which way it looks. Heading
// and tilt mean what they mean on the map: clockwise from north, and 0 for straight down.
import { along, cross, dot, frameAt, fromEcef, meetEarth, RADIUS, sub, toEcef, TOP_LATITUDE } from "./globe.js";

const RAD = Math.PI / 180, CIRCUMFERENCE = 2 * Math.PI * RADIUS;
/** MapLibre's field of view, so the same camera shows the same picture. */
export const FOV = 0.6435011087932844;
const TAN = Math.tan(FOV / 2);
export const NEAREST = 3, FARTHEST = 30_000_000;
const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
const wrapLon = (lon) => ((lon + 540) % 360 + 360) % 360 - 180;

/** Looking down the axes of a place's own east, north and up. */
export function axes(heading, tilt) {
  const [sh, ch, st, ct] = [Math.sin(heading * RAD), Math.cos(heading * RAD), Math.sin(tilt * RAD), Math.cos(tilt * RAD)];
  return { forward: [sh * st, ch * st, -ct], up: [sh * ct, ch * ct, st], right: [ch, -sh, 0] };
}

/**
 * How far the eye is from the middle of the view at a map's zoom, for a picture `height` pixels high.
 * Maps and links here count zoom for tiles of 256 pixels, one more than MapLibre's own.
 */
export const distanceForZoom = (zoom, height, lat) => (height / 2 / TAN) * ((CIRCUMFERENCE * Math.cos(lat * RAD)) / (256 * 2 ** zoom));
export const zoomForDistance = (distance, height, lat) => Math.log2(((height / 2 / TAN) * CIRCUMFERENCE * Math.cos(lat * RAD)) / (256 * distance));

export class Camera {
  lon = 0; lat = 20;
  /** The ground's height at the place looked at. */
  height = 0;
  distance = 20_000_000; heading = 0; tilt = 0;
  /** On foot: metres from the ground to the eye, which then stands at the place itself. */
  walking = 0;

  set(view) {
    for (const key of ["lon", "lat", "height", "distance", "heading", "tilt"]) if (Number.isFinite(view[key])) this[key] = view[key];
    this.lon = wrapLon(this.lon); this.lat = clamp(this.lat, -TOP_LATITUDE, TOP_LATITUDE);
    this.distance = clamp(this.distance, NEAREST, FARTHEST); this.heading = ((this.heading % 360) + 360) % 360;
    this.tilt = clamp(this.tilt, 0, this.walking ? 170 : this.steepest);
    return this;
  }
  get view() { const { lon, lat, height, distance, heading, tilt } = this; return { lon, lat, height, distance, heading, tilt }; }
  /** From far out, a level look would miss the Earth. */
  get steepest() { return clamp(88 - Math.log2(Math.max(1, this.distance / 60_000)) * 9, 12, 88); }

  /** Everything a frame needs: the eye and the view's axes, in metres from the Earth's centre. */
  pose() {
    const base = frameAt(this.lon, this.lat), local = axes(this.heading, this.tilt);
    const world = ([e, n, u]) => along([0, 0, 0], [base.east, e], [base.north, n], [base.up, u]);
    const forward = world(local.forward), up = world(local.up), right = world(local.right);
    const target = toEcef(this.lon, this.lat, this.height + this.walking);
    const eye = this.walking ? target : along(target, [forward, -this.distance]);
    return { eye, forward, up, right, target, zenith: base.up };
  }

  turn(dx, dy) { this.heading = (this.heading + dx + 360) % 360; this.tilt = clamp(this.tilt + dy, 0, this.walking ? 170 : this.steepest); }

  /** Closer (below 1) or farther, keeping the place `toward` [lon, lat] where it is on screen. */
  zoom(factor, toward = null) {
    if (this.walking) return;
    const before = this.distance;
    this.distance = clamp(before * factor, NEAREST, FARTHEST);
    this.tilt = Math.min(this.tilt, this.steepest);
    const share = 1 - this.distance / before;
    if (toward && this.distance < 8_000_000) { this.lon = wrapLon(this.lon + wrapLon(toward[0] - this.lon) * share); this.lat = clamp(this.lat + (toward[1] - this.lat) * share, -TOP_LATITUDE, TOP_LATITUDE); }
  }

  /** Moves over the ground: metres to the right and ahead. */
  slide(right, ahead) {
    const h = this.heading * RAD, east = Math.cos(h) * right + Math.sin(h) * ahead, north = -Math.sin(h) * right + Math.cos(h) * ahead;
    this.lat = clamp(this.lat + north / (111_132 + 0.0001), -TOP_LATITUDE, TOP_LATITUDE);
    this.lon = wrapLon(this.lon + east / (111_320 * Math.max(0.05, Math.cos(this.lat * RAD))));
  }

  /** The direction through a point of the picture, both ends -1 to 1. */
  ray(x, y, aspect, { forward, up, right } = this.pose()) {
    const v = along(forward, [right, x * TAN * aspect], [up, y * TAN]), l = Math.hypot(...v);
    return v.map((value) => value / l);
  }
  /** The [lon, lat] seen at a point of the picture, on ground as high as the place looked at; null in the sky. */
  groundAt(x, y, aspect, height = this.height) { const pose = this.pose(), hit = meetEarth(pose.eye, this.ray(x, y, aspect, pose), height); return hit && fromEcef(hit).slice(0, 2); }
}

/** Column-major projection of points counted from the eye, with depth 1 at `near` falling to 0 far away: one lens from a step to the whole Earth. */
export function lens({ forward: f, up: u, right: r }, aspect, near = 0.2) {
  const k = 1 / TAN;
  return Float32Array.from([(r[0] * k) / aspect, u[0] * k, 0, f[0], (r[1] * k) / aspect, u[1] * k, 0, f[1], (r[2] * k) / aspect, u[2] * k, 0, f[2], 0, 0, near, 0]);
}

/** Whether a ball shows: `center` in metres from the Earth's centre. Behind the horizon does not count. */
export function sightOf(pose, aspect) {
  const { eye, forward, up, right } = pose, tx = TAN * aspect, ty = TAN, nx = Math.hypot(1, tx), ny = Math.hypot(1, ty);
  // The ground's smallest radius, less a little for places below sea level.
  const ball = 6_355_000, eyeReach = Math.sqrt(Math.max(0, dot(eye, eye) - ball * ball));
  return (center, radius, top = 0) => {
    const v = sub(center, eye), z = dot(forward, v);
    if (z < -radius) return false;
    if ((Math.abs(dot(right, v)) - z * tx) / nx > radius || (Math.abs(dot(up, v)) - z * ty) / ny > radius) return false;
    const reach = ball + 5000 + Math.max(0, top);
    return Math.hypot(...v) - radius < eyeReach + Math.sqrt(reach * reach - ball * ball);
  };
}

/** Pixels one metre covers at a metre's distance. */
export const focal = (height) => height / 2 / TAN;

/** The way between two views: rises enough to see where it is going. `at(0…1)` gives the view there. */
export function flight(from, to) {
  const across = Math.hypot(...sub(toEcef(from.lon, from.lat), toEcef(to.lon, to.lat)));
  const [a, b] = [Math.log(from.distance), Math.log(to.distance)], top = Math.log(Math.max(1, across * 1.1));
  const rise = Math.max(0, top - Math.max(a, b)), turn = wrapLon(to.heading - from.heading), east = wrapLon(to.lon - from.lon);
  const seconds = clamp(1.2 + rise * 0.55 + Math.abs(b - a) * 0.22, 1.2, 6);
  const ease = (t) => t * t * t * (t * (t * 6 - 15) + 10), mix = (p, q, t) => p + (q - p) * t;
  return {
    seconds,
    at(t) {
      const s = ease(clamp(t, 0, 1));
      // Most of the ground is covered while high up.
      const over = rise > 0.3 ? ease(clamp((s - 0.15) / 0.7, 0, 1)) : s;
      return { lon: from.lon + east * over, lat: mix(from.lat, to.lat, over), height: mix(from.height || 0, to.height || 0, s), distance: Math.exp(mix(a, b, s) + rise * Math.sin(Math.PI * s)), heading: from.heading + turn * s, tilt: mix(from.tilt, to.tilt, s) };
    },
  };
}
export { cross };
