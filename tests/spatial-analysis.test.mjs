import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";
import { runSpatialOperation, SPATIAL_OPERATIONS, toFeatureCollection } from "../js/spatial-analysis.js";
import { DISTANCE_UNITS, distanceLimits, formatDistance, fromKilometers, startingDistance, toKilometers } from "../js/distance-units.js";
import { validateMapSpec } from "../js/map-spec.js";
import { analysisAlert } from "../js/spatial-analysis-panel.js";

const sandbox = {};
sandbox.globalThis = sandbox; sandbox.self = sandbox;
vm.runInNewContext(readFileSync(new URL("../js/vendor/turf-7.4.0.min.js", import.meta.url), "utf8"), sandbox);
const { turf } = sandbox;

const point = (x, y, properties = {}) => ({ type: "Feature", properties, geometry: { type: "Point", coordinates: [x, y] } });
const square = (x, y, size, properties = {}) => ({ type: "Feature", properties, geometry: { type: "Polygon", coordinates: [[[x, y], [x + size, y], [x + size, y + size], [x, y + size], [x, y]]] } });
const collection = (...features) => ({ type: "FeatureCollection", features });
const points = collection(point(0, 0, { name: "a" }), point(0.1, 0.1, { name: "b" }), point(5, 5, { name: "c" }), point(5.1, 4.9, { name: "d" }));
const polygons = collection(square(0, 0, 1, { zone: "x" }), square(4, 4, 2, { zone: "y" }));
const run = (id, input, extra = {}) => runSpatialOperation(turf, id, { input, ...extra });

test("every operation runs on suitable data", () => {
  for (const operation of SPATIAL_OPERATIONS) {
    const input = operation.id === "random-points" ? collection(square(0, 0, 1, { people: 20 })) : operation.input === "polygon" ? polygons : points;
    const overlay = operation.overlay === "polygon" ? collection(square(0.5, 0.5, 5)) : operation.overlay ? (operation.input === "point" ? collection(point(1, 1)) : points) : undefined;
    const options = operation.id === "kmeans" ? { clusters: 2 } : operation.id === "hexbin" ? { cellKm: 100 } : operation.id === "random-points" ? { field: "people" } : {};
    assert.ok(run(operation.id, input, { overlay, options }).collection.features.length > 0, operation.id);
  }
});

test("buffer, count, select and join give the right answers", () => {
  const area = turf.area(run("buffer", collection(point(0, 0)), { options: { distanceKm: 10 } }).collection) / 1e6;
  assert.ok(Math.abs(area - Math.PI * 100) < 10, `area ${area}`);
  const counted = run("count", polygons, { overlay: points }).collection.features.map((feature) => feature.properties.point_count);
  assert.deepEqual(counted, [2, 2]);
  assert.equal(run("select", points, { overlay: collection(polygons.features[0]) }).collection.features.length, 2);
  const joined = run("join", points, { overlay: polygons }).collection.features;
  assert.equal(joined[0].properties.zone, "x");
  assert.equal(joined[2].properties.zone, "y");
});

test("measure reports totals and clip and erase split a polygon", () => {
  const { totals } = run("measure", collection(square(0, 0, 1)));
  assert.ok(Math.abs(totals.areaKm2 - 12364) < 100, `${totals.areaKm2}`);
  const half = collection(square(0.5, -1, 3));
  const whole = turf.area(square(0, 0, 1));
  const clipped = turf.area(run("clip", collection(square(0, 0, 1)), { overlay: half }).collection);
  const erased = turf.area(run("erase", collection(square(0, 0, 1)), { overlay: half }).collection);
  assert.ok(Math.abs(clipped + erased - whole) / whole < 0.01);
});

test("a buffer across the 180 degree meridian stays one small shape", () => {
  const [feature] = run("buffer", collection(point(179.9, 0)), { options: { distanceKm: 200 } }).collection.features;
  const longitudes = feature.geometry.coordinates[0].map(([x]) => x);
  assert.ok(Math.max(...longitudes) - Math.min(...longitudes) < 5);
});

test("hexagon counts keep every point", () => {
  const { collection: result } = run("hexbin", points, { options: { cellKm: 300 } });
  assert.equal(result.features.reduce((sum, feature) => sum + feature.properties.point_count, 0), 4);
});

test("bad input is refused in plain language", () => {
  assert.throws(() => run("voronoi", polygons), /point features/);
  assert.throws(() => run("buffer", points, { options: { distanceKm: -1 } }), /between/);
  assert.throws(() => run("clip", polygons), /overlay/);
  assert.throws(() => run("hexbin", points, { options: { cellKm: 0.001 } }), /too many/);
  assert.throws(() => run("nope", points), /Unknown analysis/);
  assert.throws(() => toFeatureCollection("x"), /GeoJSON/);
});

test("map specs keep valid analysis steps and warn about the rest", () => {
  const { spec, issues } = validateMapSpec({ version: 1, layers: [{ url: "https://example.org/a.geojson" }], analysis: [
    { operation: "buffer", input: 0, options: { distanceKm: 5 } },
    { operation: "nope", input: 0 },
    { operation: "clip", input: 3 },
  ] });
  assert.equal(spec.analysis.length, 1);
  assert.equal(issues.filter((issue) => issue.path.startsWith("analysis")).length, 2);
});

test("distances convert between units, and back to the same kilometers", () => {
  assert.equal(toKilometers(5, "mi"), 8.04672);
  assert.equal(fromKilometers(1, "mi"), 0.621371);
  assert.equal(fromKilometers(12, "m"), 12000);
  assert.equal(fromKilometers(1.5, "km"), 1.5);
  for (const { id } of DISTANCE_UNITS) for (const typed of [0.5, 1, 12, 500, 1234.5]) assert.equal(fromKilometers(toKilometers(typed, id), id), typed, `${typed} ${id}`);
  assert.equal(startingDistance(1, "mi"), 0.6);
  assert.equal(startingDistance(10, "m"), 10000);
  assert.equal(formatDistance(20000, "ft"), "65,616,798 ft", "whole digits are not rounded away");
  assert.throws(() => toKilometers(1, "furlong"), /km, m, mi, ft/);
});

test("distance limits hold in every unit", () => {
  const options = SPATIAL_OPERATIONS.flatMap((operation) => operation.options.filter((option) => option.unit === "km").map((option) => [operation, option]));
  assert.deepEqual(options.map(([operation]) => operation.id), ["buffer", "dbscan", "hexbin"]);
  const [, buffer] = options[0];
  for (const { id } of DISTANCE_UNITS) {
    const { min, max } = distanceLimits(buffer, id);
    assert.ok(toKilometers(min, id) >= buffer.min && toKilometers(min, id) < buffer.min * 1.001, `smallest ${id}`);
    assert.ok(toKilometers(max, id) <= buffer.max && toKilometers(max, id) > buffer.max * 0.999, `largest ${id}`);
    run("buffer", points, { options: { distanceKm: toKilometers(min, id) }, distanceUnit: id });
  }
  assert.throws(() => run("buffer", points, { options: { distanceKm: toKilometers(30000, "mi") }, distanceUnit: "mi" }), /Distance must be between 0\.000621372 and 24,854\.8 mi\./);
  assert.throws(() => run("kmeans", points, { options: { clusters: 1 } }), /Clusters must be between 2 and 100\./);
});

test("results are described in the chosen unit and measured in kilometers", () => {
  const miles = run("buffer", points, { options: { distanceKm: toKilometers(5, "mi") }, distanceUnit: "mi" });
  assert.equal(miles.summary, "Buffered 4 features by 5 mi.");
  assert.deepEqual(miles.collection, run("buffer", points, { options: { distanceKm: 8.04672 } }).collection);
  assert.equal(run("buffer", points, { options: { distanceKm: 5 } }).summary, "Buffered 4 features by 5 km.");
  const bins = run("hexbin", points, { options: { cellKm: toKilometers(200, "mi") }, distanceUnit: "mi" });
  assert.match(bins.summary, /side 200 mi/);
  assert.equal(bins.collection.features[0].properties.cell_side_mi, 200);
  assert.equal(bins.collection.features[0].properties.cell_side_km, toKilometers(200, "mi"));
  assert.ok(!("cell_side_mi" in run("hexbin", points, { options: { cellKm: 300 } }).collection.features[0].properties));
});

test("a failed run shows a warning at the top, and cancelling does not", () => {
  const host = { innerHTML: "", scrolled: 0, scrollIntoView() { this.scrolled += 1; } };
  const alert = analysisAlert(host);
  let failure;
  try { run("hexbin", polygons); } catch (error) { failure = error; }
  assert.equal(alert.show("Hexagon binning", failure), true);
  assert.match(host.innerHTML, /<svg[^>]*aria-hidden="true"/);
  assert.match(host.innerHTML, /<strong>Hexagon binning could not run<\/strong><p>Hexagon binning needs point features\.<\/p>/);
  assert.equal(host.scrolled, 1);
  alert.clear();
  assert.equal(host.innerHTML, "");
  assert.equal(alert.show("Buffer", new DOMException("Stopped", "AbortError")), false);
  assert.equal(host.innerHTML, "");
  alert.show("Buffer", new Error("<img src=x>"));
  assert.ok(!host.innerHTML.includes("<img"));

  const panel = readFileSync(new URL("../js/spatial-analysis-panel.js", import.meta.url), "utf8");
  assert.match(panel, /<div class="workspace-tool spatial-analysis">\s*<div class="spatial-analysis__alert" data-analysis-alert role="alert"><\/div>/, "the warning comes first");
  const css = readFileSync(new URL("../css/app.css", import.meta.url), "utf8");
  assert.match(css, /\.dialog__content:has\(\.spatial-analysis__alert:not\(:empty\)\) \{[^}]*var\(--danger\)[^}]*box-shadow: inset/);
});
