// The spot on a capture under a click. A capture has no surface, only see-through blobs, and often a haze of faint
// ones in front of the subject. So the splats along the ray are added up as they are drawn, and the spot is
// where half of what can be seen has been reached.
const REACH = 8; // Squared: a splat is drawn out to √8 of its own widths.
const SOLID = 0.35;

/**
 * `each(visit)` calls visit(center, scales, quaternion, opacity) for every splat that is drawn. `origin` and `direction` are
 * the ray in the file's own units. Returns the point [x, y, z], or null where there is little to see.
 */
export function pickSplat(each, { origin, direction }) {
  const [ox, oy, oz] = origin, size = Math.hypot(...direction), [dx, dy, dz] = direction.map((value) => value / size);
  const hits = [];
  each((center, scales, turn, opacity) => {
    const x = ox - center.x, y = oy - center.y, z = oz - center.z, along = x * dx + y * dy + z * dz;
    const widest = Math.max(scales.x, scales.y, scales.z);
    if (along > widest * 3 || x * x + y * y + z * z - along * along > REACH * widest * widest) return;
    // The ray as the splat sees it: turned into its axes and measured in its widths, where it is a ball.
    const back = (vx, vy, vz) => {
      const qx = -turn.x, qy = -turn.y, qz = -turn.z, tx = 2 * (qy * vz - qz * vy), ty = 2 * (qz * vx - qx * vz), tz = 2 * (qx * vy - qy * vx);
      return [(vx + turn.w * tx + qy * tz - qz * ty) / width(scales.x), (vy + turn.w * ty + qz * tx - qx * tz) / width(scales.y), (vz + turn.w * tz + qx * ty - qy * tx) / width(scales.z)];
    };
    // A splat as flat as a coin still needs some thickness to divide by.
    const width = (value) => Math.max(value, widest * 1e-4, 1e-9);
    const [ax, ay, az] = back(x, y, z), [bx, by, bz] = back(dx, dy, dz), speed = bx * bx + by * by + bz * bz;
    const at = -(ax * bx + ay * by + az * bz) / speed;
    if (!(at > 0)) return;
    const off = (ax + bx * at) ** 2 + (ay + by * at) ** 2 + (az + bz * at) ** 2;
    if (off < REACH) hits.push([at, Math.min(1, opacity * Math.exp(-off / 2))]);
  });
  hits.sort((a, b) => a[0] - b[0]);
  const seen = 1 - hits.reduce((left, [, alpha]) => left * (1 - alpha), 1);
  if (seen < SOLID) return null;
  let left = 1;
  const [at] = hits.find(([, alpha]) => (left *= 1 - alpha) <= 1 - seen / 2);
  return [ox + dx * at, oy + dy * at, oz + dz * at];
}
