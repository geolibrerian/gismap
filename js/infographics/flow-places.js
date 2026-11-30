// Your own places for a Flow Map: a layer on the map (stores, depots, ports,
// stations, zones) becomes the location lookup, matched on one of its fields.
// Rows then name places by that field instead of by ISO country code.

import { pointLayerLookup } from "./country-points.js";

export const PLACE_LAYER_PREFIX = "layer:";
const R = 6378137;

/** A layer lookup id for a layer uid, and back. */
export const placeLookupId = (uid) => `${PLACE_LAYER_PREFIX}${uid}`;
export const placeLayerUid = (lookupId) => (String(lookupId || "").startsWith(PLACE_LAYER_PREFIX) ? String(lookupId).slice(PLACE_LAYER_PREFIX.length) : null);

const mercatorToLonLat = (x, y) => [(x / R) * (180 / Math.PI), (2 * Math.atan(Math.exp(y / R)) - Math.PI / 2) * (180 / Math.PI)];

/**
 * One representative [lon, lat] for any geometry a layer query returns:
 * GeoJSON (MapLibre) or Esri JSON (ArcGIS, in WGS84 or Web Mercator).
 * Lines and polygons use the centre of their extent. Null when there is none.
 */
export function representativeLonLat(geometry) {
  if (!geometry) return null;
  const mercator = [102100, 3857, 102113].includes(geometry.spatialReference?.latestWkid ?? geometry.spatialReference?.wkid);
  const point = (x, y) => (mercator ? mercatorToLonLat(x, y) : [x, y]);
  if (Number.isFinite(geometry.longitude) && Number.isFinite(geometry.latitude)) return [geometry.longitude, geometry.latitude];
  if (Number.isFinite(geometry.x) && Number.isFinite(geometry.y)) return point(geometry.x, geometry.y);
  if (geometry.type === "Point" && Array.isArray(geometry.coordinates)) return geometry.coordinates.slice(0, 2);
  // Everything else: the centre of the extent of all its coordinates.
  const coordinates = [];
  const collect = (value) => {
    if (!Array.isArray(value)) return;
    if (typeof value[0] === "number") { coordinates.push(value); return; }
    value.forEach(collect);
  };
  collect(geometry.coordinates ?? geometry.rings ?? geometry.paths ?? geometry.points);
  if (geometry.type === "GeometryCollection") geometry.geometries?.forEach((part) => collect(part.coordinates));
  const finite = coordinates.filter(([x, y]) => Number.isFinite(x) && Number.isFinite(y));
  if (!finite.length) return null;
  const xs = finite.map(([x]) => x), ys = finite.map(([, y]) => y);
  return point((Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2);
}

const TEXTUAL = /string|text|guid|oid|integer|small|long|double|single|number/i;

/** Layers on the map that can supply places: queryable, with geometry. */
export function placeLayers(mapController) {
  return (mapController?.getLayers?.() || []).filter((layer) => layer.queryable && layer.geometryType !== "table" && layer.geometryType !== "none");
}

/** The fields worth matching on, names and IDs first. */
export function placeKeyFields(fields = []) {
  const usable = fields.filter((field) => field?.name && TEXTUAL.test(String(field.type || "string")) && !/geometry|shape_(length|area)/i.test(field.name));
  const score = (field) => (/^(name|title|label)$|_name$|name$/i.test(field.name) ? 3 : /(^|_)(id|code|key|ref)$|^(id|code|key)/i.test(field.name) ? 2 : /oid|objectid|fid/i.test(field.name) || /oid/i.test(String(field.type)) ? 0 : 1);
  return [...usable].sort((a, b) => score(b) - score(a));
}

/** Rows of [{ key, name, lon, lat }] from features and the field to match on. Pure. */
export function placesFromFeatures(features, keyField) {
  const places = [];
  let skipped = 0;
  for (const feature of features || []) {
    const key = feature?.attributes?.[keyField] ?? feature?.properties?.[keyField];
    const position = representativeLonLat(feature?.geometry);
    if (key === null || key === undefined || String(key).trim() === "" || !position || !position.every(Number.isFinite) || Math.abs(position[1]) > 90) { skipped += 1; continue; }
    const lon = ((((position[0] + 180) % 360) + 360) % 360) - 180;
    places.push({ key: String(key).trim(), name: String(key).trim(), lon, lat: position[1] });
  }
  return { places, skipped };
}

/**
 * Read a layer's places and build a lookup that matches names loosely
 * (case, accents and punctuation ignored). Duplicate names stay ambiguous.
 */
export async function readPlaceLookup(mapController, uid, keyField, { limit = 20000 } = {}) {
  const layer = mapController.getLayer(uid);
  if (!layer) throw new Error("That places layer is no longer on the map.");
  const loaded = await mapController.loadLayer(uid, { allowTruncated: false });
  const response = await mapController.queryFeatures(loaded.uid, { where: "1=1", outFields: [keyField], returnGeometry: true, outSpatialReference: { wkid: 4326 }, num: limit }, { layerDefaults: true });
  const { places, skipped } = placesFromFeatures(response.features || [], keyField);
  const title = loaded.title || layer.title || "layer";
  const lookup = pointLayerLookup(places, { id: placeLookupId(uid), credit: `Places: ${title}, matched on ${keyField}`, looseNames: true });
  return { lookup, count: places.length, skipped, partial: response.exceededTransferLimit === true, title };
}
