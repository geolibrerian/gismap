// What "touches the overlay" means, shared by the collection-based analysis and the
// streamed selection so both give the same answer.

export const family = (geometry) => /Polygon/.test(geometry?.type) ? "polygon" : /Line/.test(geometry?.type) ? "line" : /Point/.test(geometry?.type) ? "point" : null;

/** Bounds come from the coordinates, never from a `bbox` member the data may carry. */
export const boundsOf = (turf, feature) => turf.bbox(feature, { recompute: true });
export const located = (turf, feature) => ({ feature, box: boundsOf(turf, feature) });
export const boxesTouch = (a, b) => a[0] <= b[2] && a[2] >= b[0] && a[1] <= b[3] && a[3] >= b[1];
export const intersects = (turf, a, b) => turf.booleanIntersects(a, b);

export function touching(turf, feature, overlay) {
  const box = boundsOf(turf, feature);
  return overlay.filter((item) => boxesTouch(box, item.box) && intersects(turf, feature, item.feature));
}
