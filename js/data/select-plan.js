// Decides how Select by location runs, and the area it asks a service for. Pure
// functions: no map SDK, no requests.

import { t } from "../i18n/index.js?v=0.131.0-discover-language";

const WEB_MERCATOR = new Set([3857, 102100, 102113, 900913]);
/** Geographic systems, where a longitude/latitude box keeps straight edges. Others are treated as projected. */
const GEOGRAPHIC = new Set([4326, 4269, 4267, 4258, 4283, 7844, 4617]);
const RADIANS = Math.PI / 180;
/** About 11 m: covers rounding and the tolerance a service applies to boundary contact. */
const MIN_PADDING = 0.0001;
const MAX_LATITUDE = 85;
const MAX_PROJECTED_SPAN = 30;

/**
 * Marks a refusal of the search area or the overlay, not of the job: reading the whole input, when
 * it is small enough, still gives the full answer.
 */
export const wholeInstead = (error) => Object.assign(error, { readWhole: true });

export const PLANS = Object.freeze({ bounded: "bounded", remote: "remote-spatial-select" });

/**
 * `input` is a captured source (captureSource) or anything else. Only an intersecting
 * selection can be narrowed to an envelope; explicit IDs and extents keep their own scope.
 */
export function planAnalysis({ operation, input }) {
  const remote = operation === "select" && Boolean(input?.url) && ["filtered", "source"].includes(input.scope) && !input.objectIds && !input.geometry;
  return remote ? PLANS.remote : PLANS.bounded;
}

/** Longitude/latitude bounds of GeoJSON geometries: [west, south, east, north], or null when they hold no positions. */
export function geometryBounds(geometries) {
  const box = [Infinity, Infinity, -Infinity, -Infinity];
  for (const geometry of geometries) {
    const stack = [geometry.coordinates];
    while (stack.length) {
      const item = stack.pop();
      if (!Array.isArray(item)) throw new Error("The overlay has invalid coordinates.");
      if (!item.length) continue;
      if (Array.isArray(item[0])) { for (const child of item) stack.push(child); continue; }
      const [x, y] = item;
      if (!Number.isFinite(x) || !Number.isFinite(y)) throw new Error("The overlay has invalid coordinates.");
      if (x < box[0]) box[0] = x;
      if (y < box[1]) box[1] = y;
      if (x > box[2]) box[2] = x;
      if (y > box[3]) box[3] = y;
    }
  }
  return box[0] === Infinity ? null : box;
}

/** Refuses overlays one longitude/latitude envelope cannot represent safely. */
export function checkOverlayBounds([west, south, east, north]) {
  if (west < -180 || east > 180 || east - west >= 180) throw wholeInstead(new Error(t("spatial:read.meridian", { defaultValue: "The overlay crosses the 180° meridian or spans half the world, which Select by location cannot search safely in a service yet. Split the overlay into smaller areas." })));
  if (south < -MAX_LATITUDE || north > MAX_LATITUDE) throw wholeInstead(new Error(t("spatial:read.pole", { defaultValue: "The overlay is too close to a pole, or its coordinates are not longitude and latitude. Select by location cannot search a service there yet." })));
}

const wkidOf = (reference) => Number(reference?.latestWkid || reference?.wkid) || null;
export const serviceSpatialReference = (json) => json?.sourceSpatialReference || json?.extent?.spatialReference || json?.spatialReference || null;

/**
 * An envelope sure to hold everything that touches the overlay, in WGS84.
 *
 * A service in a projected system may project only the envelope's corners. Its edges
 * then cut inside the curved parallels and meridians by at most about span²/8 radians,
 * so projected and unknown systems get twice that on every side.
 */
export function candidateEnvelope(bounds, spatialReference) {
  checkOverlayBounds(bounds);
  const [west, south, east, north] = bounds;
  const wkid = wkidOf(spatialReference);
  const straight = WEB_MERCATOR.has(wkid) || GEOGRAPHIC.has(wkid);
  const span = Math.max(east - west, north - south);
  if (!straight && span > MAX_PROJECTED_SPAN) throw wholeInstead(new Error(`The overlay spans more than ${MAX_PROJECTED_SPAN}°, too wide to search safely in this service's coordinate system. Split the overlay into smaller areas.`));
  const padY = MIN_PADDING + (straight ? 0 : ((span * RADIANS) ** 2 / 4) / RADIANS);
  const padX = padY / Math.cos(Math.min(89, Math.max(Math.abs(south), Math.abs(north)) + padY) * RADIANS);
  return { xmin: Math.max(-180, west - padX), ymin: Math.max(-90, south - padY), xmax: Math.min(180, east + padX), ymax: Math.min(90, north + padY), spatialReference: { wkid: 4326 } };
}

/** The area a service's answers must touch; one well outside it shows that the service ignored the envelope. */
export function envelopeGuard({ xmin, ymin, xmax, ymax }) {
  const slack = Math.max(0.01, (xmax - xmin) / 2, (ymax - ymin) / 2);
  return [xmin - slack, ymin - slack, xmax + slack, ymax + slack];
}
