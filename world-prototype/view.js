// The camera and the arithmetic that ties it to a map view. Metres: x east, y north, z up.
// Heading and tilt mean what they mean on the map: clockwise from north, and 0 for straight down.
const RAD = Math.PI / 180;
/** MapLibre's field of view, so the same camera shows the same picture. */
export const FOV = 0.6435011087932844;
const clamp = (value, low, high) => Math.min(high, Math.max(low, value));

export function axes(heading, tilt) {
  const [sh, ch, st, ct] = [Math.sin(heading * RAD), Math.cos(heading * RAD), Math.sin(tilt * RAD), Math.cos(tilt * RAD)];
  return { forward: [sh * st, ch * st, -ct], up: [sh * ct, ch * ct, st], right: [ch, -sh, 0] };
}

/** How far the eye is from the middle of the view at a map zoom; `unit` is Mercator units per metre. */
export const distanceForZoom = (zoom, height, unit) => height / 2 / Math.tan(FOV / 2) / (512 * 2 ** zoom * unit);
export const zoomForDistance = (distance, height, unit) => Math.log2(height / 2 / Math.tan(FOV / 2) / (512 * unit * distance));

export class View {
  target = [0, 0, 0];
  distance = 200;
  heading = 0;
  tilt = 60;
  /** On foot, the eye's own place; null while circling a place. */
  walker = null;

  get eye() {
    if (this.walker) return [...this.walker];
    const { forward } = axes(this.heading, this.tilt);
    return this.target.map((value, i) => value - forward[i] * this.distance);
  }

  turn(dx, dy) {
    this.heading = (this.heading + dx + 360) % 360;
    this.tilt = clamp(this.tilt + dy, 0, this.walker ? 175 : 89);
  }

  zoom(factor) { if (!this.walker) this.distance = clamp(this.distance * factor, 2, 3000); }

  /** Slides over the ground: metres to the right and ahead. `grid`, on foot, keeps the walker on known ground. */
  slide(right, ahead, half, grid = null) {
    const { right: r } = axes(this.heading, 0), a = [-r[1], r[0]], at = this.walker || this.target, from = [at[0], at[1]];
    at[0] = clamp(at[0] + r[0] * right + a[0] * ahead, -half, half);
    at[1] = clamp(at[1] + r[1] * right + a[1] * ahead, -half, half);
    if (this.walker && grid && !readGrid(grid, at[0], at[1])) [at[0], at[1]] = from;
  }

  /** Column-major view-projection with reversed depth: 1 at `near`, 0 far away. */
  matrix(aspect, near = 0.2) {
    const { forward: f, up: u, right: r } = axes(this.heading, this.tilt), e = this.eye, k = 1 / Math.tan(FOV / 2);
    const dot = (v) => -(v[0] * e[0] + v[1] * e[1] + v[2] * e[2]);
    return Float32Array.from([r[0] * k / aspect, u[0] * k, 0, f[0], r[1] * k / aspect, u[1] * k, 0, f[1], r[2] * k / aspect, u[2] * k, 0, f[2], dot(r) * k / aspect, dot(u) * k, near, dot(f)]);
  }

  /** The direction from the eye through a point of the picture, both ends -1 to 1. */
  ray(x, y, aspect) {
    const { forward: f, up: u, right: r } = axes(this.heading, this.tilt), t = Math.tan(FOV / 2);
    const v = f.map((value, i) => value + r[i] * x * t * aspect + u[i] * y * t), length = Math.hypot(...v);
    return v.map((value) => value / length);
  }
}

/** The ground's height grid: { z, source } at a place, or null. `source` 0 is measured, above 0 estimated. */
export function readGrid(grid, x, y) {
  const u = (x + grid.half) / grid.step, v = (y + grid.half) / grid.step, column = Math.floor(u), row = Math.floor(v);
  if (column < 0 || row < 0 || column + 1 >= grid.wide || row + 1 >= grid.wide) return null;
  const at = row * grid.wide + column, fx = u - column, fy = v - row, h = grid.heights;
  const z = (h[at] * (1 - fx) + h[at + 1] * fx) * (1 - fy) + (h[at + grid.wide] * (1 - fx) + h[at + grid.wide + 1] * fx) * fy;
  return Number.isNaN(z) ? null : { z, source: Math.max(grid.sources[at], grid.sources[at + 1], grid.sources[at + grid.wide], grid.sources[at + grid.wide + 1]) };
}

/** The nearest place with known ground: [x, y], or null. */
export function nearestGround(grid, x, y) {
  for (let ring = 0; ring < grid.wide * grid.step; ring += grid.step * 2) {
    const around = Math.max(1, Math.ceil((ring * Math.PI) / grid.step));
    for (let i = 0; i < around; i++) { const angle = (i / around) * 2 * Math.PI, px = x + Math.cos(angle) * ring, py = y + Math.sin(angle) * ring; if (readGrid(grid, px, py)) return [px, py]; }
  }
  return null;
}

/** Where a ray from `eye` first meets the ground: { x, y, z, source }, or null. */
export function groundUnder(grid, eye, direction, reach = 3000) {
  let before = null;
  for (let t = 0; t < reach; t += grid.step + t * 0.002) {
    const x = eye[0] + direction[0] * t, y = eye[1] + direction[1] * t, z = eye[2] + direction[2] * t, found = readGrid(grid, x, y);
    if (found && z <= found.z) {
      if (before === null) return null;
      let low = before, high = t;
      for (let i = 0; i < 12; i++) { const middle = (low + high) / 2, here = readGrid(grid, eye[0] + direction[0] * middle, eye[1] + direction[1] * middle); if (here && eye[2] + direction[2] * middle > here.z) low = middle; else high = middle; }
      const px = eye[0] + direction[0] * high, py = eye[1] + direction[1] * high, end = readGrid(grid, px, py) || found;
      return { x: px, y: py, ...end };
    }
    before = t;
  }
  return null;
}

/** The point cloud and camera of a map link: { url, crs, title, center, zoom, heading, tilt }. `shared` is readShareLocation's answer. */
export function siteFromLink(shared) {
  const map = shared?.kind === "map-spec" ? shared.spec : shared;
  const clouds = (map?.layers || []).filter((entry) => (entry.type || entry.serviceType) === "pointcloud");
  // One that streams by its name comes first; World can read no other kind.
  const layer = clouds.find(({ url }) => /(\.copc\.laz|\/ept\.json)$/i.test(String(url || "").split(/[?#]/)[0])) || clouds.find(({ url }) => url) || clouds[0];
  if (!layer) throw new Error("This map link has no point cloud layer. World builds its ground from one.");
  if (!layer.url) throw new Error("This map's point cloud is a local file, so a link cannot carry it. World needs one with a web address.");
  const camera = Array.isArray(map.camera?.center) ? map.camera : {};
  const number = (value) => (Number.isFinite(Number(value)) && value !== null && value !== undefined ? Number(value) : null);
  return { url: layer.url, crs: layer.scene3d?.crs, title: layer.title || map.title || "", center: camera.center ? camera.center.map(Number) : null, zoom: number(camera.zoom), heading: number(camera.heading) ?? 0, tilt: number(camera.tilt) ?? 0 };
}
