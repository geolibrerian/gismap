// An exact "does this shape touch this box?" test for GeoJSON geometry held in the
// browser. Comparing bounding boxes alone also keeps shapes that only pass nearby.

const inside = ([x, y], [west, south, east, north]) => x >= west && x <= east && y >= south && y <= north;

/** Liang–Barsky clipping: whether any part of the segment a–b lies in the box. */
function segmentTouches([ax, ay], [bx, by], [west, south, east, north]) {
  let enter = 0; let leave = 1;
  for (const [step, room] of [[ax - bx, ax - west], [bx - ax, east - ax], [ay - by, ay - south], [by - ay, north - ay]]) {
    if (step === 0) { if (room < 0) return false; continue; }
    const at = room / step;
    if (step < 0) enter = Math.max(enter, at); else leave = Math.min(leave, at);
    if (enter > leave) return false;
  }
  return true;
}

const lineTouches = (line, box) => (line.length === 1 ? inside(line[0], box) : line.some((point, index) => index > 0 && segmentTouches(line[index - 1], point, box)));

function ringHolds(ring, [x, y]) {
  let holds = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [ax, ay] = ring[i]; const [bx, by] = ring[j];
    if ((ay > y) !== (by > y) && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) holds = !holds;
  }
  return holds;
}

/** No edge crosses the box: it is then wholly inside the polygon (not in a hole) or wholly outside it. */
const polygonTouches = (rings, box) => rings.some((ring) => lineTouches(ring, box))
  || rings.reduce((holds, ring) => holds !== ringHolds(ring, [box[0], box[1]]), false);

/** `box` is [west, south, east, north] in the geometry's own coordinates. */
export function intersectsBox(geometry, box) {
  switch (geometry?.type) {
    case "Point": return inside(geometry.coordinates, box);
    case "MultiPoint": return geometry.coordinates.some((point) => inside(point, box));
    case "LineString": return lineTouches(geometry.coordinates, box);
    case "MultiLineString": return geometry.coordinates.some((line) => lineTouches(line, box));
    case "Polygon": return polygonTouches(geometry.coordinates, box);
    case "MultiPolygon": return geometry.coordinates.some((rings) => polygonTouches(rings, box));
    case "GeometryCollection": return geometry.geometries.some((part) => intersectsBox(part, box));
    default: return false;
  }
}
