// A real camera from the map's one combined matrix. Most 3D layers need only the product; Gaussian
// splats are sized and sorted from the camera itself, so they need its two halves.

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

/**
 * Splits a perspective matrix from local metres to clip space (16 numbers, column-major) into
 * { projection, world, eye, near, far }: `projection` · inverse(`world`) is the input, up to one overall
 * factor that clip space ignores. `world` only turns and moves. Null when the matrix is not a perspective view.
 */
export function splitView(matrix) {
  const row = (r) => [matrix[r], matrix[4 + r], matrix[8 + r]], shift = (r) => matrix[12 + r];
  // The last row measures distance ahead of the eye; its length is the overall factor.
  const size = Math.hypot(...row(3));
  if (!(size > 0) || !Number.isFinite(size)) return null;
  const part = (r) => row(r).map((value) => value / size), ahead = part(3), x = part(0), y = part(1), z = part(2);
  // Off-centre views (panels padding the map) put some of "ahead" into x and y.
  const centerY = dot(y, ahead), tall = y.map((value, i) => value - centerY * ahead[i]), focalY = Math.hypot(...tall);
  if (!(focalY > 0)) return null;
  const up = tall.map((value) => value / focalY), right = cross(ahead, up);
  const focalX = dot(x, right), skew = dot(x, up), centerX = dot(x, ahead);
  // A mirrored view has no turning that makes it.
  if (!(focalX > 0)) return null;
  const depth = dot(z, ahead);
  const w = shift(3) / size, v = (shift(1) / size - centerY * w) / focalY, u = (shift(0) / size - skew * v - centerX * w) / focalX;
  const eye = [0, 1, 2].map((i) => -(right[i] * u + up[i] * v + ahead[i] * w));
  const base = shift(2) / size - depth * w;
  return {
    projection: [focalX, 0, 0, 0, skew, focalY, 0, 0, -centerX, -centerY, -depth, -1, 0, 0, base, 0],
    world: [...right, 0, ...up, 0, ...ahead.map((value) => -value), 0, ...eye, 1],
    eye,
    near: Math.max(1e-3, -base / (depth + 1)),
    far: depth > 1 ? -base / (depth - 1) : 1e7,
  };
}

/** The ray through a spot on the screen, from -1 to 1 each way with y up: { origin, direction }, for a view from splitView. */
export function viewRay({ projection: p, world: w, eye }, x, y) {
  const v = (y + p[9]) / p[5], u = (x + p[8] - p[4] * v) / p[0];
  const along = [0, 1, 2].map((i) => w[i] * u + w[4 + i] * v - w[8 + i]), size = Math.hypot(...along);
  return { origin: [...eye], direction: along.map((value) => value / size) };
}
