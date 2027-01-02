// Browser-side spatial analysis on the version-pinned Turf bundle. Everything runs
// on the viewer's device: results are local GeoJSON layers, and nothing is uploaded.
import { PLANS, planAnalysis } from "./data/select-plan.js?v=0.131.0-discover-language";
import { captureSource, openSource } from "./data/source-provider.js?v=0.131.0-discover-language";
import { LINEAGE_VERSION, sourceReference } from "./data/working-metadata.js?v=0.105.0-select";
import { formatDistance, formatDistanceLimits } from "./distance-units.js?v=0.131.0-discover-language";
import { graphicToGeoJSONFeature } from "./export/export-core.js?v=0.18.2";
import { GisMapError } from "./gismap-errors.js?v=0.54.0-print";
import { BIN_STATISTICS, binPoints } from "./hex-binning.js?v=0.131.0-discover-language";
import { randomPointsByValue } from "./random-points.js?v=0.131.0-discover-language";
import { family, located, touching } from "./spatial-predicate.js?v=0.105.0-select";
import { formatLocale, t } from "./i18n/index.js?v=0.131.0-discover-language";
import { listed } from "./listed-text.js?v=0.131.0-discover-language";
import { PROGRESS_LABELS, captureOverlay, streamSelect } from "./spatial-select-job.js?v=0.131.0-discover-language";
import { loadUmdLibrary } from "./umd-loader.js?v=0.102.2-umd-loader";

export const MAX_ANALYSIS_FEATURES = 20000;
/** Binning only counts, so it reads more of a layer. */
export const MAX_BINNING_FEATURES = 100000;
/** Random points read polygons, which are heavier than points. */
export const MAX_RANDOM_POINT_POLYGONS = 50000;
const MAX_GRID_CELLS = 50000;
const PAGE_SIZE = 1000;
/** How much a service may send for one analysis before the map's own, lighter copy is used instead. */
const MAX_ANALYSIS_BYTES = 64 * 1024 * 1024;
const TURF_URL = new URL("./vendor/turf-7.4.0.min.js", import.meta.url).href;
const H3_URL = new URL("./vendor/h3-js-4.5.0.umd.js", import.meta.url).href;

const distance = (name, label, value) => ({ name, label, type: "number", default: value, min: 0.001, max: 40000, unit: "km" });

const STATISTIC_LABELS = { count: "Point count", density: "Points per km²", sum: "Sum of a field", mean: "Mean of a field", min: "Minimum of a field", max: "Maximum of a field" };
/** Which of a layer's features an operation reads: all of them, or those in the map view when it runs. */
const AREA_OPTION = { name: "area", label: "Features", type: "choice", default: "layer", choices: [["layer", "Whole layer"], ["view", "In the current map view"]] };
const FIELD_STATISTICS = BIN_STATISTICS.filter((name) => !["count", "density"].includes(name));

/**
 * Every operation. `input` and `overlay` are the geometry each accepts; no `overlay` means one source,
 * and `overlayOptional` means the overlay may be left out. Option types are number, field, choice and
 * boolean; `when` shows an option only while other options have one of the listed values.
 */
export const SPATIAL_OPERATIONS = Object.freeze([
  { id: "measure", label: "Measure area and length", group: "Measure", input: "any", description: "Adds area_km2 and length_km to each feature and reports the totals.", options: [] },
  { id: "buffer", label: "Buffer", group: "Shape", input: "any", description: "A zone around each feature.", options: [distance("distanceKm", "Distance", 1)] },
  { id: "dissolve", label: "Dissolve", group: "Shape", input: "polygon", description: "Merges polygons, optionally only those sharing a field value.", options: [{ name: "field", label: "Field (optional)", type: "field" }] },
  { id: "centroid", label: "Centroids", group: "Shape", input: "any", description: "The centre point of each feature.", options: [] },
  { id: "convex-hull", label: "Convex hull", group: "Shape", input: "any", description: "The smallest convex polygon around all features.", options: [] },
  { id: "envelope", label: "Bounding box", group: "Shape", input: "any", description: "The rectangle around all features.", options: [] },
  { id: "simplify", label: "Simplify", group: "Shape", input: "any", description: "Removes vertices. Tolerance is in degrees.", options: [{ name: "tolerance", label: "Tolerance (degrees)", type: "number", default: 0.01, min: 0.00001, max: 10 }] },
  { id: "voronoi", label: "Voronoi polygons", group: "Points", input: "point", description: "The area closest to each point.", options: [] },
  { id: "kmeans", label: "K-means clusters", group: "Points", input: "point", description: "Assigns each point a cluster number.", options: [{ name: "clusters", label: "Clusters", type: "number", default: 5, min: 2, max: 100 }] },
  { id: "dbscan", label: "Density clusters", group: "Points", input: "point", description: "Groups nearby points; the rest are marked as noise.", options: [distance("maxDistanceKm", "Maximum distance", 10), { name: "minPoints", label: "Minimum points", type: "number", default: 3, min: 1, max: 1000 }] },
  {
    id: "hexbin", label: "Hexagon binning", group: "Points", input: "point", overlay: "polygon", overlayOptional: true, maxInput: MAX_BINNING_FEATURES,
    description: "Summarises points in hexagons: H3 cells or a grid of a chosen size. The optional overlay is a study area.",
    options: [
      { name: "method", label: "Method", type: "choice", default: "h3", choices: [["h3", "H3 global grid"], ["turf", "Custom hexagon size"]] },
      { name: "resolution", label: "H3 resolution", type: "number", integer: true, default: 7, min: 0, max: 15, when: { method: ["h3"] } },
      { ...distance("cellKm", "Hexagon side", 10), when: { method: ["turf"] } },
      { name: "statistic", label: "Statistic", type: "choice", default: "count", choices: BIN_STATISTICS.map((name) => [name, STATISTIC_LABELS[name]]) },
      { name: "field", label: "Numeric field", type: "field", when: { statistic: FIELD_STATISTICS } },
      AREA_OPTION,
      { name: "keepEmpty", label: "Keep empty cells", type: "boolean", default: false },
      { name: "extrude", label: "Show in 3D", type: "boolean", default: false },
    ],
  },
  {
    id: "random-points", label: "Random points from a value", group: "Points", input: "polygon", maxInput: MAX_RANDOM_POINT_POLYGONS,
    description: "Places one random point per amount of a numeric field, such as one per 100 people, inside each polygon: a dot-density map, and points Hexagon binning can summarise.",
    options: [
      { name: "field", label: "Numeric field", type: "field" },
      AREA_OPTION,
      { name: "unitsPerPoint", label: "Amount per point (blank: about 10,000 points)", type: "number", optional: true, min: 0.000001, max: 1e12 },
      { name: "seed", label: "Random seed", type: "number", integer: true, default: 1, min: 0, max: 4294967295 },
    ],
  },
  { id: "nearest", label: "Nearest feature", group: "Overlay", input: "point", overlay: "point", description: "Adds the nearest overlay point and its distance.", options: [] },
  { id: "select", label: "Select by location", group: "Overlay", input: "any", overlay: "any", description: "Keeps features that touch the overlay.", options: [] },
  { id: "join", label: "Spatial join", group: "Overlay", input: "any", overlay: "any", description: "Copies the fields of the first overlay feature each feature touches.", options: [] },
  { id: "count", label: "Count points in polygons", group: "Overlay", input: "polygon", overlay: "point", description: "Adds point_count to each polygon.", options: [] },
  { id: "clip", label: "Clip", group: "Overlay", input: "polygon", overlay: "polygon", description: "Keeps the parts of polygons inside the overlay.", options: [] },
  { id: "erase", label: "Erase", group: "Overlay", input: "polygon", overlay: "polygon", description: "Removes the parts of polygons inside the overlay.", options: [] },
]);

export const SPATIAL_OPERATION_IDS = Object.freeze(SPATIAL_OPERATIONS.map(({ id }) => id));

const invalid = (message) => new GisMapError("INVALID_SPEC", message);
/** A name from SPATIAL_OPERATIONS, and a count, as the interface language writes them. */
const named = (english) => listed("spatial", english);
const counted = (value) => value.toLocaleString(formatLocale() || "en-US");

/** Any GeoJSON object as a FeatureCollection of located features. */
export function toFeatureCollection(value) {
  return { type: "FeatureCollection", features: featureList(value).filter((feature) => family(feature?.geometry)) };
}

function featureList(value) {
  const list = value?.type === "FeatureCollection" ? value.features
    : value?.type === "Feature" ? [value]
      : value?.type && value.coordinates ? [{ type: "Feature", properties: {}, geometry: value }]
        : null;
  if (!Array.isArray(list)) throw invalid(t("spatial:need.source", { defaultValue: "Give a layer, drawings, or GeoJSON." }));
  return list;
}

/** Only the geometry an operation accepts; polygons are flattened to single parts where it needs them. */
function usable(turf, collection, wanted, label) {
  const features = wanted === "any" ? collection.features : collection.features.filter((feature) => family(feature.geometry) === wanted);
  if (!features.length) throw invalid(wanted === "any" ? t("spatial:need.any", { defaultValue: "{{name}} needs features with geometry.", name: label }) : wanted === "point" ? t("spatial:need.point", { defaultValue: "{{name}} needs point features.", name: label }) : t("spatial:need.polygon", { defaultValue: "{{name}} needs polygon features.", name: label }));
  return wanted === "point" ? turf.flatten(turf.featureCollection(features)) : turf.featureCollection(features);
}

function number(option, value, distanceUnit) {
  if (option.optional && (value === undefined || value === null || value === "")) return null;
  const parsed = Number(value ?? option.default);
  if (!Number.isFinite(parsed) || parsed < option.min || parsed > option.max) {
    const name = named(option.label);
    throw invalid(option.unit === "km" ? t("spatial:need.betweenUnit", { defaultValue: "{{option}} must be between {{min}} and {{max}} {{unit}}.", option: name, ...formatDistanceLimits(option, distanceUnit) }) : t("spatial:need.between", { defaultValue: "{{option}} must be between {{min}} and {{max}}.", option: name, min: option.min, max: option.max }));
  }
  if (option.integer && !Number.isInteger(parsed)) throw invalid(t("spatial:need.whole", { defaultValue: "{{option}} must be a whole number.", option: named(option.label) }));
  return parsed;
}

function optionValue(option, value, distanceUnit) {
  if (option.type === "number") return number(option, value, distanceUnit);
  if (option.type === "boolean") return value === undefined || value === null || value === "" ? option.default : value === true || value === "true";
  if (option.type === "choice") {
    const chosen = value ?? option.default;
    if (!option.choices.some(([id]) => id === chosen)) throw invalid(`${option.label} must be one of: ${option.choices.map(([id]) => id).join(", ")}.`);
    return chosen;
  }
  return value;
}

/** The hexbin method; links from before H3 gave only cellKm, and keep their Turf grid. */
export const hexbinMethod = (options = {}) => options.method ?? (options.cellKm !== undefined ? "turf" : "h3");

/** Keeps a ring that crosses the 180° meridian continuous, so it does not smear across the map. */
function unwrapped(feature) {
  const ring = (points) => {
    let shift = 0;
    return points.map(([x, y], index) => {
      const previous = points[index - 1]?.[0];
      if (previous !== undefined && Math.abs(x - previous) > 180) shift += x > previous ? -360 : 360;
      return [x + shift, y];
    });
  };
  const { type, coordinates } = feature.geometry;
  const geometry = type === "Polygon" ? { type, coordinates: coordinates.map(ring) } : { type, coordinates: coordinates.map((part) => part.map(ring)) };
  return { ...feature, geometry };
}

function mergeAll(turf, polygons) {
  if (polygons.features.length === 1) return polygons.features[0];
  return turf.union(polygons);
}

/**
 * Runs one operation on GeoJSON. Returns { collection, summary } with a plain-language summary.
 * Distances in `options` are always kilometers; `distanceUnit` (km, m, mi or ft) is the unit messages use.
 */
export function runSpatialOperation(turf, id, { input, overlay, options = {}, h3 = null, distanceUnit = "km" } = {}) {
  const operation = SPATIAL_OPERATIONS.find((item) => item.id === id);
  if (!operation) throw invalid(`Unknown analysis "${id}". Use one of: ${SPATIAL_OPERATION_IDS.join(", ")}.`);
  const values = Object.fromEntries(operation.options.map((option) => [option.name, optionValue(option, option.name === "method" && id === "hexbin" ? hexbinMethod(options) : options[option.name], distanceUnit)]));
  const source = usable(turf, toFeatureCollection(input), operation.input, named(operation.label));
  const count = source.features.length;
  let others = null;
  if (operation.overlay && (overlay || !operation.overlayOptional)) {
    if (!overlay) throw invalid(t("spatial:need.overlay", { defaultValue: "{{analysis}} needs an overlay.", analysis: named(operation.label) }));
    others = usable(turf, toFeatureCollection(overlay), operation.overlay, t("spatial:need.overlayFor", { defaultValue: "The overlay for {{analysis}}", analysis: named(operation.label) }));
  }
  const lookup = others?.features.map((feature) => located(turf, feature));
  const done = (features, summary) => ({ collection: turf.featureCollection(features.filter(Boolean)), summary });
  switch (id) {
    case "measure": {
      let area = 0; let length = 0;
      const features = source.features.map((feature) => {
        const kind = family(feature.geometry);
        const areaKm2 = kind === "polygon" ? turf.area(feature) / 1e6 : 0;
        const lengthKm = kind === "point" ? 0 : turf.length(feature.geometry.type.includes("Polygon") ? turf.polygonToLine(feature) : feature, { units: "kilometers" });
        area += areaKm2; length += lengthKm;
        return { ...feature, properties: { ...feature.properties, area_km2: areaKm2, length_km: lengthKm } };
      });
      return { ...done(features, t("spatial:done.measure", { defaultValue: "{{total}} features: {{area}} km² in area, {{length}} km in length or perimeter.", total: count, area: area.toFixed(2), length: length.toFixed(2) })), totals: { features: count, areaKm2: area, lengthKm: length } };
    }
    case "buffer":
      return done(source.features.map((feature) => {
        const zone = turf.buffer(feature, values.distanceKm, { units: "kilometers", steps: 16 });
        return zone && { ...unwrapped(zone), properties: { ...feature.properties } };
      }), t("spatial:done.buffer", { defaultValue: "Buffered {{total}} features by {{distance}}.", total: count, distance: formatDistance(values.distanceKm, distanceUnit) }));
    case "dissolve": {
      const flat = turf.flatten(source);
      if (values.field && !flat.features.some((feature) => Object.hasOwn(feature.properties || {}, values.field))) throw invalid(t("spatial:need.field", { defaultValue: 'No feature has the field "{{field}}".', field: values.field }));
      const merged = turf.dissolve(flat, values.field ? { propertyName: values.field } : {});
      return done(merged.features, t("spatial:done.dissolve", { defaultValue: "Dissolved {{total}} polygons into {{result}}.", total: count, result: merged.features.length }));
    }
    case "centroid":
      return done(source.features.map((feature) => turf.centroid(feature, { properties: feature.properties })), t("spatial:done.centroid", { defaultValue: "{{total}} centroids.", total: count }));
    case "convex-hull": {
      const hull = turf.convex(source);
      if (!hull) throw invalid(t("spatial:need.hull", { defaultValue: "A convex hull needs at least three separate positions." }));
      return done([hull], t("spatial:done.hull", { defaultValue: "Convex hull of {{total}} features.", total: count }));
    }
    case "envelope":
      return done([turf.envelope(source)], t("spatial:done.envelope", { defaultValue: "Bounding box of {{total}} features.", total: count }));
    case "simplify":
      return done(source.features.map((feature) => turf.simplify(feature, { tolerance: values.tolerance, highQuality: false, mutate: false })), t("spatial:done.simplify", { defaultValue: "Simplified {{total}} features.", total: count }));
    case "voronoi": {
      if (count < 2) throw invalid(t("spatial:need.voronoi", { defaultValue: "Voronoi polygons need at least two points." }));
      const [west, south, east, north] = turf.bbox(source);
      const padX = Math.max((east - west) * 0.1, 0.01); const padY = Math.max((north - south) * 0.1, 0.01);
      return done(turf.voronoi(source, { bbox: [west - padX, south - padY, east + padX, north + padY] }).features, t("spatial:done.voronoi", { defaultValue: "Voronoi polygons for {{total}} points.", total: count }));
    }
    case "kmeans": {
      if (values.clusters > count) throw invalid(t("spatial:need.clusters", { defaultValue: "There are only {{total}} points, fewer than {{clusters}} clusters.", total: count, clusters: values.clusters }));
      const result = turf.clustersKmeans(structuredClone(source), { numberOfClusters: Math.round(values.clusters) });
      return done(result.features.map(({ properties: { centroid, ...properties }, ...feature }) => ({ ...feature, properties })), t("spatial:done.kmeans", { defaultValue: "{{total}} points in {{clusters}} clusters.", total: count, clusters: Math.round(values.clusters) }));
    }
    case "dbscan": {
      const result = turf.clustersDbscan(structuredClone(source), values.maxDistanceKm, { units: "kilometers", minPoints: Math.round(values.minPoints) });
      const clusters = new Set(result.features.map((feature) => feature.properties.cluster).filter((value) => value !== undefined));
      return done(result.features, t("spatial:done.dbscan", { defaultValue: "{{clusters}} clusters from {{total}} points; {{noise}} are noise.", clusters: clusters.size, total: count, noise: result.features.filter((feature) => feature.properties.dbscan === "noise").length }));
    }
    case "hexbin": {
      const result = binPoints({ turf, h3, points: source, area: others, method: values.method, resolution: values.resolution, cellKm: values.cellKm, distanceUnit, statistic: values.statistic, field: values.field, keepEmpty: values.keepEmpty });
      return { ...result, binning: { ...result.metadata, styleField: result.styleField, extrude: values.extrude } };
    }
    case "random-points": {
      const result = randomPointsByValue({ turf, polygons: source, field: values.field, unitsPerPoint: values.unitsPerPoint, seed: values.seed });
      return { collection: result.collection, summary: result.summary, randomPoints: result.metadata };
    }
    case "nearest": {
      const features = source.features.map((feature) => {
        const near = turf.nearestPoint(feature, others, { units: "kilometers" });
        return { ...feature, properties: { ...feature.properties, nearest_km: near.properties.distanceToPoint ?? near.properties.dist, nearest_index: near.properties.featureIndex } };
      });
      return done(features, t("spatial:done.nearest", { defaultValue: "Found the nearest of {{others}} overlay points for {{total}} points.", others: others.features.length, total: count }));
    }
    case "select": {
      const features = source.features.filter((feature) => touching(turf, feature, lookup).length);
      return done(features, t("spatial:done.select", { defaultValue: "{{matches}} of {{total}} features touch the overlay.", matches: features.length, total: count }));
    }
    case "join": {
      let matched = 0;
      const features = source.features.map((feature) => {
        const [match] = touching(turf, feature, lookup);
        if (!match) return feature;
        matched += 1;
        const joined = Object.fromEntries(Object.entries(match.feature.properties || {}).map(([key, value]) => [Object.hasOwn(feature.properties || {}, key) ? `join_${key}` : key, value]));
        return { ...feature, properties: { ...feature.properties, ...joined } };
      });
      return done(features, t("spatial:done.join", { defaultValue: "Joined fields to {{matches}} of {{total}} features.", matches: matched, total: count }));
    }
    case "count": {
      let total = 0;
      const features = source.features.map((feature) => {
        const pointCount = touching(turf, feature, lookup).length;
        total += pointCount;
        return { ...feature, properties: { ...feature.properties, point_count: pointCount } };
      });
      return done(features, t("spatial:done.count", { defaultValue: "Counted {{matches}} point matches in {{total}} polygons.", matches: total, total: count }));
    }
    case "clip": {
      const features = source.features.flatMap((feature) => touching(turf, feature, lookup).map((item) => {
        const part = turf.intersect(turf.featureCollection([feature, item.feature]));
        return part && { ...part, properties: { ...feature.properties } };
      }));
      return done(features, t("spatial:done.clip", { defaultValue: "Clipped {{total}} polygons to the overlay.", total: count }));
    }
    case "erase": {
      const mask = mergeAll(turf, turf.flatten(others));
      const features = source.features.map((feature) => {
        const part = turf.difference(turf.featureCollection([feature, mask]));
        return part && { ...part, properties: { ...feature.properties } };
      });
      return done(features, t("spatial:done.erase", { defaultValue: "Erased the overlay from {{total}} polygons.", total: count }));
    }
    default:
      throw invalid(`Unknown analysis "${id}".`);
  }
}

/** The Turf bundle, loaded the first time it is needed. */
export function loadTurf() {
  return loadUmdLibrary({ url: TURF_URL, name: "turf", ready: (value) => Boolean(value?.buffer), failure: t("spatial:library", { defaultValue: "The spatial analysis library could not load." }) });
}

/** The h3-js bundle, loaded the first time H3 binning runs. */
export function loadH3() {
  return loadUmdLibrary({ url: H3_URL, name: "h3", ready: (value) => Boolean(value?.latLngToCell), failure: t("spatial:libraryH3", { defaultValue: "The H3 library could not load." }) });
}

/**
 * Up to `limit` features of a layer, under its filter; with `area: "view"`, only those
 * in the current map view. `total` is how many there are, when `truncated` says not all were read.
 */
export async function readLayerFeatures(mapController, uid, limit = MAX_ANALYSIS_FEATURES, { area = "layer", snapshot = null } = {}) {
  const layer = mapController.getLayer(uid);
  if (!layer?.queryable) throw invalid(t("spatial:need.vector", { defaultValue: "{{layer}} cannot be analyzed. Use a vector layer.", layer: layer?.title || t("spatial:thatLayer", { defaultValue: "That layer" }) }));
  // The view is fixed when reading starts, so every page covers the same area.
  const geometry = snapshot ? snapshot.geometry : area === "view" ? mapController.getViewExtent() : null;
  if (area === "view" && !geometry) throw invalid(t("spatial:need.view", { defaultValue: "The map view is not ready yet." }));
  const filter = { where: snapshot?.where || layer.where || "1=1", ...(geometry ? { geometry } : {}) };
  const features = [];
  let truncated = false;
  for (let start = 0; ;) {
    const params = { ...filter, outFields: ["*"], returnGeometry: true, outSpatialReference: { wkid: 4326 }, start, num: PAGE_SIZE };
    if (layer.objectIdField) params.orderByFields = [layer.objectIdField];
    const result = await mapController.queryFeatures(uid, params, { layerDefaults: false });
    const page = result.features || [];
    features.push(...page.map((feature) => graphicToGeoJSONFeature(feature)));
    start += page.length;
    // A service may send fewer than asked and say there are more.
    const more = page.length > 0 && layer.paginated !== false && (page.length === PAGE_SIZE || Boolean(result.exceededTransferLimit));
    if (features.length >= limit) { truncated = more || features.length > limit; break; }
    if (!more) { truncated = Boolean(result.exceededTransferLimit) || (page.length === PAGE_SIZE && layer.paginated === false); break; }
  }
  // On MapLibre a big service layer is held only in part; a whole-layer read cannot be complete.
  const partLayer = Boolean(layer.truncated) && !geometry;
  truncated ||= partLayer;
  let total = null;
  if (truncated) {
    const count = await mapController.queryFeatureCount(uid, filter, { layerDefaults: false }).catch(() => null);
    total = Number.isFinite(count) ? { count, atLeast: partLayer } : null;
  }
  return { collection: toFeatureCollection({ type: "FeatureCollection", features: features.slice(0, limit) }), truncated, total };
}

/**
 * Up to `limit` features of a captured source, in full detail. When there are more, `truncated`
 * and `total` say so, unless `complete` asks for all of them or an error.
 */
async function readSnapshot(mapController, snapshot, limit, { complete = false, signal } = {}) {
  const reader = await openSource(mapController, snapshot, { held: true, signal });
  const features = [];
  let bytes = 0;
  let count = 0;
  for await (const page of reader.readPages({ maxFeatures: limit, partial: !complete })) {
    bytes += page.bytes || 0;
    if (bytes > MAX_ANALYSIS_BYTES) throw invalid(t("spatial:need.smaller", { defaultValue: "The full detail of this layer is over {{size}} MB. Narrow the filter or area.", size: MAX_ANALYSIS_BYTES / 1024 / 1024 }));
    count = page.total;
    for (const feature of page.features) features.push(feature);
  }
  const truncated = count > features.length;
  return { collection: toFeatureCollection({ type: "FeatureCollection", features }), truncated, total: truncated ? { count, atLeast: false } : null, warnings: reader.warnings, sourceRevision: reader.sourceRevision, objectIdField: reader.field };
}

/** gisMapOnline.analysis: the same operations the Tools menu runs. `layers` is the in-page layers API. */
/** Height multiplier that makes the tallest bin a few cells tall, in metres. */
function extrusionScale(collection, field) {
  const values = collection.features.map((feature) => Number(feature.properties[field])).filter((value) => Number.isFinite(value) && value > 0);
  if (!values.length) return null;
  const areas = collection.features.map((feature) => feature.properties.cell_area_km2).sort((a, b) => a - b);
  const across = Math.sqrt(areas[Math.floor(areas.length / 2)]) * 1000;
  return Math.min(40000, Math.max(300, across * 3)) / Math.max(...values);
}

/** Leads a result read from only part of its layer, saying how much and how to cover the rest. */
function incompleteNote(source, limit, area) {
  if (source.incompleteInput) return t("spatial:partial.made", { defaultValue: "Incomplete: {{layer}} was itself made from part of its data.", layer: source.title });
  const used = counted(source.collection.features.length);
  const most = counted(limit);
  const total = source.total ? counted(source.total.count) : null;
  if (area === "view") {
    const what = !total ? t("spatial:partial.viewUsed", { defaultValue: "Incomplete: used the first {{used}} features in view (the limit is {{limit}}).", used, limit: most }) : source.total.atLeast ? t("spatial:partial.viewOver", { defaultValue: "Incomplete: used the first {{used}} of more than {{total}} features in view (the limit is {{limit}}).", used, total, limit: most }) : t("spatial:partial.viewOf", { defaultValue: "Incomplete: used the first {{used}} of {{total}} features in view (the limit is {{limit}}).", used, total, limit: most });
    return `${what} ${t("spatial:partial.fixView", { defaultValue: "Zoom in further or filter the layer to cover them all." })}`;
  }
  const what = !total ? t("spatial:partial.used", { defaultValue: "Incomplete: used the first {{used}} features (the limit is {{limit}}).", used, limit: most }) : source.total.atLeast ? t("spatial:partial.usedOver", { defaultValue: "Incomplete: used the first {{used}} of more than {{total}} features (the limit is {{limit}}).", used, total, limit: most }) : t("spatial:partial.usedOf", { defaultValue: "Incomplete: used the first {{used}} of {{total}} features (the limit is {{limit}}).", used, total, limit: most });
  return `${what} ${t("spatial:partial.fix", { defaultValue: "Zoom in and choose In the current map view, or filter the layer, to cover them all." })}`;
}

export function createSpatialAnalysisApi({ mapController, layers, documentRef = globalThis.document }) {
  /** Fixes what a layer input means now (filter, view, selection), before anything is loaded. */
  const capture = (value, area) => {
    const layer = layers.get(String(value.layerId || value));
    if (!mapController.getLayer(layer.id)?.queryable) throw invalid(t("spatial:need.vector", { defaultValue: "{{layer}} cannot be analyzed. Use a vector layer.", layer: layer.title || t("spatial:thatLayer", { defaultValue: "That layer" }) }));
    return captureSource(mapController, { uid: layer.id, scope: value.scope || (area === "view" ? "extent" : "filtered"), objectIds: value.objectIds });
  };
  /** An input as it stands now; `read` then loads it. */
  const prepare = (source, limit, area, strict, signal) => {
    if (source === "drawings") {
      return async () => {
        const drawings = mapController.getDrawings();
        if (!drawings.length) throw invalid(t("spatial:need.drawings", { defaultValue: "There are no drawings on the map." }));
        return { collection: toFeatureCollection({ type: "FeatureCollection", features: drawings }), truncated: false, title: t("spatial:theDrawings", { defaultValue: "drawings" }) };
      };
    }
    if (source && typeof source === "object" && !source.layerId) return async () => ({ collection: toFeatureCollection(source), truncated: false, title: "GeoJSON" });
    if (!mapController.working) {
      return async () => {
        const layer = layers.get(String(source));
        return { ...(await readLayerFeatures(mapController, layer.id, limit, { area })), title: layer.title, where: layer.where || null };
      };
    }
    const snapshot = capture(source, area);
    // What was made from part of a dataset stays incomplete, however completely it is read.
    const dataset = mapController.getLayerConfig?.(snapshot.uid)?.workingDataset;
    const incompleteInput = dataset?.complete === false;
    if (strict && incompleteInput) throw invalid(t("spatial:need.complete", { defaultValue: "{{layer}} is incomplete. Choose a complete dataset, or allow an incomplete result.", layer: snapshot.title }));
    const read = async () => {
      const about = { title: snapshot.title, where: snapshot.layerWhere };
      let read;
      try {
        read = await readSnapshot(mapController, snapshot, limit, { complete: strict, signal });
      } catch (error) {
        // Existing maps and calls were answered from the map's own copy of the layer, and still are when
        // its source cannot be read in full; chosen records and new-style outputs are never approximated.
        if (error.name === "AbortError" || strict || !["filtered", "extent"].includes(snapshot.scope)) throw error;
        try { read = await readLayerFeatures(mapController, snapshot.uid, limit, { snapshot }); } catch { throw error; }
        read.warnings = [snapshot.url && /polygon|polyline/.test(snapshot.layer.geometryType || "") ? t("spatial:note.copySimple", { defaultValue: "Read from the map's copy of {{layer}}, whose outlines may be simplified: {{reason}}", layer: snapshot.title, reason: error.message }) : t("spatial:note.copy", { defaultValue: "Read from the map's copy of {{layer}}: {{reason}}", layer: snapshot.title, reason: error.message })];
        read.note = ` ${read.warnings[0]}`;
      }
      return { ...read, ...about, truncated: read.truncated || incompleteInput, incompleteInput: incompleteInput && !read.truncated };
    };
    return Object.assign(read, { snapshot, datasetId: dataset?.datasetId, incomplete: incompleteInput });
  };
  /** Colours bins by their statistic and, if asked, raises them by it. Returns a note when 3D is unavailable. */
  const styleBins = async (uid, collection, { styleField, extrude }) => {
    await layers.update(uid, { renderer: { type: "choropleth", field: styleField, ramp: "viridis", method: "auto" } });
    if (!extrude) return "";
    const multiplier = extrusionScale(collection, styleField);
    if (!multiplier) return ` ${t("spatial:note.flat", { defaultValue: "Nothing to raise in 3D: every value is zero or empty." })}`;
    try {
      await mapController.setLayerSymbology(uid, { mode: "graduated", field: styleField, extrusionEnabled: true, extrusionSource: "field", extrusionField: styleField, extrusionMultiplier: multiplier });
      return ` ${t("spatial:note.tilt", { defaultValue: "Tilt the map to see the cells in 3D." })}`;
    } catch (error) {
      return ` ${t("spatial:note.no3d", { defaultValue: "The cells could not be shown in 3D ({{reason}}).", reason: error.message })}`;
    }
  };
  /** Where an input came from, in terms that still mean something after its layer is gone. */
  const lineageSource = (value, { snapshot, datasetId }, details = {}) => {
    if (value === "drawings") return { kind: "drawings" };
    if (!snapshot) return { kind: "geojson" };
    return { kind: datasetId ? "working-layer" : snapshot.url ? "service" : "local-layer", datasetId, url: snapshot.url, title: snapshot.title, scope: snapshot.scope,
      where: snapshot.where, capturedAt: snapshot.capturedAt, sourceRevision: details.sourceRevision, objectIdField: details.objectIdField };
  };
  const selectLineage = ({ plan, startedAt, input, overlay, candidateCount, matchCount, truncated = false, selected = false }) => ({
    version: LINEAGE_VERSION, operation: "select", predicate: "intersects", plan, input, overlay, startedAt, finishedAt: new Date().toISOString(), candidateCount, matchCount,
    completeness: truncated ? "Only part of the data was read and tested."
      : [input, overlay].some((source) => source.kind === "service") ? `Every ${plan === PLANS.remote ? "candidate the service counted" : "input feature"} was read and tested. A live service can change without changing its count, so this is not a historical snapshot.`
        : "Every input feature was read and tested.",
    omitted: ["overlay.geometry", ...(selected ? ["input.objectIds"] : [])],
  });
  /** For the short `inputs` list: a dataset ID or service address, never a layer's temporary ID. */
  const lineageRefs = (...sources) => sources.map((source) => source.datasetId || sourceReference(source.url) || source.title || source.kind);

  /** Select by location in a service, a page at a time. Drawings and GeoJSON are copied before anything is awaited. */
  const selectInService = async ({ input, overlay, readInput, readOverlay, name, addToMap, startedAt, signal }) => {
    const { working } = mapController;
    const { snapshot } = readInput;
    const shapes = readOverlay.snapshot || captureOverlay(overlay === "drawings" ? mapController.getDrawings() : featureList(overlay));
    const progress = ({ phase, ...counts }) => working.progress({ operation: "select", phase, label: PROGRESS_LABELS[phase], ...counts });
    const inputs = lineageRefs(lineageSource(input, readInput), lineageSource(overlay, readOverlay));
    const { datasetId, crs, geometryType, completeness, layer, featureCount, candidateCount, warnings, collection } = await working.fromProducer(async (writer, jobSignal) => {
      const details = await streamSelect({ mapController, input: snapshot, overlay: shapes, writer, signal: jobSignal, loadTurf, onProgress: progress });
      const lineage = selectLineage({ plan: PLANS.remote, startedAt, candidateCount: details.candidateCount, matchCount: writer.count,
        input: lineageSource(input, readInput, details), overlay: lineageSource(overlay, readOverlay, { sourceRevision: details.overlayRevision }) });
      return { warnings: details.warnings, sourceRevision: details.sourceRevision, candidateCount: details.candidateCount, lineage };
    }, { title: name || t("spatial:resultName", { defaultValue: "{{analysis}} of {{layer}}", analysis: named("Select by location"), layer: snapshot.title }).slice(0, 107), operation: "select", inputs, signal, attach: addToMap, onPhase: (phase) => progress({ phase }) });
    return {
      operation: "select", featureCount, truncated: false, layer, warnings, candidateCount, ...(layer ? { datasetId, crs, geometryType, completeness } : {}),
      summary: `${t("spatial:done.near", { defaultValue: "{{matches}} of {{total}} candidate features near the overlay touch it.", matches: counted(featureCount), total: counted(candidateCount) })}${featureCount ? "" : ` ${addToMap ? t("spatial:done.noLayer", { defaultValue: "No layer was created." }) : t("spatial:done.empty", { defaultValue: "The result is empty." })}`}`,
      ...(addToMap ? {} : { collection }),
    };
  };
  return Object.freeze({
    operations: () => structuredClone(SPATIAL_OPERATIONS),
    /**
     * run(operation, { input, overlay, options, addToMap = true, title, output, signal, distanceUnit }): input and overlay are a
     * layer id or title, "drawings", GeoJSON, or a selection snapshot. Over the feature limit the result is
     * labelled "(incomplete)". Naming an `output` ({ kind: "temporary", title }) asks for a complete result
     * or an error, unless it also says `allowIncomplete: true`. `signal` cancels while features are read.
     * Distances in `options` are kilometers; `distanceUnit` (km, m, mi or ft) is the unit the summary and errors use.
     *
     * Select by location in a service reads only the features near the overlay, so the layer can be any
     * size. Where that cannot be done, the whole layer is read as for other operations.
     */
    async run(operation, { input, overlay, options = {}, addToMap = true, title, output, signal, distanceUnit } = {}) {
      signal?.throwIfAborted();
      if (output?.kind && output.kind !== "temporary") throw invalid("Choose a temporary output, then save it as GeoJSON or in a .gisx package.");
      const definition = SPATIAL_OPERATIONS.find((item) => item.id === operation);
      const limit = definition?.maxInput || MAX_ANALYSIS_FEATURES;
      const area = definition?.options.some((option) => option.name === "area") && options?.area === "view" ? "view" : "layer";
      const strict = Boolean(output) && !output.allowIncomplete;
      const readInput = prepare(input, limit, area, strict, signal);
      const readOverlay = overlay === undefined || overlay === null || overlay === "" ? null : prepare(overlay, MAX_ANALYSIS_FEATURES, "layer", strict, signal);
      const startedAt = new Date().toISOString();
      let refusal = null;
      if (readOverlay && !readOverlay.incomplete && mapController.working && planAnalysis({ operation, input: readInput.snapshot }) === PLANS.remote) {
        if (overlay === "drawings" && !mapController.getDrawings().length) throw invalid(t("spatial:need.drawings", { defaultValue: "There are no drawings on the map." }));
        try {
          return await selectInService({ input, overlay, readInput, readOverlay, name: String(output?.title || title || "").slice(0, 107), addToMap, startedAt, signal });
        } catch (error) {
          if (error.name === "AbortError" || signal?.aborted || (strict && !error.readWhole)) throw error;
          refusal = error;
        }
      }
      // The first refusal says more than "too many features" does.
      const load = async (read) => {
        try { return await read(); } catch (error) { throw refusal && error.name !== "AbortError" ? refusal : error; }
      };
      const h3 = operation === "hexbin" && hexbinMethod(options || {}) === "h3" ? await loadH3(documentRef) : null;
      const turf = await loadTurf(documentRef);
      const source = await load(readInput);
      const mask = readOverlay ? await load(readOverlay) : null;
      signal?.throwIfAborted();
      const { collection, summary, totals, binning, randomPoints } = runSpatialOperation(turf, operation, { input: source.collection, overlay: mask?.collection, options, h3, distanceUnit });
      const truncated = source.truncated || Boolean(mask?.truncated);
      const warnings = [...(source.warnings || []), ...(mask?.warnings || []), ...(refusal ? [t("spatial:note.whole", { defaultValue: "Read the layer from its start instead of searching near the overlay: {{reason}}", reason: refusal.message })] : [])];
      const notes = `${source.note || ""}${mask?.note || ""}${refusal && truncated ? ` ${warnings.at(-1)}` : ""}`;
      // Binned cells say whether they summarise every source feature, in the map and in exports.
      if (binning) for (const feature of collection.features) feature.properties.complete = !truncated;
      const name = `${String(output?.title || title || t("spatial:resultName", { defaultValue: "{{analysis}} of {{layer}}", analysis: named(definition.label), layer: source.title })).slice(0, 107)}${truncated ? ` ${t("spatial:resultIncomplete", { defaultValue: "(incomplete)" })}` : ""}`;
      let layer = null;
      let workingResult = null;
      let styled = "";
      if (addToMap && collection.features.length) {
        let added;
        if (mapController.working) {
          const parents = operation === "select" ? [lineageSource(input, readInput, source), lineageSource(overlay, readOverlay, mask)] : null;
          const lineage = parents ? selectLineage({ plan: PLANS.bounded, startedAt, input: parents[0], overlay: parents[1], candidateCount: source.collection.features.length, matchCount: collection.features.length, truncated, selected: readInput.snapshot?.scope === "selected" }) : undefined;
          const result = await mapController.working.fromCollection(collection, { title: name, operation, inputs: parents ? lineageRefs(...parents) : [input, overlay].map((value) => value?.layerId || value), complete: !truncated, warnings, lineage, signal });
          workingResult = result;
          layer = result.layer;
          added = { uid: layer.id };
        } else {
          const file = new File([JSON.stringify(collection)], `${name.replace(/[^\w -]+/g, "_")}.geojson`, { type: "application/geo+json" });
          added = await mapController.addLocalFile(file);
          await layers.update(added.uid, { title: name }).catch(() => {});
          layer = { id: added.uid, title: name };
        }
        if (binning) styled = await styleBins(added.uid, collection, binning).catch((error) => ` ${t("spatial:note.unstyled", { defaultValue: "The bins could not be styled ({{reason}}).", reason: error.message })}`);
        // Small dots, so thousands of them read as density rather than a blot.
        if (randomPoints) await layers.update(added.uid, { renderer: { type: "simple", color: "#b2182b", size: 3 } }).catch(() => {});
      }
      return {
        operation, featureCount: collection.features.length, truncated, layer, warnings,
        ...(workingResult ? { datasetId: workingResult.datasetId, crs: workingResult.crs, geometryType: workingResult.geometryType, completeness: workingResult.completeness } : {}), ...(totals ? { totals } : {}),
        ...(randomPoints ? { randomPoints } : {}),
        ...(binning ? { binning: { ...binning, complete: !truncated, source: source.title, where: source.where || null } } : {}),
        summary: `${truncated ? `${source.truncated ? incompleteNote(source, limit, area) : incompleteNote(mask, MAX_ANALYSIS_FEATURES, "layer")} ` : ""}${summary}${collection.features.length ? "" : ` ${t("spatial:done.empty", { defaultValue: "The result is empty." })}`}${styled}${notes}`,
        ...(addToMap ? {} : { collection }),
      };
    },
  });
}
