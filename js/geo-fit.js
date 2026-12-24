import { geoExtent } from "./pdf-document.js?v=0.83.0-infographics";

// Below this width the earth's curve is under about 1.5% of the map, and hills near the
// edges would move the corners more than the curve does.
const FLAT_DEGREES = 5;
// The furthest a corner may sit from the grid, as a share of the map's width or height.
const MAX_MISFIT = 0.03;

const mercator = (latitude) => Math.log(Math.tan(Math.PI / 4 + (latitude * Math.PI) / 360));

/**
 * Whether a flat, north-up map of `extent` lines up with a Web Mercator grid, which is what
 * a georeferenced PDF promises. The ArcGIS engine draws a globe, so a zoomed-out map curves
 * away from the grid. `corners` is [{ u, v, point }]: a place on the map as shares of its
 * width and height from the top left, and the [longitude, latitude] there, or null off the globe.
 */
export function fitsMercator(extent, corners = []) {
  const geo = geoExtent(extent);
  if (!geo) return false;
  const width = geo.east - geo.west;
  if (width <= FLAT_DEGREES) return true;
  const top = mercator(geo.north);
  const height = top - mercator(geo.south);
  return corners.every(({ u, v, point }) => {
    if (!point) return false;
    const across = point[0] - (geo.west + u * width);
    const x = (across - 360 * Math.round(across / 360)) / width;
    const y = (top - mercator(point[1])) / height - v;
    return Math.abs(x) <= MAX_MISFIT && Math.abs(y) <= MAX_MISFIT;
  });
}
