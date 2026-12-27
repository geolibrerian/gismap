// Numbered marks over the map for pairs of matching spots: one end on a capture, one on the map, and a line between.
import { fromMercator, mercator, mercatorScale } from "../../geo-frame.js?v=0.108.0-captures";
const NAMESPACE = "http://www.w3.org/2000/svg";

/**
 * The ground under a spot on the page as [longitude, latitude, height], or null while its height is unknown. MapLibre reads
 * terrain in whole pixels, half a meter or more on a tilted map, so its answer `near` is only where the search along the ray starts.
 */
export function groundPoint(host, x, y, near, height) {
  const origin = mercator(...near), unit = mercatorScale(near[1]), ray = host.ray(x, y, origin, unit), start = height(near);
  if (!Number.isFinite(start)) return null;
  const at = ([east, north]) => fromMercator(origin[0] + east * unit, origin[1] - north * unit);
  const off = (point) => { const seen = host.project(point); return seen ? Math.hypot(seen.x - x, seen.y - y) : Infinity; };
  let best = [...near, start];
  // The ray must come down for it to meet the ground.
  if (ray?.direction[2] < 0) for (let i = 0, up = start; i < 8; i++) {
    const reach = (up - ray.origin[2]) / ray.direction[2], place = at([0, 1].map((axis) => ray.origin[axis] + ray.direction[axis] * reach));
    up = height(place);
    if (!Number.isFinite(up)) break;
    // Steep ground can throw the search off; keep the closest it came.
    if (off([...place, up]) < off(best)) best = [...place, up];
  }
  return best;
}

export class PointMarks {
  #drawn = "";

  /** `project([lon, lat, height])` answers { x, y } on the screen, or null for a spot behind the viewer. */
  constructor(map, project) {
    Object.assign(this, { map, project, pairs: [] });
    this.root = document.createElementNS(NAMESPACE, "svg");
    this.root.setAttribute("class", "capture-marks");
    this.root.setAttribute("aria-hidden", "true");
    map.getCanvasContainer().append(this.root);
    this.draw = () => this.#draw();
    map.on("render", this.draw);
  }

  /** `ends()` answers the pairs as they stand now: [{ capture, map }], each end [lon, lat, height] or null. */
  set(ends) { this.ends = ends; this.#draw(); }

  #draw() {
    const place = (end) => { const at = end && this.project(end); return at && Math.abs(at.x) < 1e5 && Math.abs(at.y) < 1e5 ? [at.x.toFixed(1), at.y.toFixed(1)] : null; };
    const mark = (at, kind, label) => (at ? `<g class="is-${kind}" transform="translate(${at})"><circle class="spot" r="2.5"/><circle class="tag" cx="0" cy="-18" r="9"/><path d="M0-3V-9"/><text y="-14.5">${label}</text></g>` : "");
    const drawn = this.ends().map(({ capture, map }, i) => {
      const from = place(capture), to = place(map);
      return `${from && to ? `<line x1="${from[0]}" y1="${from[1]}" x2="${to[0]}" y2="${to[1]}"/>` : ""}${mark(to, "map", i + 1)}${mark(from, "capture", i + 1)}`;
    }).join("");
    if (drawn !== this.#drawn) this.root.innerHTML = this.#drawn = drawn;
  }

  remove() { this.map.off("render", this.draw); this.root.remove(); }
}
