// The MapLibre preview engine: its pure helpers (where clauses, GeoJSON,
// basemaps, the engine choice) and the engine itself over a stand-in map.
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { compileWhere } from "../js/engines/maplibre/where.js";
import { OBJECT_ID_FIELD, boundsOf, geometryTypeOf, inferFields, normalizeFeatures, representativePoint } from "../js/engines/maplibre/geojson.js";
import { openBasemapFor } from "../js/engines/maplibre/basemaps.js";
import { MAPLIBRE_CAPABILITIES, MaplibreEngine, measurementArea } from "../js/engines/maplibre/maplibre-engine.js";
import { legendForLayer } from "../js/engines/maplibre/legend.js";
import { HILLSHADE_LAYER_ID, HILLSHADE_SOURCE_ID, TERRAIN_SOURCE_ID, TERRAIN_TILEJSON, hillshadeLayer, maplibreGround, terrainSource } from "../js/engines/maplibre/terrain.js";
import { chooseEngine, saveEngine, savedEngine } from "../js/engine-preference.js";
import { ENGINE_METHODS } from "../js/engines/engine-interface.js";
import { getEngineDefinition, listEngines } from "../js/engines/engine-registry.js";
import { MapController } from "../js/map-controller.js";

test("where clauses run against GeoJSON properties as services would run them", () => {
  const rows = [
    { NAME: "Fenway Park", STATE: "MA", CAPACITY: 37755, OPENED: 1912 },
    { NAME: "Wrigley Field", STATE: "IL", CAPACITY: 41649, OPENED: 1914 },
    { NAME: "Oracle Park", STATE: "CA", CAPACITY: 41915, OPENED: 2000 },
    { NAME: "Petco Park", STATE: "CA", CAPACITY: null, OPENED: 2004 },
  ];
  const names = (where) => rows.filter(compileWhere(where)).map((row) => row.NAME);
  assert.equal(names("").length, 4);
  assert.equal(names("1=1").length, 4);
  assert.deepEqual(names("STATE = 'CA'"), ["Oracle Park", "Petco Park"]);
  assert.deepEqual(names("state = 'CA' AND capacity > 40000"), ["Oracle Park"], "field names match case-insensitively");
  assert.deepEqual(names("(STATE = 'MA' OR STATE = 'IL') AND NOT OPENED < 1913"), ["Wrigley Field"]);
  assert.deepEqual(names("NAME LIKE '%park'"), ["Fenway Park", "Oracle Park", "Petco Park"]);
  assert.deepEqual(names("STATE IN ('MA', 'IL')"), ["Fenway Park", "Wrigley Field"]);
  assert.deepEqual(names("STATE NOT IN ('MA', 'IL')"), ["Oracle Park", "Petco Park"]);
  assert.deepEqual(names("CAPACITY IS NULL"), ["Petco Park"]);
  assert.deepEqual(names("CAPACITY BETWEEN 40000 AND 42000"), ["Wrigley Field", "Oracle Park"]);
  assert.deepEqual(names("CAPACITY <> 37755"), ["Wrigley Field", "Oracle Park"], "null never compares equal or unequal");
  assert.deepEqual(names("\"NAME\" = 'O''Malley'"), [], "quoted names and doubled quotes");
  assert.deepEqual(names("UPPER(NAME) = 'PETCO PARK'"), ["Petco Park"]);
  assert.deepEqual(names("OPENED > -1"), names("1=1"));
  for (const bad of ["STATE = ", "STATE = 'CA", "STATE ~ 'CA'", "STATE = 'CA' ORDER"]) {
    assert.throws(() => compileWhere(bad), (error) => error.code === "INVALID_SPEC", bad);
  }
});

test("GeoJSON features get object IDs, fields, a geometry type, bounds and representative points", () => {
  const features = normalizeFeatures({ type: "FeatureCollection", features: [
    { type: "Feature", geometry: { type: "Polygon", coordinates: [[[0, 0], [4, 0], [4, 2], [0, 2], [0, 0]]] }, properties: { NAME: "A", POP: 10 } },
    { type: "Feature", geometry: { type: "Polygon", coordinates: [[[10, 10], [12, 10], [12, 12], [10, 12], [10, 10]]] }, properties: { NAME: "B", POP: 2.5, NOTE: null } },
  ] });
  assert.deepEqual(features.map((feature) => [feature.id, feature.properties[OBJECT_ID_FIELD]]), [[1, 1], [2, 2]]);
  assert.deepEqual(inferFields(features).map((field) => [field.name, field.type]), [[OBJECT_ID_FIELD, "oid"], ["NAME", "string"], ["POP", "double"], ["NOTE", "string"]]);
  assert.equal(geometryTypeOf(features), "polygon");
  assert.deepEqual(boundsOf(features.map((feature) => feature.geometry)), [0, 0, 12, 12]);
  assert.deepEqual(representativePoint(features[0].geometry), { longitude: 2, latitude: 1 });
  assert.deepEqual(representativePoint({ type: "Point", coordinates: [-71.1, 42.3] }), { longitude: -71.1, latitude: 42.3 });
  assert.deepEqual(boundsOf({ x: 5, y: 6, spatialReference: { wkid: 4326 } }), [5, 6, 5, 6], "ArcGIS JSON points are read too");
  assert.equal(normalizeFeatures({ type: "Point", coordinates: [1, 2] }).length, 1);
  assert.throws(() => normalizeFeatures({ hello: "world" }), /not GeoJSON/);
});

test("GIS Map basemap ids open on key-free OpenFreeMap styles", () => {
  assert.equal(openBasemapFor("topo-3d").key, "liberty");
  assert.equal(openBasemapFor("dark-gray-vector").key, "dark");
  assert.equal(openBasemapFor("gray-vector").key, "positron");
  assert.equal(openBasemapFor("streets-vector").key, "bright");
  assert.deepEqual([openBasemapFor("satellite").key, openBasemapFor("satellite").approximate], ["liberty", true]);
  assert.match(openBasemapFor("topo-3d").style, /^https:\/\/tiles\.openfreemap\.org\/styles\//);
});

test("MapLibre is the default; ?engine= picks an engine for one visit and settings save one", () => {
  const store = new Map();
  const storage = { getItem: (key) => store.get(key) ?? null, setItem: (key, value) => store.set(key, value), removeItem: (key) => store.delete(key) };
  const available = ["arcgis", "maplibre"];
  assert.equal(chooseEngine({ search: "", storage, available }), "maplibre");
  assert.equal(chooseEngine({ search: "?engine=maplibre", storage, available }), "maplibre");
  assert.equal(chooseEngine({ search: "?engine=leaflet", storage, available }), "maplibre", "unknown engines are ignored");
  saveEngine(storage, "arcgis");
  assert.equal(savedEngine(storage, available), "arcgis");
  assert.equal(chooseEngine({ search: "?engine=maplibre", storage, available }), "maplibre", "the link wins over the saved choice");
  saveEngine(storage, "maplibre");
  assert.equal(store.size, 0, "the default is stored as no choice");
  const throwing = { getItem() { throw new Error("blocked"); }, setItem() { throw new Error("blocked"); } };
  assert.equal(chooseEngine({ search: "", storage: throwing, available }), "maplibre");
  assert.doesNotThrow(() => saveEngine(throwing, "arcgis"));
});

test("the MapLibre engine is registered lazily and implements the renderer contract", async () => {
  assert.deepEqual(listEngines().map((engine) => engine.id), ["arcgis", "maplibre"]);
  assert.deepEqual(getEngineDefinition("maplibre").capabilities, [...MAPLIBRE_CAPABILITIES], "the registry advertises what the engine has");
  for (const name of ENGINE_METHODS) assert.equal(typeof MaplibreEngine.prototype[name], "function", `MaplibreEngine.${name}`);
  const [registry, engine, app] = await Promise.all(["js/engines/engine-registry.js", "js/engines/maplibre/maplibre-engine.js", "js/app.js"].map((file) => readFile(new URL(`../${file}`, import.meta.url), "utf8")));
  assert.match(registry, /id: "maplibre"[\s\S]*?await import\("\.\/maplibre\/maplibre-engine\.js/, "loaded only when chosen");
  assert.doesNotMatch(engine, /@arcgis|\$arcgis/);
  assert.match(app, /initialize\(\{ runtime: engineId === "arcgis" \}\)/, "MapLibre maps do not download the ArcGIS runtime for sign-ins");
});

/** A stand-in for maplibregl.Map with just what the engine calls. */
function fakeMap() {
  const sources = new Map();
  const layers = new Map();
  const listeners = new Map();
  let camera = { center: { lng: -98.5, lat: 39.5 }, zoom: 3, bearing: 0, pitch: 0 };
  let terrain = null;
  let sky = null;
  const canvas = { style: { cursor: "" } };
  return {
    sources, layers,
    getCanvas: () => canvas,
    on(type, listener) { listeners.set(type, listener); },
    emit(type, event) { listeners.get(type)?.(event); },
    dragPan: { enable() {}, disable() {} },
    addSource: (id, spec) => sources.set(id, { ...spec, setData(data) { this.data = data; } }),
    getSource: (id) => sources.get(id),
    removeSource: (id) => sources.delete(id),
    addLayer: (spec, before) => layers.set(spec.id, { ...structuredClone(spec), ...(before ? { before } : {}) }),
    getLayer: (id) => layers.get(id),
    removeLayer: (id) => layers.delete(id),
    setFilter: (id, filter) => { layers.get(id).filter = filter; },
    setLayoutProperty: (id, name, value) => { (layers.get(id).layout ??= {})[name] = value; },
    setPaintProperty: (id, name, value) => { layers.get(id).paint[name] = value; },
    getPaintProperty: (id, name) => layers.get(id)?.paint?.[name],
    setTerrain: (value) => { terrain = value; },
    getTerrain: () => terrain,
    setSky: (value) => { sky = value; },
    getSky: () => sky,
    getStyle: () => ({ layers: [...layers.values()] }),
    isStyleLoaded: () => true,
    setStyle() {
      // MapLibre removes terrain sources and layers while replacing a style.
      terrain = null;
      sky = null;
      sources.clear();
      layers.clear();
      const listener = listeners.get("style.load");
      listeners.delete("style.load");
      listener?.();
    },
    getBounds: () => ({ getWest: () => -10, getSouth: () => -10, getEast: () => 10, getNorth: () => 10 }),
    getCenter: () => camera.center,
    getZoom: () => camera.zoom,
    getBearing: () => camera.bearing,
    getPitch: () => camera.pitch,
    jumpTo(options) { camera = { center: options.center ? { lng: options.center[0], lat: options.center[1] } : camera.center, zoom: options.zoom ?? camera.zoom, bearing: options.bearing ?? camera.bearing, pitch: options.pitch ?? camera.pitch }; },
    once(type, listener) { if (type === "load") queueMicrotask(listener); else listeners.set(type, listener); },
    loaded: () => true,
  };
}

test("MapLibre drawing creates visible terrain-draped graphics and exports them", async () => {
  const map = fakeMap();
  const oldMaplibre = globalThis.maplibregl;
  const oldFetch = globalThis.fetch;
  globalThis.maplibregl = { Map: function () { return map; } };
  globalThis.fetch = async () => ({ ok: true, json: async () => ({ version: 8, sources: {}, layers: [] }) });
  const published = [];
  try {
    const engine = new MaplibreEngine({ publish: (topic, payload) => published.push([topic, payload]) });
    await engine.initialize();
    const click = (lng, lat) => map.emit("click", { lngLat: { lng, lat }, point: { x: 0, y: 0 } });
    engine.draw("point");
    assert.equal(map.getCanvas().style.cursor, "crosshair");
    click(1, 2);
    assert.equal(map.getCanvas().style.cursor, "", "the cursor is restored when drawing finishes");
    engine.draw("polyline");
    click(0, 0); click(1, 1);
    assert.equal(map.getSource("gismap-drawings").data.features.length, 4, "vertices and the in-progress line are visible before completion");
    map.emit("dblclick", { preventDefault() {} });
    engine.draw("polygon");
    click(0, 0); click(2, 0); click(2, 2);
    map.emit("dblclick", { preventDefault() {} });
    engine.draw("rectangle");
    assert.equal(map.getCanvas().style.cursor, "crosshair");
    map.emit("mousedown", { lngLat: { lng: 0, lat: 0 } });
    map.emit("mouseup", { lngLat: { lng: 1, lat: 1 } });
    assert.equal(map.getCanvas().style.cursor, "");
    assert.equal(engine.hasDrawings(), true);
    assert.equal(map.getSource("gismap-drawings").data.features.length, 4);
    assert.deepEqual([...map.layers.keys()].filter((id) => id.startsWith("gismap-drawings")), ["gismap-drawings-fill", "gismap-drawings-line", "gismap-drawings-point"]);
    for (const id of ["gismap-drawings-fill", "gismap-drawings-line", "gismap-drawings-point"]) {
      assert.ok(!Object.keys(map.getLayer(id).paint).some((key) => key.endsWith("z-offset")));
    }
    assert.deepEqual(engine.getDrawGraphicsForExport().map(({ geometry }) => geometry.type), ["Point", "LineString", "Polygon", "Polygon"]);
    assert.equal(engine.getDrawGraphicsForExport()[0].attributes.drawing_id, 1);
    assert.equal(published.filter(([topic]) => topic === "draw:complete").length, 4);
    map.getCanvas().style.cursor = "pointer";
    engine.draw("polygon");
    engine.draw("polyline");
    assert.equal(map.getCanvas().style.cursor, "crosshair", "switching tools keeps the crosshair");
    engine.clearDrawings();
    assert.equal(map.getCanvas().style.cursor, "pointer", "clearing restores the previous cursor");
    assert.equal(engine.hasDrawings(), false);
    assert.equal(map.getSource("gismap-drawings").data.features.length, 0);
  } finally {
    globalThis.maplibregl = oldMaplibre;
    globalThis.fetch = oldFetch;
  }
});

test("MapLibre measures distance, clears, and restores the cursor on close", async () => {
  const map = fakeMap();
  const handlers = {};
  const output = { textContent: "" };
  const instructions = { textContent: "" };
  const panel = { setAttribute() {}, remove() { this.removed = true; }, querySelector(selector) { return selector === "output" ? output : selector === "[data-measure-instructions]" ? instructions : { addEventListener(_type, fn) { handlers[selector] = fn; } }; } };
  const host = { replaceChildren(node) { this.child = node; } };
  const previous = { document: globalThis.document, maplibregl: globalThis.maplibregl, fetch: globalThis.fetch };
  globalThis.document = { createElement: () => panel, querySelector: () => host };
  globalThis.maplibregl = { Map: function () { return map; } };
  globalThis.fetch = async () => ({ ok: true, json: async () => ({ version: 8, sources: {}, layers: [] }) });
  try {
    const engine = new MaplibreEngine({ publish() {} });
    await engine.initialize();
    assert.equal(engine.toggleWidget("measurement"), true);
    assert.equal(host.child, panel, "measurement is hosted in the map tools pane");
    assert.equal(map.getCanvas().style.cursor, "crosshair");
    for (const lng of [0, 1]) map.emit("click", { lngLat: { lng, lat: 0 }, point: { x: 0, y: 0 } });
    assert.match(output.textContent, /^111\.20 km · 69\.09 mi$/);
    assert.equal(map.getSource("gismap-measurement").data.features.length, 3);
    handlers["[data-measure-clear]"]();
    assert.equal(output.textContent, "0 m · 0 ft");
    handlers["[data-measure-mode]"]({ target: { value: "area" } });
    for (const [lng, lat] of [[0, 0], [1, 0], [1, 1], [0, 1]]) map.emit("click", { lngLat: { lng, lat }, point: { x: 0, y: 0 } });
    assert.match(output.textContent, /^12363\.72 km² · 4773\.66 mi²$/);
    assert.match(instructions.textContent, /closes automatically/);
    const features = map.getSource("gismap-measurement").data.features;
    assert.equal(features.filter((feature) => feature.geometry.type === "Polygon").length, 1);
    assert.deepEqual(features.find((feature) => feature.geometry.type === "Polygon").geometry.coordinates[0].at(-1), [0, 0]);
    handlers["[data-measure-clear]"]();
    assert.equal(output.textContent, "0 m² · 0 ft²");
    engine.draw("point");
    assert.equal(engine.widgetOpen("measurement"), false);
    assert.equal(map.getCanvas().style.cursor, "crosshair");
    assert.equal(map.getSource("gismap-measurement"), undefined);
    map.emit("click", { lngLat: { lng: 0, lat: 0 }, point: { x: 0, y: 0 } });
    assert.equal(map.getCanvas().style.cursor, "");
  } finally {
    Object.assign(globalThis, previous);
  }
});

test("area measurement handles ring direction and the antimeridian", () => {
  const square = [[179, 0], [-179, 0], [-179, 1], [179, 1]];
  assert.ok(Math.abs(measurementArea(square) / 1e6 - 24727.4) < 1);
  assert.equal(measurementArea(square), measurementArea([...square].reverse()));
  assert.equal(measurementArea([[0, 0], [1, 1]]), 0);
});

test("MapLibre legend describes the symbols and class labels actually drawn", () => {
  const record = { kind: "vector", geometryType: "point", renderer: { type: "unique-value", field: "kind", uniqueValueInfos: [
    { value: "a", label: "Alpha", symbol: { type: "simple-marker", color: "#ff0000", size: 9 } },
    { value: "b", label: "Beta", symbol: { type: "simple-marker", color: "#0000ff", size: 18 } },
  ], defaultSymbol: { type: "simple-marker", color: "#888888" }, defaultLabel: "Other" } };
  const legend = legendForLayer(record, "#123456");
  assert.equal(legend.field, "kind");
  assert.deepEqual(legend.entries.map((entry) => entry.label), ["Alpha", "Beta", "Other"]);
  assert.equal(legend.entries[0].paint.circle, "#ff0000");
  assert.ok(legend.entries[1].paint.radius > legend.entries[0].paint.radius);
  assert.equal(legendForLayer({ kind: "raster" }, "#123456").note, "Legend unavailable for this image layer.");
  assert.equal(legendForLayer({ kind: "vector", geometryType: "polygon" }, "#123456").entries[0].paint.fill, "#123456");
  const breaks = legendForLayer({ kind: "vector", geometryType: "polygon", renderer: { type: "class-breaks", field: "value", classBreakInfos: [{ minValue: 0, maxValue: 5, symbol: { type: "simple-fill", color: "#008800" } }] } }, "#123456");
  assert.equal(breaks.entries[0].label, "0 – 5");
  assert.equal(breaks.entries[0].paint.fill, "#008800");
});

// Just enough DOM for the legend panel: children, attributes, classes and listeners.
function makeElement(tag = "div") {
  return {
    tag, children: [], style: {}, dataset: {}, attributes: {}, listeners: {}, textContent: "", className: "",
    classList: { names: new Set(), add(name) { this.names.add(name); }, toggle(name, on) { if (on) this.names.add(name); else this.names.delete(name); }, contains(name) { return this.names.has(name); } },
    append(...items) { this.children.push(...items); }, prepend(...items) { this.children.unshift(...items); }, get childElementCount() { return this.children.length; }, replaceChildren(...items) { this.children = items; },
    setAttribute(name, value) { this.attributes[name] = value; }, getAttribute(name) { return this.attributes[name]; },
    addEventListener(type, listener) { (this.listeners[type] ||= []).push(listener); }, removeEventListener(type, listener) { this.listeners[type] = (this.listeners[type] || []).filter((item) => item !== listener); },
    dispatch(type, event = {}) { for (const listener of this.listeners[type] || []) listener({ stopPropagation() {}, ...event }); },
    querySelectorAll(selector) { const key = selector.match(/^\[data-(.+)\]$/)?.[1].replace(/-(\w)/g, (_, letter) => letter.toUpperCase()); const found = []; const walk = (node) => { for (const child of node.children || []) { if (child.dataset?.[key] !== undefined) found.push(child); walk(child); } }; walk(this); return found; },
  };
}
const labelOf = (row) => row.children.find((child) => child.className === "maplibre-legend__label")?.textContent;

test("MapLibre legend updates for layer changes and closes through the widget contract", async () => {
  const host = makeElement();
  // Section → header → title (a single unlabelled symbol sits beside it in the header).
  const legendTitle = () => host.children[0].children[0].children.find((child) => child.className === "maplibre-legend__title").textContent;
  const previousDocument = globalThis.document;
  globalThis.document = { querySelector: () => host, createElement: makeElement };
  const events = [];
  const engine = new MaplibreEngine({ publish: (...args) => events.push(args) });
  engine.map = fakeMap();
  try {
    assert.equal(engine.toggleWidget("legend"), true);
    assert.match(host.children[0].textContent, /No visible layers/);
    const layer = await engine.addLocalFile({ name: "test.geojson", text: async () => JSON.stringify({ type: "FeatureCollection", features: [{ type: "Feature", properties: {}, geometry: { type: "Point", coordinates: [0, 0] } }] }) });
    assert.equal(legendTitle(), "test.geojson");
    assert.equal(host.children[0].dataset.legendLayer, layer.uid);
    engine.setTitle(layer.uid, "Renamed");
    assert.equal(legendTitle(), "Renamed");
    engine.setVisibility(layer.uid, false, { silent: true });
    assert.match(host.children[0].textContent, /No visible layers/);
    engine.setVisibility(layer.uid, true);
    engine.removeLayer(layer.uid);
    assert.match(host.children[0].textContent, /No visible layers/);
    assert.equal(engine.toggleWidget("legend"), false);
    assert.equal(engine.widgetOpen("legend"), false);
    assert.equal(host.children.length, 0);
    assert.deepEqual(events.filter(([topic]) => topic === "widget:toggled").map(([, payload]) => payload.open), [true, false]);
  } finally { globalThis.document = previousDocument; }
});

test("a 3D data view replaces the flat symbols, follows the layer, and explains itself to prints", async () => {
  let layers = [];
  const Shape = class { constructor(props) { this.props = props; } };
  globalThis.deck = { MapLibreOverlay: class { setProps(props) { layers = props.layers; } pickObject() { return { object: layers[0].props.data[0], layer: { id: layers[0].props.id } }; } }, ColumnLayer: Shape, SolidPolygonLayer: Shape, ArcLayer: Shape };
  const engine = new MaplibreEngine({ publish: () => {} });
  engine.map = { ...fakeMap(), addControl() {}, on() {}, queryRenderedFeatures: () => [], getTerrain: () => ({}), queryTerrainElevation: ([lng]) => 100 + lng };
  try {
    const point = (lng, value) => ({ type: "Feature", properties: { value }, geometry: { type: "Point", coordinates: [lng, 0] } });
    const { uid } = await engine.addLocalFile({ name: "a.geojson", text: async () => JSON.stringify({ type: "FeatureCollection", features: [point(0, 1), point(5, 4)] }) });
    await assert.rejects(engine.setLayerView3d(uid, { type: "columns", field: "nope" }), /not a number field/);
    assert.equal(engine.getLayerView3d(uid), null);
    await engine.setLayerView3d(uid, { type: "columns", field: "value", color: "heat" });
    const [columns] = layers;
    assert.deepEqual(columns.props.data.map((item) => columns.props.getPosition(item)), [[0, 0, 100], [5, 0, 105]]);
    assert.equal(columns.props.getElevation(columns.props.data[1]) / columns.props.getElevation(columns.props.data[0]), 4);
    assert.deepEqual(engine.getLayerConfig(uid).view3d, { type: "columns", field: "value", height: 1, color: "heat" });
    assert.deepEqual(engine.getLegendData().map((entry) => entry.title), ["3D columns · Height: value", "3D columns · Color: value"]);
    assert.ok(engine.getLegendData().every((entry) => entry.entries.every((swatch) => swatch.geometry === "point")));
    assert.equal((await engine.identify({ x: 1, y: 1 }))[0].attributes.value, 1);
    engine.setVisibility(uid, false);
    assert.equal(layers[0].props.visible, false);
    await engine.setLayerView3d(uid, null);
    assert.deepEqual([layers.length, engine.getLegendData().length, engine.getLayerView3d(uid)], [0, 0, null]);
  } finally { delete globalThis.deck; engine.deck?.clear(); }
});

test("ArcGIS sketches ignore captured elevation and drape on terrain", async () => {
  const code = await readFile(new URL("../js/engines/arcgis/arcgis-engine.js", import.meta.url), "utf8");
  assert.match(code, /this\.drawLayer = new GraphicsLayer\(\{[\s\S]*?elevationInfo: \{ mode: "on-the-ground" \}/);
  assert.match(code, /new this\.modules\.SketchViewModel\(\{[\s\S]*?defaultCreateOptions: \{ hasZ: false \}/);
});

test("MapLibre terrain uses the official open DEM pattern, survives basemap changes and can be turned off", async () => {
  assert.match(TERRAIN_TILEJSON, /^https:\/\/tiles\.mapterhorn\.com\//);
  assert.deepEqual(terrainSource(), { type: "raster-dem", url: TERRAIN_TILEJSON });
  assert.equal(maplibreGround("flat").terrain, false);
  assert.equal(maplibreGround("unknown").id, "world-elevation");
  assert.equal(hillshadeLayer().source, HILLSHADE_SOURCE_ID);

  const published = [];
  const engine = new MaplibreEngine({ publish: (topic, payload) => published.push([topic, payload]) });
  engine.map = fakeMap();
  engine.setGround("world-elevation");
  assert.deepEqual(engine.map.getTerrain(), { source: TERRAIN_SOURCE_ID, exaggeration: 1 });
  assert.deepEqual(engine.map.getSky(), {});
  assert.ok(engine.map.getSource(TERRAIN_SOURCE_ID));
  assert.ok(engine.map.getLayer(HILLSHADE_LAYER_ID));
  engine.setBasemap("positron");
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.deepEqual(engine.map.getTerrain(), { source: TERRAIN_SOURCE_ID, exaggeration: 1 }, "a new style restores terrain immediately");
  assert.ok(engine.map.getSource(TERRAIN_SOURCE_ID));
  engine.setGround("flat");
  assert.equal(engine.map.getTerrain(), null);
  assert.equal(engine.map.getSource(TERRAIN_SOURCE_ID), undefined);
  assert.equal(engine.map.getLayer(HILLSHADE_LAYER_ID), undefined);
  assert.deepEqual(published.filter(([topic]) => topic === "map:ground-changed").map(([topic, payload]) => [topic, payload.id]), [["map:ground-changed", "world-elevation"], ["map:ground-changed", "flat"]]);
});

test("GeoJSON layers draw, filter, query and identify in the browser", async () => {
  const published = [];
  const engine = new MaplibreEngine({ publish: (topic, payload) => published.push([topic, payload]) });
  engine.map = fakeMap();
  const collection = { type: "FeatureCollection", features: [
    { type: "Feature", geometry: { type: "Point", coordinates: [1, 1] }, properties: { NAME: "Inside", KIND: "a", SIZE: 3 } },
    { type: "Feature", geometry: { type: "Point", coordinates: [2, 2] }, properties: { NAME: "Also inside", KIND: "b", SIZE: 1 } },
    { type: "Feature", geometry: { type: "Point", coordinates: [50, 50] }, properties: { NAME: "Outside", KIND: "a", SIZE: 2 } },
  ] };
  const realFetch = globalThis.fetch;
  globalThis.fetch = async () => ({ ok: true, json: async () => structuredClone(collection) });
  let layer;
  try {
    layer = await engine.addService({ url: "https://example.org/data/ballparks.geojson", definitionExpression: "SIZE > 0" });
    const explicit = await engine.addService({ url: "https://example.org/data/explicit.geojson", opacity: 1 });
    assert.equal(explicit.opacity, 1, "explicit opacity is preserved");
    engine.removeLayer(explicit.uid);
    await assert.rejects(engine.addService({ url: "https://example.org/wfs", serviceType: "wfs" }), (error) => error.details?.capability === "layers-ogc");
  } finally {
    globalThis.fetch = realFetch;
  }
  assert.deepEqual([layer.title, layer.type, layer.geometryType, layer.objectIdField, layer.queryable, layer.where], ["ballparks", "geojson", "point", OBJECT_ID_FIELD, true, "SIZE > 0"]);
  assert.equal(layer.opacity, 0.9, "new layers show the basemap by default");
  assert.equal(engine.getLayerConfig(layer).opacity, 0.9, "opacity is saved with the layer");
  assert.ok(Object.isFrozen(layer));
  assert.equal(published[0][0], "layer:added");
  assert.equal(published[0][1].layer, layer);
  assert.deepEqual([...engine.map.layers.keys()].map((id) => id.split("-").at(-1)), ["fill", "extrusion", "outline", "line", "circle", "marker"]);

  assert.equal(await engine.queryFeatureCount(layer.uid), 3);
  const { features, exceededTransferLimit } = await engine.queryFeatures(layer.uid, { where: "KIND = 'a'", outFields: ["NAME"], orderByFields: ["NAME DESC"], num: 1 });
  assert.deepEqual(features.map((feature) => feature.attributes), [{ NAME: "Outside" }]);
  assert.deepEqual(features[0].geometry, { type: "Point", coordinates: [50, 50] }, "geometry is plain GeoJSON");
  assert.equal(exceededTransferLimit, true);
  assert.deepEqual(await engine.queryObjectIds(layer.uid, { geometry: "view" }), [1, 2], "the view is a bounding box");
  await assert.rejects(engine.queryObjectIds(layer.uid, { geometry: { type: "Polygon", coordinates: [] }, spatialRelationship: "contains" }), (error) => error.details?.capability === "spatial-query");
  const distinct = await engine.queryFeatures(layer.uid, { outFields: ["KIND"], returnDistinctValues: true, returnGeometry: false });
  assert.deepEqual(distinct.features.map((feature) => feature.attributes.KIND), ["a", "b"]);

  engine.setDefinitionExpression(layer.uid, "KIND = 'b'");
  assert.equal(engine.map.sources.get(`gismap-${layer.uid}`).data.features.length, 1, "the filter is applied to the drawn data");
  assert.equal(engine.getLayerConfig(layer).definitionExpression, "KIND = 'b'");
  engine.setDefinitionExpression(layer.uid, "");
  await engine.setFeatureFilter(layer.uid, { objectIds: [2] });
  assert.deepEqual(engine.map.layers.get(`gismap-${layer.uid}-circle`).filter[2], ["in", ["id"], ["literal", [2]]]);
  engine.setVisibility(layer.uid, false);
  engine.setOpacity(layer.uid, 0.5);
  assert.equal(engine.map.layers.get(`gismap-${layer.uid}-circle`).layout.visibility, "none");
  assert.equal(engine.map.layers.get(`gismap-${layer.uid}-circle`).paint["circle-opacity"], 0.5);
  await engine.applyRendererSpec(layer.uid, { type: "simple", color: "#aa3300" });
  assert.equal(engine.map.layers.get(`gismap-${layer.uid}-circle`).paint["circle-color"], "#aa3300");
  assert.equal(engine.getLayerConfig(layer).rendererSpec.color, "#aa3300");
  assert.equal(engine.getLayerConfig(layer).styled, true);
  // Classed styles compile as on ArcGIS and draw as MapLibre data expressions.
  await engine.applyRendererSpec(layer.uid, { type: "choropleth", field: "SIZE", classes: 2, method: "equal-interval" });
  const classed = engine.map.layers.get(`gismap-${layer.uid}-circle`).paint["circle-color"];
  assert.equal(classed[0], "case");
  assert.equal(engine.getLayerConfig(layer).renderer.type, "class-breaks", "projects and links keep the ArcGIS renderer");
  await assert.rejects(engine.applyRendererSpec(layer.uid, { type: "heatmap" }), (error) => error.details?.capability === "renderer-spec");

  engine.setVisibility(layer.uid, true);
  engine.map.queryRenderedFeatures = () => [{ source: `gismap-${layer.uid}`, id: 1, properties: { [OBJECT_ID_FIELD]: 1 } }, { source: `gismap-${layer.uid}`, id: 1, properties: { [OBJECT_ID_FIELD]: 1 } }];
  const results = await engine.identify({ x: 10, y: 20, mapPoint: { longitude: 1, latitude: 1 } });
  assert.equal(results.length, 1, "one result per feature");
  assert.deepEqual([results[0].layerUid, results[0].attributes.NAME, results[0].source.objectIdField], [layer.uid, "Inside", OBJECT_ID_FIELD]);
  assert.deepEqual(engine.geographicCoordinates(results[0].geometry), { longitude: 1, latitude: 1 });

  assert.deepEqual(await engine.dataBounds(), [1, 1, 50, 50]);
  engine.removeLayer(layer.uid);
  assert.equal(engine.getLayers().length, 0);
  assert.equal(engine.map.layers.size, 0);
});

test("MapLibre polygon extrusion supports fixed and field heights and survives renderer restore", async () => {
  const engine = new MaplibreEngine({ publish() {} });
  engine.map = fakeMap();
  const previous = globalThis.fetch;
  globalThis.fetch = async () => ({ ok: true, json: async () => ({ type: "FeatureCollection", features: [{ type: "Feature", geometry: { type: "Polygon", coordinates: [[[0, 0], [1, 0], [1, 1], [0, 0]]] }, properties: { HEIGHT: 20 } }] }) });
  let layer;
  try { layer = await engine.addService({ url: "https://example.org/polygons.geojson" }); } finally { globalThis.fetch = previous; }
  await engine.setLayerSymbology(layer.uid, { extrusionEnabled: true, extrusionSource: "fixed", extrusionValue: 250, color: "#bb3366" });
  const extrusion = engine.map.layers.get(`gismap-${layer.uid}-extrusion`);
  assert.equal(extrusion.layout.visibility, "visible");
  assert.equal(extrusion.paint["fill-extrusion-height"], 250);
  assert.equal(extrusion.paint["fill-extrusion-color"], "#bb3366");
  assert.equal(engine.map.layers.get(`gismap-${layer.uid}-fill`).layout.visibility, "none");
  await engine.setLayerSymbology(layer.uid, { extrusionEnabled: true, extrusionSource: "field", extrusionField: "HEIGHT", extrusionMultiplier: 2, color: "#bb3366" });
  assert.deepEqual(extrusion.paint["fill-extrusion-height"], ["max", 0, ["*", ["to-number", ["get", "HEIGHT"], 0], 2]]);
  const saved = engine.getLayerConfig(layer).renderer;
  await engine.applyRendererSpec(layer.uid, { type: "simple", color: "#111111" });
  assert.equal(extrusion.layout.visibility, "none");
  engine.restoreRenderer(layer.uid, saved);
  assert.equal(extrusion.layout.visibility, "visible");
  assert.deepEqual(extrusion.paint["fill-extrusion-height"], ["max", 0, ["*", ["to-number", ["get", "HEIGHT"], 0], 2]]);
  await engine.applyRendererSpec(layer.uid, { type: "choropleth", field: "HEIGHT", ramp: "purples", breaks: [10, 20] });
  await engine.setLayerSymbology(layer.uid, { mode: "graduated", extrusionEnabled: true, extrusionSource: "fixed", extrusionValue: 250, color: "#bb3366" });
  assert.equal(engine.getLayerConfig(layer).renderer.type, "class-breaks");
  assert.equal(extrusion.paint["fill-extrusion-color"][0], "case");
  engine.restoreRenderer(layer.uid, { type: "classBreaks", field: "HEIGHT", classBreakInfos: [{ minValue: 0, maxValue: 20, symbol: { type: "PolygonSymbol3D", symbolLayers: [{ type: "Extrude", material: { color: "#663399" } }] } }], visualVariables: [{ type: "sizeInfo", valueExpression: '$feature["HEIGHT"] * 0.01' }] });
  assert.throws(() => engine.restoreRenderer(layer.uid, { type: "heatmap" }), /cannot draw this renderer/);
  assert.throws(() => engine.restoreRenderer(layer.uid, { type: "simple", symbol: { type: "polygon-3d", symbolLayers: [{ type: "extrude", material: { color: "#663399" } }] }, visualVariables: [{ type: "size", valueExpression: "Unsupported($feature.HEIGHT)" }] }), /cannot restore this extrusion/);
  assert.equal(extrusion.layout.visibility, "visible", "WebMap JSON extrusion survives cross-engine restore");
  assert.deepEqual(extrusion.paint["fill-extrusion-height"], ["max", 0, ["*", ["to-number", ["get", "HEIGHT"], 0], 0.01]]);
});

test("MapLibre spatial charts rebuild derived strata and persist the portable configuration", async () => {
  const engine = new MaplibreEngine({ publish() {} });
  engine.map = fakeMap();
  const previous = globalThis.fetch;
  globalThis.fetch = async () => ({ ok:true, json:async () => ({ type:"FeatureCollection", features:[
    { type:"Feature", geometry:{ type:"Polygon", coordinates:[[[0,0],[1,0],[1,1],[0,0]]] }, properties:{ YEAR_:2019, ACRES:10 } },
    { type:"Feature", geometry:{ type:"Polygon", coordinates:[[[0,0],[2,0],[2,2],[0,0]]] }, properties:{ YEAR_:2022, ACRES:20 } },
  ] }) });
  let layer;
  try { layer = await engine.addService({ url:"https://example.org/fire-history.geojson" }); } finally { globalThis.fetch = previous; }
  const chart = await engine.setSpatialChart(layer.uid, { type:"spatial-3d-chart", mode:"temporal-strata", groupBy:"YEAR_", height:{ slotMeters:400, gapMeters:100, thicknessMeters:120 } });
  assert.deepEqual(chart.groups, [2019, 2022]);
  assert.equal(engine.map.layers.get(`gismap-${layer.uid}-fill`).layout.visibility, "none");
  assert.equal(engine.map.layers.get(`gismap-${layer.uid}-spatial-chart-1`).paint["fill-extrusion-base"], 500);
  assert.deepEqual(engine.getLayerConfig(layer).spatialChart, chart);
  assert.equal(engine.map.layers.get(`gismap-${layer.uid}-outline`).layout.visibility, "none", "ground outlines are off under a chart by default");
  await engine.setSpatialChart(layer.uid, { ...chart, groundOutlines: true });
  assert.equal(engine.map.layers.get(`gismap-${layer.uid}-outline`).layout.visibility, "visible");
  await engine.setSpatialChart(layer.uid, null);
  assert.equal(engine.map.layers.has(`gismap-${layer.uid}-spatial-chart-0`), false);
  assert.equal(engine.map.layers.get(`gismap-${layer.uid}-fill`).layout.visibility, "visible");
  assert.equal(engine.map.layers.get(`gismap-${layer.uid}-outline`).layout.visibility, "visible");
});

test("Grow from the ground draws hexagons in their own colours and hides the layer until every grow on it is cleared", async () => {
  const engine = new MaplibreEngine({ publish() {} });
  engine.map = fakeMap();
  const hexagon = (x, people) => ({ type:"Feature", geometry:{ type:"Polygon", coordinates:[[[x,0],[x+1,0],[x+1,1],[x,0]]] }, properties:{ h3_id:`88${x}`, point_count:people / 20, represents_sum:people } });
  const features = [hexagon(0, 40), hexagon(1, 400)];
  const previous = { fetch: globalThis.fetch, frame: globalThis.requestAnimationFrame };
  globalThis.fetch = async () => ({ ok:true, json:async () => ({ type:"FeatureCollection", features }) });
  globalThis.requestAnimationFrame = () => 0;
  try {
    const layer = await engine.addService({ url:"https://example.org/hexagons.geojson" });
    const fill = () => engine.map.layers.get(`gismap-${layer.uid}-fill`).layout.visibility;
    const track = { type:"observed-effect", effect:"grow", layerUid: layer.uid, items: features.map((feature) => ({ feature })) };
    assert.equal(await engine.setCinematicEffect("cinematic:1", track), true);
    await engine.setCinematicEffect("layer-effect:1", track);
    const grow = engine.map.layers.get("cinematic-native:cinematic:1:grow");
    assert.equal(grow.layout.visibility, "visible");
    assert.equal(grow.type, "fill-extrusion");
    assert.equal(grow.paint["fill-extrusion-color"], engine.map.layers.get(`gismap-${layer.uid}-fill`).paint["fill-color"], "the layer's own colours");
    assert.equal(grow.paint["fill-extrusion-height"][0], "let", "heights grow per cell, in value order");
    assert.deepEqual(engine.map.sources.get("cinematic-native:cinematic:1").data.features.map((feature) => [feature.properties.represents_sum, feature.properties.order]), [[40, 0], [400, 1]]);
    assert.equal(fill(), "none", "the layer is hidden while its cells grow");
    engine.setVisibility(layer.uid, false, { silent: true });
    assert.equal(grow.layout.visibility, "none", "turning the layer off hides its growing cells too: no ghost");
    engine.setVisibility(layer.uid, true, { silent: true });
    assert.equal(grow.layout.visibility, "visible");
    engine.clearCinematicEffect("cinematic:1");
    assert.equal(fill(), "none", "still hidden: the other grow is drawing it");
    engine.clearCinematicEffect("layer-effect:1");
    assert.equal(fill(), "visible");
    assert.equal(engine.map.layers.has("cinematic-native:cinematic:1:grow"), false);
  } finally {
    globalThis.fetch = previous.fetch;
    globalThis.requestAnimationFrame = previous.frame;
  }
});

test("views persist in GIS Map zoom levels (one above MapLibre's)", async () => {
  const engine = new MaplibreEngine({ publish() {} });
  engine.map = fakeMap();
  await engine.setView({ center: [-122.27, 37.8], zoom: 12, heading: 30, tilt: 20 }, { animate: false });
  assert.equal(engine.map.getZoom(), 11, "MapLibre draws GIS Map zoom 12 at its zoom 11");
  assert.deepEqual(engine.getViewState(), { type: "map", camera: null, center: [-122.27, 37.8], zoom: 12, heading: 30, tilt: 20 });
  await engine.setView({ center: [0, 0], tilt: 80 }, { animate: false });
  assert.equal(engine.map.getPitch(), 80, "terrain views retain a steep presentation tilt");
  // A 3D camera saved by the ArcGIS engine opens on roughly the place it looked at.
  await engine.setView({ camera: { position: { x: -71.1, y: 42.3, z: 2000, spatialReference: { wkid: 4326 } }, heading: 0, tilt: 0 } }, { animate: false });
  assert.deepEqual(engine.map.getCenter(), { lng: -71.1, lat: 42.3 });
  assert.ok(engine.map.getZoom() > 13 && engine.map.getZoom() < 17);
  assert.equal(engine.getCamera().zoom, Math.round(engine.map.getZoom() * 100 + 100) / 100);
});

test("MapController falls back quietly for optional capabilities and reports the rest", async () => {
  const fake = Object.fromEntries(ENGINE_METHODS.map((name) => [name, () => undefined]));
  Object.assign(fake, { id: "flat", getCapabilities: () => ["view-2d"], async initialize() {}, isReady: () => true, getLayers: () => [] });
  const views = [];
  fake.setView = async (target) => views.push(target);
  const controller = new MapController({ publish() {} }, null, { engineId: "flat", engineFactory: async () => fake });
  await controller.initialize();
  assert.equal(await controller.reverseGeocode({ longitude: 1, latitude: 2 }), null, "no geocoder: no address, not an error");
  assert.equal(await controller.highlightFeature({ kind: "feature" }), false);
  assert.equal(controller.widgetOpen("legend"), false);
  assert.doesNotThrow(() => controller.configureInteractionFeedback({}));
  assert.doesNotThrow(() => controller.setTourMarkers([]));
  controller.setGround("flat");
  assert.equal(controller.getGroundId(), "flat", "projects keep the ground choice");
  assert.throws(() => controller.search("Boston"), (error) => error.details?.capability === "geocode");
  assert.throws(() => controller.toggleWidget("legend"), (error) => error.details?.capability === "widgets");
  await controller.restoreView({ camera: { position: { x: 1, y: 2, z: 3 } }, center: [5, 6], zoom: 7, heading: 0, tilt: 0 });
  assert.deepEqual(views.at(-1), { center: [5, 6], zoom: 7, heading: 0, tilt: 0 }, "a flat map uses a saved view's centre, not the 3D eye position");
});

test("MapLibre highlights the selected feature, filled or as an outline only", async () => {
  const sources = new Map();
  const layers = new Map();
  const engine = new MaplibreEngine({ publish() {} });
  engine.map = {
    getSource: (id) => sources.get(id),
    addSource: (id, spec) => sources.set(id, { ...spec, setData(data) { this.data = data; } }),
    addLayer: (spec) => layers.set(spec.id, structuredClone(spec)),
    getLayer: (id) => layers.get(id),
    moveLayer() {},
    setPaintProperty: (id, name, value) => { layers.get(id).paint[name] = value; },
    once() {},
  };
  const polygon = { type: "Polygon", coordinates: [[[0, 0], [1, 0], [1, 1], [0, 0]]] };
  assert.equal(await engine.highlightFeature({ kind: "feature", geometry: polygon }), true);
  assert.deepEqual(sources.get("gismap-highlight").data.features[0].geometry, polygon);
  assert.equal(layers.get("gismap-highlight-fill").paint["fill-opacity"], 0.25);
  engine.configureInteractionFeedback({ highlightColor: "#ff00aa", highlightStyle: "outline" });
  assert.equal(layers.get("gismap-highlight-fill").paint["fill-opacity"], 0, "outline only");
  assert.equal(layers.get("gismap-highlight-line").paint["line-color"], "#ff00aa");
  engine.clearFeatureHighlight();
  assert.equal(sources.get("gismap-highlight").data.features.length, 0);
  engine.configureInteractionFeedback({ highlightEnabled: false });
  assert.equal(await engine.highlightFeature({ kind: "feature", geometry: polygon }), false);
});

test("an animated layer effect is saved with the layer, normalized, and removable", async () => {
  const engine = new MaplibreEngine({ publish: () => {} });
  engine.map = fakeMap();
  const layer = await engine.addLocalFile({ name: "quakes.geojson", text: async () => JSON.stringify({ type: "FeatureCollection", features: [{ type: "Feature", properties: { mag: 3 }, geometry: { type: "Point", coordinates: [0, 0] } }] }) });
  // Hidden, so no three.js scene is built here; the setting is still recorded.
  engine.setVisibility(layer.uid, false, { silent: true });
  assert.deepEqual(await engine.setLayerEffect(layer.uid, { type: "pulse", intensity: 9, color: "red" }), { type: "pulse", intensity: 2, opacity: 1, speed: 1, density: 1, style: "balanced", color: null });
  assert.deepEqual(engine.getLayerConfig(layer.uid).animatedEffect, { type: "pulse", intensity: 2, opacity: 1, speed: 1, density: 1, style: "balanced", color: null });
  assert.equal(await engine.setLayerEffect(layer.uid, { type: "sparkles" }), null);
  assert.equal(engine.getLayerConfig(layer.uid).animatedEffect, null);
});

test("showing the flat symbol under an effect is a choice that is saved", async () => {
  const { normalizeLayerEffect } = await import("../js/cinematic/cinematic-effects.js");
  assert.equal(normalizeLayerEffect({ type: "water", showFlat: true }).showFlat, true);
  assert.equal("showFlat" in normalizeLayerEffect({ type: "water", showFlat: false }), false);
});

test("an effect stands in for the points it draws, and only for those", async () => {
  const engine = new MaplibreEngine({ publish: () => {} });
  engine.map = fakeMap();
  let works = true;
  engine.setCinematicEffect = async () => works;
  const point = (mag) => ({ type: "Feature", properties: { mag }, geometry: { type: "Point", coordinates: [mag, 0] } });
  const { uid } = await engine.addLocalFile({ name: "quakes.geojson", text: async () => JSON.stringify({ type: "FeatureCollection", features: [point(3), point(6)] }) });
  const settle = () => new Promise((resolve) => setTimeout(resolve, 250));
  const circle = () => engine.map.layers.get([...engine.map.layers.keys()].find((id) => id.includes(uid) && id.endsWith("-circle")));
  const before = circle().paint["circle-opacity"];
  assert.ok(before > 0);
  await engine.setLayerEffect(uid, { type: "pulse" });
  await settle();
  assert.deepEqual([circle().paint["circle-opacity"], circle().paint["circle-stroke-opacity"], circle().layout.visibility], [0, 0, "visible"], "clear, but still there for a click");
  engine.suspendLayerEffect(uid, true);
  await settle();
  assert.equal(circle().paint["circle-opacity"], before, "Cinematic mode takes the effect away for a while");
  engine.suspendLayerEffect(uid, false);
  await settle();
  assert.equal(circle().paint["circle-opacity"], 0);
  await engine.setLayerEffect(uid, { type: "pulse", showFlat: true });
  await settle();
  assert.equal(circle().paint["circle-opacity"], before);
  works = false;
  await engine.setLayerEffect(uid, { type: "pulse" });
  await settle();
  assert.equal(circle().paint["circle-opacity"], before, "an effect that could not be drawn hides nothing");
  works = true;
  await engine.setLayerEffect(uid, { type: "glow" });
  await settle();
  assert.equal(circle().paint["circle-opacity"], 0);
  await engine.setLayerEffect(uid, null);
  await settle();
  assert.equal(circle().paint["circle-opacity"], before);
});

test("a failed terrain tile is not reported as terrain failing", async () => {
  const { TERRAIN_TILEJSON, isTerrainTileFailure } = await import("../js/engines/maplibre/terrain.js");
  assert.equal(isTerrainTileFailure({ error: { url: "https://tiles.mapterhorn.com/14/4701/6245.webp" } }), true);
  assert.equal(isTerrainTileFailure({ tile: {}, error: {} }), true);
  assert.equal(isTerrainTileFailure({ error: { url: TERRAIN_TILEJSON } }), false);
});

test("MapLibre legend rows pick out a strata group or a class on the map", async () => {
  const host = makeElement();
  const previous = { document: globalThis.document, fetch: globalThis.fetch };
  globalThis.document = { querySelector: () => host, createElement: makeElement };
  globalThis.fetch = async () => ({ ok:true, json:async () => ({ type:"FeatureCollection", features:[
    { type:"Feature", geometry:{ type:"Polygon", coordinates:[[[0,0],[1,0],[1,1],[0,0]]] }, properties:{ YEAR_:2019, KIND:"a" } },
    { type:"Feature", geometry:{ type:"Polygon", coordinates:[[[0,0],[2,0],[2,2],[0,0]]] }, properties:{ YEAR_:2022, KIND:"b" } },
  ] }) });
  const engine = new MaplibreEngine({ publish() {} });
  engine.map = fakeMap();
  try {
    const layer = await engine.addService({ url:"https://example.org/strata.geojson" });
    await engine.setSpatialChart(layer.uid, { type:"spatial-3d-chart", mode:"temporal-strata", groupBy:"YEAR_", height:{ slotMeters:400, gapMeters:100 } });
    engine.toggleWidget("legend");
    const slab = (index) => engine.map.layers.get(`gismap-${layer.uid}-spatial-chart-${index}`).paint["fill-extrusion-opacity"];
    const styled = slab(0);
    let rows = host.querySelectorAll("[data-legend-pick]");
    assert.deepEqual(rows.map(labelOf), ["2022", "2019"], "strata rows are buttons, top slot first");
    assert.ok(rows.every((row) => row.tag === "button" && row.attributes["aria-pressed"] === "false"));

    rows[0].dispatch("pointerenter");
    assert.ok(slab(0) < styled && slab(1) === styled, "hovering 2022 dims 2019's slabs");
    rows[0].dispatch("pointerleave");
    assert.equal(slab(0), styled);

    rows[1].dispatch("click");
    assert.equal(rows[1].attributes["aria-pressed"], "true");
    assert.ok(slab(1) < styled && slab(0) === styled, "clicking 2019 pins it");
    engine.setTitle(layer.uid, "Renamed");
    rows = host.querySelectorAll("[data-legend-pick]");
    assert.equal(rows[1].attributes["aria-pressed"], "true");
    rows[1].dispatch("click");
    assert.equal(slab(1), styled, "clicking again lets go");
    assert.equal(rows[1].attributes["aria-pressed"], "false");

    rows[0].dispatch("click");
    host.dispatch("keydown", { key:"Escape" });
    assert.equal(slab(1), styled, "Escape clears the pick");
    assert.ok(rows.every((row) => row.attributes["aria-pressed"] === "false"));

    await engine.setSpatialChart(layer.uid, null);
    engine.setRenderer(layer.uid, { type:"uniqueValue", field:"KIND", uniqueValueInfos:[
      { value:"a", label:"Alpha", symbol:{ type:"esriSFS", color:[255, 0, 0, 255] } },
      { value:"b", label:"Beta", symbol:{ type:"esriSFS", color:[0, 0, 255, 255] } },
    ] });
    rows = host.querySelectorAll("[data-legend-pick]");
    assert.deepEqual(rows.map(labelOf), ["Alpha", "Beta"]);
    rows[1].dispatch("click");
    const opacity = engine.map.layers.get(`gismap-${layer.uid}-fill`).paint["fill-opacity"];
    assert.deepEqual(opacity[2], ["case", ["==", ["to-string", ["get", "KIND"]], "b"], 1, 0.15], "the other classes' features dim");
    engine.toggleWidget("legend");
    assert.equal(typeof engine.map.layers.get(`gismap-${layer.uid}-fill`).paint["fill-opacity"], "number", "closing the legend clears the pick");
  } finally { globalThis.document = previous.document; globalThis.fetch = previous.fetch; }
});

test("class-break legend rows match the features their class draws", () => {
  const legend = legendForLayer({ kind:"vector", geometryType:"polygon", renderer:{ type:"class-breaks", field:"value", minValue:0, classBreakInfos:[
    { maxValue:5, label:"Low", symbol:{ type:"simple-fill", color:"#008800" } },
    { minValue:5, maxValue:10, label:"High", symbol:{ type:"simple-fill", color:"#880000" } },
  ], defaultSymbol:{ type:"simple-fill", color:"#888888" }, defaultLabel:"Other" } }, "#123456");
  const [low, high, other] = legend.entries.map((entry) => entry.match);
  assert.deepEqual(low.slice(2), [[">=", ["to-number", ["get", "value"], 0], 0], ["<=", ["to-number", ["get", "value"], 0], 5]]);
  assert.deepEqual(high[2], [">", ["to-number", ["get", "value"], 0], 5], "a shared boundary belongs to the lower class, as drawn");
  assert.deepEqual(other, ["!", ["any", low, high]]);
});
