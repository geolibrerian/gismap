// What selections and working layers must not break: maps shared before them, calls over the
// limits, detailed layers, local files, both engines' tables, and data already in the browser.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";
import { EventBus } from "../js/events.js";
import { ArcGISEngine } from "../js/engines/arcgis/arcgis-engine.js";
import { MaplibreEngine } from "../js/engines/maplibre/maplibre-engine.js";
import { requestArcGIS } from "../js/engines/maplibre/arcgis-service.js";
import { ProjectManager } from "../js/project.js";
import { WorkingStore } from "../js/data/working-store.js";
import { GeoJSONWriter } from "../js/data/output-writer.js";
import { intersectsBox } from "../js/data/box-intersects.js";
import { DATA_LIMITS, captureSource, openSource } from "../js/data/source-provider.js";
import { MAX_ANALYSIS_FEATURES, createSpatialAnalysisApi } from "../js/spatial-analysis.js";
import { VENTURA_HEXAGONS } from "../scripts/agent-recipes.mjs";

const sandbox = {};
sandbox.globalThis = sandbox; sandbox.self = sandbox;
for (const file of ["turf-7.4.0.min.js", "h3-js-4.5.0.umd.js"]) vm.runInNewContext(readFileSync(new URL(`../js/vendor/${file}`, import.meta.url), "utf8"), sandbox);
globalThis.turf = sandbox.turf;
globalThis.h3 = sandbox.h3;

const point = (x, y, properties = {}) => ({ type: "Feature", properties, geometry: { type: "Point", coordinates: [x, y] } });
const square = (x, y, size, properties = {}) => ({ type: "Feature", properties, geometry: { type: "Polygon", coordinates: [[[x, y], [x + size, y], [x + size, y + size], [x, y + size], [x, y]]] } });
const file = (features, name = "data.geojson") => new File([JSON.stringify({ type: "FeatureCollection", features })], name, { type: "application/geo+json" });
const collect = async (source, options) => { const features = []; for await (const page of source.readPages(options)) features.push(...page.features); return features; };

/** The app's own pieces on a stand-in map: the MapLibre engine, the working store and the analysis API. */
function app(view = [0, 0, 1, 1]) {
  const events = new EventBus();
  const engine = new MaplibreEngine(events);
  engine.map = {
    addSource() {}, removeSource() {}, removeLayer() {}, getSource: () => ({ setData() {} }), isStyleLoaded: () => true, addLayer() {}, getLayer: () => null, setFilter() {}, setLayoutProperty() {}, setPaintProperty() {}, setLayerZoomRange() {},
    getBounds: () => ({ getWest: () => view[0], getSouth: () => view[1], getEast: () => view[2], getNorth: () => view[3] }), getZoom: () => 3,
  };
  const map = { getEngineId: () => "maplibre" };
  for (const name of ["addService", "addLocalFile", "getLayer", "getLayers", "getQueryableLayer", "getLayerConfig", "getLocalAsset", "setTitle", "removeLayer", "loadLayer", "heldFeatures", "getViewExtent", "queryFeatures", "queryFeatureCount", "queryObjectIds", "setDefinitionExpression"]) map[name] = engine[name].bind(engine);
  map.working = new WorkingStore(map, events);
  const layers = { get: (id) => { const layer = engine.getLayer(id); return { id: layer.uid, title: layer.title, where: layer.where }; }, update: async () => {} };
  return { map, engine, analysis: createSpatialAnalysisApi({ mapController: map, layers }) };
}

/** A FeatureServer layer answering counts, pages and object IDs from `features` (GeoJSON with an OID). */
function serve(context, features, { geometryType = "esriGeometryPolygon", maxRecordCount = 2000, fail = () => false } = {}) {
  const requests = [];
  const realFetch = globalThis.fetch;
  context.after(() => { globalThis.fetch = realFetch; });
  globalThis.fetch = async (url, options = {}) => {
    const { pathname, searchParams } = new URL(url);
    const query = Object.fromEntries(options.body ? new URLSearchParams(options.body) : searchParams);
    if (!pathname.endsWith("/query")) return Response.json({ type: "Feature Layer", name: "Blocks", geometryType, objectIdField: "OID", fields: [{ name: "OID", type: "esriFieldTypeOID" }], maxRecordCount, advancedQueryCapabilities: { supportsPagination: true } });
    requests.push(query);
    if (query.returnCountOnly) return Response.json({ count: features.length });
    if (fail(query)) return Response.json({ error: { code: 500, message: "Unable to complete operation." } });
    const start = Number(query.resultOffset || 0);
    const page = features.slice(start, start + Number(query.resultRecordCount));
    const exceededTransferLimit = start + page.length < features.length;
    if (query.f === "geojson") return Response.json({ type: "FeatureCollection", features: page, properties: { exceededTransferLimit } });
    const attributes = (feature) => (query.outFields === "*" ? feature.properties : { OID: feature.properties.OID });
    return Response.json({ exceededTransferLimit, spatialReference: { wkid: 4326 }, features: page.map((feature) => ({ attributes: attributes(feature), geometry: feature.geometry.type === "Point" ? { x: feature.geometry.coordinates[0], y: feature.geometry.coordinates[1] } : { rings: feature.geometry.coordinates } })) });
  };
  return requests;
}
const SERVICE = "https://example.test/arcgis/rest/services/Blocks/FeatureServer/0";
// What the source reader asks for; the map's own load asks for f=geojson.
const sourcePages = (requests) => requests.filter((query) => query.f === "json" && query.outFields);

test("the published Ventura County hexagon example runs both its steps at its real size", async (context) => {
  // 7,843 blocks holding 844,640 people: 42,232 dots, more than a working layer may be extracted with.
  const blocks = Array.from({ length: 7843 }, (_, index) => square(-119.4 + (index % 100) * 0.006, 34 + Math.floor(index / 100) * 0.005, 0.004, { OID: index + 1, P0010001: index < 5437 ? 100 : 125 }));
  const requests = serve(context, blocks);
  const { map, analysis } = app();
  const added = await map.addService({ url: SERVICE, serviceType: "feature", title: "Blocks" });
  const [dotsStep, hexStep] = VENTURA_HEXAGONS.analysis;
  const dots = await analysis.run(dotsStep.operation, { ...dotsStep, input: added.uid });
  assert.ok(dots.featureCount > DATA_LIMITS.workingRows, `${dots.featureCount} dots`);
  assert.equal(dots.truncated, false);
  assert.ok(sourcePages(requests).every((query) => query.outFields === "OID" && !query.maxAllowableOffset), "full outlines, without fetching the attributes again");
  const cells = await analysis.run(hexStep.operation, { ...hexStep, input: dots.layer.id });
  assert.equal(cells.truncated, false);
  assert.equal(map.getLayers().length, 3);
  const saved = JSON.parse(await map.getLocalAsset(cells.layer.id).text());
  assert.equal(saved.features.reduce((sum, cell) => sum + cell.properties[cells.binning.styleField], 0), dots.featureCount * 20, "every dot's people are in a cell");
});

test("results are not refused for earlier results' size, and two can finish at once", async () => {
  const { map } = app();
  const collection = { features: Array.from({ length: DATA_LIMITS.workingRows + 1 }, (_, index) => point(index / 1e4, 0)) };
  const results = await Promise.all([map.working.fromCollection(collection, { title: "A" }), map.working.fromCollection(collection, { title: "B" })]);
  assert.deepEqual(results.map((result) => result.featureCount), [20001, 20001]);
});

test("over the feature limit, analysis returns a labelled part and what is made from it stays incomplete", async () => {
  const { map, analysis } = app();
  const layer = await map.addLocalFile(file(Array.from({ length: MAX_ANALYSIS_FEATURES + 500 }, (_, index) => point((index % 200) / 200, Math.floor(index / 200) / 200, { n: index }))));
  const part = await analysis.run("centroid", { input: layer.uid });
  assert.deepEqual([part.truncated, part.featureCount, part.completeness], [true, MAX_ANALYSIS_FEATURES, "partial"]);
  assert.match(part.layer.title, /\(incomplete\)$/);
  assert.match(part.summary, /^Incomplete: used the first 20,000 of 20,500 features/);
  const hull = await analysis.run("convex-hull", { input: part.layer.id });
  assert.equal(hull.truncated, true, "a result of a partial result is partial");
  assert.match(hull.summary, /^Incomplete: .* was itself made from part of its data/);
  const copy = await map.working.extract({ input: hull.layer.id });
  assert.equal(copy.complete, false);
  // Naming an output asks for all of the data, unless a part is allowed.
  await assert.rejects(analysis.run("centroid", { input: layer.uid, output: { kind: "temporary", title: "Centres" } }), /limited to 20,000/);
  await assert.rejects(analysis.run("envelope", { input: part.layer.id, output: { title: "Box" } }), /is incomplete/);
  assert.equal((await analysis.run("envelope", { input: layer.uid, output: { title: "Box", allowIncomplete: true } })).truncated, true);
});

test("a service that cannot give its full detail is analyzed from the map's copy, and the result says so", async (context) => {
  serve(context, Array.from({ length: 30 }, (_, index) => square(index, 0, 0.5, { OID: index + 1 })), { fail: (query) => query.f === "json" && query.outFields });
  const { map, analysis } = app();
  const layer = await map.addService({ url: SERVICE, serviceType: "feature", title: "Blocks" });
  const result = await analysis.run("centroid", { input: layer.uid });
  assert.deepEqual([result.featureCount, result.truncated], [30, false]);
  assert.match(result.summary, /Read from the map's copy of Blocks, whose outlines may be simplified/);
  assert.equal(result.warnings.length, 1);
  await assert.rejects(analysis.run("centroid", { input: layer.uid, output: { title: "Centres" } }), /Unable to complete/);
});

test("pages too large for the budget are asked for again in smaller ones, down to one feature", async () => {
  const asked = [];
  const weight = (index) => (index < 40 ? 3 : 1); // The first features are the most detailed.
  const layer = { uid: "fires", title: "Fires", url: SERVICE, objectIdField: "OID", queryable: true };
  const map = { getQueryableLayer: () => layer, getLayerConfig: () => ({}) };
  const open = (budget) => openSource(map, captureSource(map, { uid: "fires" }), {
    describe: async () => ({ objectIdField: "OID", geometryType: "polygon", maxRecordCount: 2000, paginated: true, json: {} }),
    request: async (_url, query, options) => {
      if (query.returnCountOnly) return { count: 900 };
      const ids = Array.from({ length: Math.min(query.resultRecordCount, 900 - query.resultOffset) }, (_, index) => query.resultOffset + index);
      asked.push(ids.length);
      const size = ids.reduce((sum, index) => sum + weight(index), 0);
      if (size > budget) throw Object.assign(new Error("A service page exceeds the memory budget."), { code: "RESPONSE_TOO_LARGE" });
      options.onBytes?.((size / budget) * DATA_LIMITS.pageBytes);
      return { features: ids.map((index) => ({ attributes: { OID: index + 1 }, geometry: { rings: square(index, 0, 0.5).geometry.coordinates } })) };
    },
  });
  const features = await collect(await open(50));
  assert.deepEqual(features.map((feature) => feature.id), Array.from({ length: 900 }, (_, index) => index + 1), "every feature once, in order");
  assert.ok(asked[0] === DATA_LIMITS.outlineRows && Math.min(...asked) < 20, "starts large and shrinks");
  assert.ok(Math.max(...asked.slice(-5, -1)) > Math.min(...asked), "and grows again where features are lighter");
  asked.length = 0;
  await assert.rejects(collect(await open(2)), /memory budget/);
  assert.equal(Math.min(...asked), 1, "a single feature over the budget is refused, not retried for ever");
});

test("a service's pages are read side by side, kept in order, filled in when cut short, and stopped together", async () => {
  const layer = { uid: "roads", title: "Roads", url: SERVICE, objectIdField: "OID", queryable: true };
  const map = { getQueryableLayer: () => layer, getLayerConfig: () => ({}) };
  let open = 0;
  let most = 0;
  let aborted = 0;
  const source = () => openSource(map, captureSource(map, { uid: "roads" }), {
    describe: async () => ({ objectIdField: "OID", geometryType: "point", maxRecordCount: 100, paginated: true, json: {} }),
    request: async (_url, query, { signal }) => {
      if (query.returnCountOnly) return { count: 1000 };
      most = Math.max(most, open += 1);
      // Later pages answer first, and every page of more than 10 comes back 10 short.
      try {
        await new Promise((resolve, reject) => {
          setTimeout(resolve, query.resultOffset % 400 ? 2 : 12);
          signal.addEventListener("abort", () => { aborted += 1; reject(signal.reason); }, { once: true });
        });
      } finally { open -= 1; }
      const length = query.resultRecordCount > 10 ? query.resultRecordCount - 10 : query.resultRecordCount;
      return { features: Array.from({ length }, (_, index) => ({ attributes: { OID: query.resultOffset + index + 1 }, geometry: { x: 0, y: 0 } })) };
    },
  });
  const features = await collect(await source());
  assert.deepEqual(features.map((feature) => feature.id), Array.from({ length: 1000 }, (_, index) => index + 1));
  assert.equal(most, DATA_LIMITS.readAhead);
  for await (const page of (await source()).readPages()) { assert.equal(page.features[0].id, 1); break; }
  assert.ok(aborted >= 1, "a reader that stops cancels the pages requested ahead");
});

test("the size limit on a service's answer is recognisable, and its size is reported", async () => {
  const options = (maxResponseBytes, onBytes) => ({ maxResponseBytes, onBytes, fetchImpl: async () => new Response(JSON.stringify({ features: ["x".repeat(100)] })) });
  await assert.rejects(requestArcGIS(`${SERVICE}/query`, {}, options(10)), { code: "RESPONSE_TOO_LARGE" });
  let bytes = 0;
  await requestArcGIS(`${SERVICE}/query`, {}, options(1000, (value) => { bytes = value; }));
  assert.equal(bytes, 117);
});

test("a GeoJSON file may be far larger than a layer read back into the map", async () => {
  const detailed = { ...point(0, 0), properties: { note: "x".repeat(9 * 1024 * 1024) } };
  const layer = new GeoJSONWriter();
  assert.throws(() => layer.write(Array(4).fill(detailed)), /32 MiB/);
  const saved = globalThis.self;
  const messages = [];
  let receive;
  globalThis.self = { addEventListener: (_type, listener) => { receive = listener; }, postMessage: (message) => messages.push(message) };
  try {
    await import("../js/export/export-worker.js?test=working-regressions");
    receive({ data: { type: "start", id: "fires", format: "geojson" } });
    for (let page = 0; page < 5; page += 1) receive({ data: { type: "batch", id: "fires", features: [detailed] } });
    receive({ data: { type: "finish", id: "fires" } });
  } finally { globalThis.self = saved; }
  assert.equal(messages.at(-1).type, "complete");
  assert.ok(messages.at(-1).blob.size > 45 * 1024 * 1024);
});

test("binning and copying in the map view work on a local file, by the shapes and not their boxes", async () => {
  const { map, analysis } = app([0, 0, 1, 1]);
  const points = await map.addLocalFile(file([point(0.2, 0.2), point(0.8, 0.8), point(3, 3)]));
  const bins = await analysis.run("hexbin", { input: points.uid, options: { cellKm: 20, area: "view" } });
  assert.equal(bins.binning.complete, true);
  const cells = JSON.parse(await map.getLocalAsset(bins.layer.id).text());
  assert.equal(cells.features.reduce((sum, cell) => sum + cell.properties[bins.binning.styleField], 0), 2);
  // An L around the view: its box covers the view, its shape does not touch it.
  const around = { type: "Feature", properties: { name: "around" }, geometry: { type: "Polygon", coordinates: [[[-1, -1], [3, -1], [3, 3], [2, 3], [2, -0.5], [-1, -0.5], [-1, -1]]] } };
  const crossing = { type: "Feature", properties: { name: "crossing" }, geometry: { type: "LineString", coordinates: [[-5, 0.5], [5, 0.5]] } };
  const shapes = await map.addLocalFile(file([around, crossing, square(-9, -9, 20, { name: "holds the view" })]));
  const copy = await map.working.extract({ input: shapes.uid, scope: "extent" });
  const kept = JSON.parse(await map.getLocalAsset(copy.layer.id).text()).features;
  assert.deepEqual(kept.map((feature) => feature.properties.name), ["crossing", "holds the view"]);
  assert.deepEqual(kept[0].geometry, crossing.geometry, "whole, not clipped");
});

test("the box test handles holes, corners and multi-part shapes", () => {
  const box = [0, 0, 1, 1];
  const ring = (x, y, size) => square(x, y, size).geometry.coordinates[0];
  assert.equal(intersectsBox({ type: "Polygon", coordinates: [ring(-5, -5, 10)] }, box), true);
  assert.equal(intersectsBox({ type: "Polygon", coordinates: [ring(-5, -5, 10), ring(-1, -1, 3)] }, box), false, "the box is inside the hole");
  assert.equal(intersectsBox({ type: "MultiPolygon", coordinates: [[ring(7, 7, 1)], [ring(0.4, 0.4, 0.1)]] }, box), true);
  assert.equal(intersectsBox({ type: "LineString", coordinates: [[-1, 1.5], [1.5, -1]] }, box), true);
  assert.equal(intersectsBox({ type: "LineString", coordinates: [[1.2, 3], [3, 1.2]] }, box), false);
  assert.equal(intersectsBox({ type: "MultiPoint", coordinates: [[4, 4], [1, 1]] }, box), true);
  assert.equal(intersectsBox(null, box), false);
});

test("the ArcGIS engine zooms to GeoJSON geometry, which table rows carry", async () => {
  const engine = new ArcGISEngine({ publish() {} });
  const converted = [];
  engine.modules.geometryJsonUtils = { fromJSON: (json) => { converted.push(json); return { type: json.rings ? "polygon" : "point", extent: { clone() { return this; }, expand: () => "extent" } }; } };
  const moves = [];
  engine.view = { goTo: async (target) => { moves.push(target); } };
  await engine.setView({ geometry: point(-122, 37).geometry, fit: "feature" });
  await engine.setView({ geometry: square(0, 0, 1).geometry, fit: "feature" });
  await engine.goToFeature({ geometry: { type: "MultiPolygon", coordinates: [square(0, 0, 1).geometry.coordinates, square(5, 5, 1).geometry.coordinates] } });
  assert.deepEqual(converted[0], { x: -122, y: 37, spatialReference: { wkid: 4326 } });
  assert.deepEqual(converted[1], { rings: square(0, 0, 1).geometry.coordinates, spatialReference: { wkid: 4326 } });
  assert.equal(converted[2].rings.length, 2);
  assert.deepEqual(moves.map((move) => move.zoom ?? move.target), [15, "extent", "extent"]);
});

test("keeping the current project when an import would replace temporary layers is not an error", async () => {
  const map = { working: { confirmReplace: () => false }, clearOperationalLayers: () => { throw new Error("The map must not be cleared."); } };
  const manager = new ProjectManager(new EventBus(), map);
  const project = new File([JSON.stringify({ version: 1, name: "Other", layers: [] })], "other.gis");
  assert.equal(await manager.importFile(project), null);
  const { UIController } = await import("../js/ui.js");
  const shown = [];
  await UIController.prototype.importProjectFile.call({ projectManager: manager, toast: (message) => shown.push(message), error: (message) => shown.push(message) }, project);
  assert.deepEqual(shown, []);
  // A Smart image takes a second, private path to the same call.
  assert.doesNotMatch(readFileSync(new URL("../js/ui.js", import.meta.url), "utf8"), /const \{[^}]*\} = await this\.projectManager\.(?:importFile|load|loadSaved|create)\(/);
});

test("analysis reuses points the browser already holds in full, and only those", async (context) => {
  const poles = Array.from({ length: 4186 }, (_, index) => point(index / 5000, 0.5, { OID: index + 1, KIND: index % 2 ? "A" : "B" }));
  const requests = serve(context, poles, { geometryType: "esriGeometryPoint" });
  const { map, analysis } = app();
  const layer = await map.addService({ url: SERVICE, serviceType: "feature", title: "Poles" });
  await map.loadLayer(layer.uid);
  requests.length = 0;
  const all = await analysis.run("envelope", { input: layer.uid });
  assert.match(all.summary, /4186 features/);
  map.setDefinitionExpression(layer.uid, "KIND = 'A'");
  assert.match((await analysis.run("envelope", { input: layer.uid })).summary, /2093 features/, "under the layer's filter");
  assert.equal(sourcePages(requests).length, 0, "nothing is downloaded again");
  // A copy the service cut down to another filter cannot answer.
  const stale = { ...map, heldFeatures: async () => ({ features: [], generalized: false, where: "KIND = 'B'" }) };
  const source = await openSource(stale, captureSource(map, { uid: layer.uid }), { held: true });
  assert.equal((await source.page({ num: 5 })).features.length, 5);
  assert.equal(sourcePages(requests).length, 1);
});

test("a load that failed part way is never offered as the whole layer", async (context) => {
  serve(context, [1, 2, 3].map((id) => point(id, 0, { OID: id })), { geometryType: "esriGeometryPoint", maxRecordCount: 1, fail: (query) => Number(query.resultOffset) > 1 });
  const { map } = app();
  const layer = await map.addService({ url: SERVICE, serviceType: "feature" });
  await assert.rejects(map.loadLayer(layer.uid), /Unable to complete/);
  assert.equal(await map.heldFeatures(layer.uid), null);
  assert.equal(await map.heldFeatures((await map.addLocalFile(file([point(0, 0)]))).uid), null, "a local file is read as it is");
});

test("a source that cannot page still fills a table page, by ID", async () => {
  const layer = { uid: "old", title: "Old server", url: SERVICE, objectIdField: "OID", queryable: true };
  const map = { getQueryableLayer: () => layer, getLayerConfig: () => ({}) };
  let lists = 0;
  const source = await openSource(map, captureSource(map, { uid: "old" }), {
    describe: async () => ({ objectIdField: "OID", geometryType: "point", maxRecordCount: 1000, paginated: false, json: {} }),
    request: async (_url, query) => {
      if (query.returnCountOnly) return { count: 60 };
      if (query.returnIdsOnly) { lists += 1; return { objectIds: Array.from({ length: 60 }, (_, index) => index + 1) }; }
      return { features: query.objectIds.split(",").map((id) => ({ attributes: { OID: Number(id) } })) };
    },
  });
  assert.deepEqual((await source.page({ start: 50, num: 25, returnGeometry: false })).features.map((feature) => feature.id), [51, 52, 53, 54, 55, 56, 57, 58, 59, 60]);
  await source.page({ start: 0, num: 25 });
  assert.equal(lists, 1, "the ID list is read once");
});
