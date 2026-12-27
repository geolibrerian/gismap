import assert from "node:assert/strict";
import test from "node:test";
import { DEFAULT_LIMITS, deviceTier, limitsFor, lowerTier } from "../js/data/memory-profile.js";
import { RequestGate } from "../js/data/request-gate.js";
import { readBuffer, readJson } from "../js/data/bounded-read.js";
import { estimateFeaturesBytes } from "../js/data/memory-budget.js";
import { ResourceManager } from "../js/data/resource-manager.js";
import { EventBus } from "../js/events.js";
import { MaplibreEngine } from "../js/engines/maplibre/maplibre-engine.js";
import { DeckHost } from "../js/engines/deck/deck-host.js";
import { ThreeHost } from "../js/engines/three/three-host.js";
import { loadSharedLayer } from "../js/shared-layer-loader.js";
import { createLayersApi } from "../js/layers-api.js";
import { createMapSpecApi } from "../js/map-spec-api.js";
import { freedNote } from "../js/memory-panel.js";

const MIB = 1024 * 1024;
const phone = { navigator: { maxTouchPoints: 5, userAgent: "iPhone" }, screen: { width: 390, height: 844 }, matchMedia: () => ({ matches: true }) };
const memoryStorage = (entries = {}) => ({ data: new Map(Object.entries(entries)), getItem(key) { return this.data.get(key) ?? null; }, setItem(key, value) { this.data.set(key, String(value)); }, removeItem(key) { this.data.delete(key); } });
const page = () => {
  const listeners = {};
  const target = { visibilityState: "visible", addEventListener: (type, listener) => { listeners[type] = listener; } };
  return { documentRef: target, windowRef: target, fire(type, state) { if (state) target.visibilityState = state; listeners[type]?.(); } };
};

test("budgets follow the device, not the window, and an unknown device keeps the old limits", () => {
  assert.deepEqual(deviceTier(phone), { tier: "low", device: "phone" });
  assert.deepEqual(deviceTier({ ...phone, screen: { width: 844, height: 390 } }), { tier: "low", device: "phone" }, "a turned phone is still a phone");
  assert.equal(deviceTier({ navigator: { maxTouchPoints: 5, platform: "MacIntel", userAgent: "Macintosh" }, screen: { width: 820, height: 1180 }, matchMedia: () => ({ matches: true }) }).device, "tablet", "an iPad calls itself a Mac");
  assert.equal(deviceTier({ navigator: { maxTouchPoints: 0, deviceMemory: 8 }, screen: { width: 1440, height: 900 }, matchMedia: () => ({ matches: false }) }).tier, "high");
  assert.equal(deviceTier({ navigator: { maxTouchPoints: 0, deviceMemory: 4 }, screen: { width: 1366, height: 768 } }).tier, "medium");
  assert.equal(deviceTier({ navigator: undefined, screen: undefined }).tier, "high");
  assert.equal(DEFAULT_LIMITS.previewFeatures, 50000);
  for (const key of ["totalBytes", "featureBytes", "previewFeatures", "points", "importBytes", "downloadBytes"]) {
    const sizes = ["minimal", "low", "medium", "high"].map((tier) => limitsFor(tier)[key]);
    assert.deepEqual(sizes, [...sizes].sort((a, b) => a - b), `${key} never grows on a smaller device`);
  }
  for (const tier of ["minimal", "low", "medium"]) {
    const { duckdbMemory, totalBytes, duckdbImportBytes } = limitsFor(tier);
    assert.ok(parseInt(duckdbMemory, 10) * 1e6 < totalBytes && duckdbImportBytes < parseInt(duckdbMemory, 10) * 1e6, `${tier}: the query engine fits in the total`);
  }
  assert.equal(lowerTier("minimal"), "minimal");
});

test("the request gate holds the limit, frees a slot after a failure, and lets waiting work be cancelled", async () => {
  const gate = new RequestGate(2);
  let running = 0, peak = 0;
  const releases = [];
  const task = () => new Promise((resolve) => { running++; peak = Math.max(peak, running); releases.push(() => { running--; resolve(); }); });
  const jobs = [gate.run(task), gate.run(task), gate.run(task)];
  const cancel = new AbortController();
  const cancelled = gate.run(task, cancel.signal);
  await Promise.resolve();
  assert.deepEqual([gate.active, gate.waiting], [2, 2]);
  cancel.abort();
  await assert.rejects(cancelled, { name: "AbortError" });
  while (releases.length || gate.waiting) { releases.shift()?.(); await new Promise(setImmediate); }
  await Promise.all(jobs);
  assert.equal(peak, 2);
  await assert.rejects(gate.run(async () => { throw new Error("no"); }), /no/);
  assert.equal(gate.active, 0);
});

test("a download stops as soon as it passes its limit", async () => {
  let sent = 0, cancelled = false;
  const endless = () => new Response(new ReadableStream({ pull(controller) { sent += 1000; controller.enqueue(new Uint8Array(1000).fill(32)); }, cancel() { cancelled = true; } }));
  await assert.rejects(readJson(endless(), { maxBytes: 5000, tooLarge: "Too big" }), (error) => error.limit === "response-size" && /Too big/.test(error.message));
  assert.ok(cancelled && sent < 10000);
  await assert.rejects(readBuffer(new Response("12345678", { headers: { "content-length": "8" } }), { maxBytes: 4, tooLarge: "Too big" }), /Too big/);
  assert.deepEqual(await readJson(new Response('{"é":1}'), { maxBytes: 100 }), { é: 1 });
  assert.equal(new TextDecoder().decode(await readBuffer(new Response("abc"), { maxBytes: 3 })), "abc");
});

test("the size estimate stays close to what outlines were measured to use", () => {
  const ring = Array.from({ length: 200 }, (_, index) => [index / 10, index / 20]);
  const features = Array.from({ length: 300 }, (_, id) => ({ type: "Feature", id, properties: { name: `Place ${id}`, count: id }, geometry: { type: "Polygon", coordinates: [ring] } }));
  // Measured on county outlines: about 75 to 95 bytes a vertex once parsed (docs/memory-management-validation.md).
  const each = estimateFeaturesBytes(features) / (300 * 200);
  assert.ok(each > 75 && each < 115, `${each} bytes a vertex`);
  assert.equal(estimateFeaturesBytes([]), 0);
});

test("the manager adds up owners, frees caches when nearly full, and speaks only if that was not enough", () => {
  const events = new EventBus();
  const pressure = [];
  events.subscribe("memory:pressure", (state) => pressure.push(state.usedBytes));
  let now = 0;
  const manager = new ResourceManager({ events, storage: memoryStorage(), session: memoryStorage(), environment: phone, performanceRef: {}, now: () => now });
  const held = { data: 200 * MIB, cache: 110 * MIB };
  manager.register("map", { report: () => [{ id: "a", label: "Data", bytes: held.data }, { id: "b", label: "Cache", bytes: held.cache }], trim: () => { held.cache = 0; return ["map tiles"]; } });
  manager.register("broken", { report: () => { throw new Error("gone"); } });
  const warn = console.warn; console.warn = () => {};
  try {
    assert.equal(manager.check().level, "healthy", "the cache made room");
    assert.deepEqual(pressure, []);
    held.data = 310 * MIB;
    now = 60_000;
    assert.equal(manager.check().level, "high");
    assert.equal(pressure.length, 1);
    manager.check();
    assert.equal(pressure.length, 1, "said once, not at every check");
  } finally { console.warn = warn; }
});

test("a page closed while on screen starts lighter; a normal reload or a hidden page does not", () => {
  const storage = memoryStorage();
  const session = memoryStorage();
  let now = 1_000_000;
  const start = () => { const view = page(); const manager = new ResourceManager({ events: new EventBus(), storage, session, environment: phone, now: () => now }); manager.start(view); return { manager, view }; };
  const first = start();
  assert.equal(first.manager.recoveredFrom, null);
  // No pagehide: the browser ended the page.
  now += 5000;
  const second = start();
  assert.equal(second.manager.recoveredFrom, "crash");
  assert.equal(second.manager.limits.tier, "minimal");
  second.view.fire("pagehide");
  const third = start();
  assert.equal(third.manager.recoveredFrom, null);
  assert.equal(third.manager.limits.tier, "minimal", "the lighter setting lasts for this tab");
  third.manager.setMode("saver");
  assert.equal(third.manager.limits.tier, "low", "a person's choice ends it");
  third.view.fire("visibilitychange", "hidden");
  now += 1000;
  const fourth = start();
  assert.equal(fourth.manager.recoveredFrom, null, "closed in the background");
  assert.equal(fourth.manager.mode, "saver", "the choice is remembered");
  for (const { view } of [first, second, third, fourth]) view.fire("pagehide");
});

/** A map with the parts of MapLibre the memory work touches. */
function fakeMap() {
  const sources = new Map(), layers = new Map(), listeners = new Map(), canvasListeners = new Map();
  const canvas = { width: 780, height: 1200, style: {}, addEventListener: (type, listener) => canvasListeners.set(type, listener) };
  const prototype = {
    getSource: (id) => sources.get(id), addSource: (id, spec) => { sources.set(id, { ...spec, setData(data) { this.data = data; } }); },
    removeSource: (id) => sources.delete(id), addLayer: (spec) => layers.set(spec.id, spec), getLayer: (id) => layers.get(id), removeLayer: (id) => layers.delete(id),
    getStyle: () => ({ layers: [...layers.values()] }), setFilter() {}, setLayoutProperty() {}, setPaintProperty() {}, getPaintProperty() {}, setTerrain() {}, setSky() {}, getTerrain: () => null,
  };
  return Object.assign(Object.create(prototype), {
    sources, listeners, canvasListeners, style: { _loaded: true },
    getCanvas: () => canvas, getContainer: () => ({ clientWidth: 390, dataset: {} }), loaded: () => true, isStyleLoaded: () => true,
    on: (type, listener) => listeners.set(type, listener), once: (type, listener) => (type === "load" ? queueMicrotask(listener) : listeners.set(type, listener)),
    getBounds: () => ({ getWest: () => -10, getSouth: () => -10, getEast: () => 10, getNorth: () => 10 }), getZoom: () => 3, triggerRepaint() {}, remove() {},
    setStyle(style, { transformStyle }) { const next = transformStyle({ sources: {}, layers: [] }, style); sources.clear(); for (const [id, spec] of Object.entries(next.sources)) prototype.addSource(id, spec); listeners.get("style.load")?.(); },
  });
}

async function withEngine(limits, run, { answer } = {}) {
  const previous = { maplibregl: globalThis.maplibregl, fetch: globalThis.fetch };
  const map = fakeMap();
  const events = new EventBus();
  const messages = [];
  const lost = [];
  events.subscribe("app:error", ({ message }) => messages.push(message));
  events.subscribe("map:context-lost", (event) => lost.push(event));
  const requests = [];
  globalThis.maplibregl = { Map: function () { return map; } };
  globalThis.fetch = async (url, options) => {
    const target = new URL(options?.body ? `${url}?${options.body}` : url);
    requests.push(target);
    const json = answer?.(target) ?? { version: 8, sources: {}, layers: [] };
    return { ok: true, status: 200, json: async () => json };
  };
  const resources = { limits: { ...DEFAULT_LIMITS, terrain: false, ...limits } };
  const engine = new MaplibreEngine(events, null, { resources });
  try {
    await engine.initialize();
    await run({ engine, map, messages, lost, requests, events, resources });
  } finally { engine.destroy(); Object.assign(globalThis, previous); }
}

/** A point service of `total` features, 1,000 a page. */
const service = (total, { text = 10 } = {}) => (url) => {
  if (!url.pathname.includes("FeatureServer")) return null;
  const params = url.searchParams;
  if (!url.pathname.endsWith("/query")) return { id: 0, name: "Trees", type: "Feature Layer", geometryType: "esriGeometryPoint", objectIdField: "OBJECTID", maxRecordCount: 1000, advancedQueryCapabilities: { supportsPagination: true }, fields: [{ name: "OBJECTID", type: "esriFieldTypeOID" }] };
  const matching = params.get("where") === "1=1" ? total : 1500;
  if (params.get("returnCountOnly")) return { count: matching };
  const from = Number(params.get("resultOffset")), size = Math.min(Number(params.get("resultRecordCount")), matching - from);
  return { type: "FeatureCollection", properties: { exceededTransferLimit: from + size < matching }, features: Array.from({ length: Math.max(0, size) }, (_, index) => ({ type: "Feature", id: from + index + 1, properties: { OBJECTID: from + index + 1, note: "x".repeat(text) }, geometry: { type: "Point", coordinates: [0, 0] } })) };
};
const LAYER = "https://example.com/arcgis/rest/services/Trees/FeatureServer/0";

test("a phone holds part of a large layer, says so, and still opens it from a shared link", async () => {
  await withEngine({ previewFeatures: 3000 }, async ({ engine, messages, events }) => {
    const layers = createLayersApi({ mapController: engine, events, loadLayer: (config) => loadSharedLayer(engine, config) });
    const [layer] = await loadSharedLayer(engine, { url: LAYER, title: "Trees" });
    assert.equal(layers.list()[0].truncated, true, "scripts are told the count is partial");
    assert.equal(layer.truncated, true);
    assert.equal((await engine.queryFeatureCount(layer.uid)), 3000);
    assert.match(messages.join("\n"), /first 3,000 of 8,000 features to stay within this device's memory/);
    await assert.rejects(engine.loadLayer(layer.uid), /this device holds only the first 3,000/, "a chart still needs all of it");
  }, { answer: service(8000) });
});

test("a map link opens a layer over the feature limit with the features it holds, and still reports one that fails", async () => {
  const large = service(60000);
  const broken = LAYER.replace("Trees", "Broken");
  const answer = (url) => (url.pathname.includes("/Broken/") ? { error: { code: 500, message: "Service not started" } } : large(url));
  await withEngine({ previewFeatures: 3000 }, async ({ engine, events }) => {
    const notices = [];
    events.subscribe("app:error", (event) => notices.push(event));
    const layers = createLayersApi({ mapController: engine, events, loadLayer: (config) => loadSharedLayer(engine, config) });
    const shown = [];
    const mapSpec = createMapSpecApi({ layers, camera: { set: async () => ({}), get: () => ({}) }, mapController: engine, issues: [], host: { showIssues: (list) => shown.push(list) } });
    const open = (urls) => mapSpec.load({ version: 1, camera: { fit: "none" }, layers: urls.map((url) => ({ url, type: "feature", title: url === broken ? "Broken" : "Trees" })) }).ready;

    const whole = await open([LAYER]);
    assert.deepEqual(whole.issues, []);
    assert.deepEqual(shown, [], "no dialog for a layer that is on the map");
    assert.deepEqual(whole.layers.map((layer) => [layer.title, layer.truncated, layer.featureCount]), [["Trees", true, 3000]]);
    assert.deepEqual(notices.map(({ message, notice }) => [message, notice]), [["Trees: showing the first 3,000 features. Add a filter to see the rest.", true]], "a plain notice says it is cut short");

    const mixed = await open([LAYER, broken]);
    assert.deepEqual(mixed.issues.map((issue) => [issue.level, issue.code, issue.path]), [["error", "LAYER_LOAD_FAILED", "layers[1]"]]);
    assert.equal(shown.length, 1);

    await assert.rejects(loadSharedLayer(engine, { url: LAYER, title: "Trees" }), /feature limit/, "a briefing still needs every feature");
  }, { answer });
});

test("layers.list() counts features once they have arrived, and again when they change", async () => {
  const ROOT = LAYER.replace(/\/0$/, "");
  let total = 2000;
  const answer = (url) => (url.pathname.endsWith("/FeatureServer") ? { layers: [{ id: 0, name: "Oaks", type: "Feature Layer" }, { id: 1, name: "Elms", type: "Feature Layer" }] } : service(total)(url));
  await withEngine({ previewFeatures: 3000 }, async ({ engine, events }) => {
    const layers = createLayersApi({ mapController: engine, events, loadLayer: (config) => loadSharedLayer(engine, config) });
    const counts = () => layers.list().map((layer) => layer.featureCount);
    const settled = async () => { for (const layer of engine.getLayers()) await engine.loadLayer(layer.uid, { allowTruncated: true }); await new Promise((resolve) => setTimeout(resolve, 0)); };

    // Every layer of a service, not only the first.
    await layers.add(ROOT, { type: "feature", zoomTo: false });
    await settled();
    assert.deepEqual(counts(), [2000, 2000]);
    for (const layer of layers.list()) layers.remove(layer.id);

    // Added from the app rather than through layers.add: unknown while it loads, never 0.
    const { uid } = await engine.addService({ url: LAYER, title: "Trees" });
    assert.deepEqual(counts(), [null]);
    await settled();
    assert.deepEqual(counts(), [2000]);

    // Refreshed after the publisher added more than the map holds.
    total = 8000;
    await engine.refreshLayer(uid);
    await settled();
    assert.deepEqual(counts(), [3000]);

    // A filter on a layer held in part is answered by the service.
    assert.equal((await layers.update(uid, { where: "OBJECTID < 1501" })).featureCount, null, "not a count of the features the filter replaces");
    await settled();
    assert.deepEqual(counts(), [1500]);
  }, { answer });
});

test("layers share one memory budget, and a filtered layer that runs out asks its service instead", async () => {
  const big = { text: 1000 };
  await withEngine({ featureBytes: 6 * MIB }, async ({ engine, requests }) => {
    const layer = await engine.addService({ url: LAYER, title: "Trees" });
    await engine.loadLayer(layer.uid, { allowTruncated: "device" });
    const first = await engine.queryFeatureCount(layer.uid);
    assert.ok(first >= 1000 && first < 8000, `${first} features fit`);
    const second = await engine.addService({ url: LAYER, title: "More trees" });
    await engine.loadLayer(second.uid, { allowTruncated: "device" });
    assert.ok(await engine.queryFeatureCount(second.uid) <= 1000, "only the first page once the budget is used");
    engine.removeLayer(second.uid);
    requests.length = 0;
    engine.setDefinitionExpression(layer.uid, "OBJECTID < 1501");
    await engine.loadLayer(layer.uid, { allowTruncated: true });
    assert.ok(requests.some((url) => url.searchParams.get("where") === "OBJECTID < 1501"), "the filter went to the service");
  }, { answer: service(8000, big) });
});

test("a refresh during the first load does not leave part of a layer looking whole", async () => {
  await withEngine({}, async ({ engine }) => {
    const layer = await engine.addService({ url: LAYER, title: "Trees" });
    await engine.refreshLayer(layer.uid);
    assert.equal(await engine.queryFeatureCount(layer.uid), 8000);
    assert.equal(engine.getLayer(layer.uid).truncated, false);
  }, { answer: service(8000) });
});

test("a hidden layer gives back its drawing copy, keeps its data, and draws again when shown", async () => {
  await withEngine({ parkHidden: true }, async ({ engine, map }) => {
    const layer = await engine.addService({ url: LAYER, title: "Trees" });
    await engine.loadLayer(layer.uid);
    const source = map.sources.get(`gismap-${layer.uid}`);
    const size = () => engine.memoryUsage().find((row) => row.id === layer.uid).bytes;
    const shown = size();
    engine.setVisibility(layer.uid, false);
    assert.equal(source.data.features.length, 8000, "not at once");
    assert.deepEqual(engine.trimMemory("background"), ["drawing copies of hidden layers"]);
    assert.equal(source.data.features.length, 0);
    assert.ok(size() < shown / 2);
    assert.equal(await engine.queryFeatureCount(layer.uid), 8000);
    engine.setVisibility(layer.uid, true);
    assert.equal(source.data.features.length, 8000);
  }, { answer: service(8000, { text: 400 }) });
});

test("a lost graphics context does not break layer work, and the map is rebuilt when it returns", async () => {
  await withEngine({}, async ({ engine, map, lost, events }) => {
    const kept = await engine.addService({ url: LAYER, title: "Kept" });
    const gone = await engine.addService({ url: LAYER, title: "Removed" });
    await engine.loadLayer(gone.uid);
    const getSource = map.getSource;
    // MapLibre throws from these while it has no style.
    Object.getPrototypeOf(map).getSource = () => { throw new TypeError("null style"); };
    map.style = null;
    map.listeners.get("webglcontextlost")();
    assert.deepEqual(lost, [{ waiting: true }]);
    engine.setVisibility(kept.uid, false);
    engine.setOpacity(kept.uid, 0.5);
    engine.removeLayer(gone.uid);
    await assert.rejects(engine.captureImage(), /lost its graphics memory/);
    Object.getPrototypeOf(map).getSource = getSource;
    map.style = { _loaded: true };
    const restored = new Promise((resolve) => events.subscribe("map:context-restored", resolve));
    map.canvasListeners.get("webglcontextrestored")();
    map.listeners.get("webglcontextrestored")();
    await restored;
    assert.equal(Object.hasOwn(map, "getSource"), false, "MapLibre's own methods are back");
    assert.ok(map.getSource(`gismap-${kept.uid}`));
    assert.equal(map.getSource(`gismap-${gone.uid}`), undefined);
  }, { answer: service(2000) });
});

/** A deck.gl stand-in: records the overlays made and the views they draw. */
function fakeDeck(overlays) {
  class Shape { constructor(props) { Object.assign(this, props); } }
  return { ArcLayer: Shape, ColumnLayer: Shape, SolidPolygonLayer: Shape, MapLibreOverlay: class { layers = []; constructor() { overlays.push(this); } setProps({ layers }) { this.layers = layers; } } };
}

test("a 3D view is counted, rests with its hidden layer, and is rebuilt on a new graphics context", async () => {
  const previous = globalThis.deck;
  const overlays = [];
  globalThis.deck = fakeDeck(overlays);
  try {
    await withEngine({ parkHidden: true }, async ({ engine, map, events }) => {
      const controls = new Set();
      const container = { style: {} };
      Object.assign(map, { addControl: (control) => controls.add(control), removeControl: (control) => controls.delete(control), getCanvasContainer: () => container });
      const layer = await engine.addService({ url: LAYER, title: "Trees" });
      await engine.loadLayer(layer.uid);
      const size = () => engine.memoryUsage().find((row) => row.id === layer.uid).bytes;
      const flat = size();
      await engine.setLayerView3d(layer.uid, { type: "columns" });
      assert.equal(overlays[0].layers.length, 1);
      assert.ok(size() > flat, "the view is in the total");
      engine.setVisibility(layer.uid, false);
      engine.trimMemory("background");
      assert.equal(overlays[0].layers.length, 0, "given back while hidden");
      engine.setVisibility(layer.uid, true);
      await new Promise((resolve) => setTimeout(resolve, 200));
      assert.equal(overlays[0].layers.length, 1, "built again when shown");

      map.listeners.get("webglcontextlost")();
      assert.equal(controls.has(overlays[0]), false, "the old overlay is off the map");
      assert.equal(container.style.pointerEvents, "none", "touches would draw with the style that is gone");
      const restored = new Promise((resolve) => events.subscribe("map:context-restored", resolve));
      map.canvasListeners.get("webglcontextrestored")();
      map.listeners.get("webglcontextrestored")();
      await restored;
      assert.equal(overlays.length, 2);
      assert.equal(overlays[1].layers.length, 1, "drawn on the new context");
      assert.equal(container.style.pointerEvents, "");
    }, { answer: service(8000, { text: 400 }) });
  } finally { if (previous === undefined) delete globalThis.deck; else globalThis.deck = previous; }
});

test("closing a 3D overlay after a graphics loss leaves nothing of deck.gl behind", () => {
  const off = [];
  // As deck.gl leaves a context: its own data, and methods it wrapped.
  const gl = Object.assign(Object.create({ useProgram: () => "the browser's" }), { luma: { device: {} }, lumaState: {}, useProgram: () => "deck.gl's", other: 1 });
  const map = { addControl() {}, on() {}, off: (type) => off.push(type), removeControl() { throw new Error("context lost"); }, getCanvas: () => ({ getContext: () => gl }) };
  const host = new DeckHost({ map, deck: fakeDeck([]) });
  const warn = console.warn; console.warn = () => {};
  try { host.destroy(); } finally { console.warn = warn; }
  assert.deepEqual(off.sort(), ["moveend", "terrain"]);
  assert.equal(host.size, 0);
  assert.deepEqual([Object.keys(gl), gl.useProgram()], [["other"], "the browser's"], "a new overlay starts clean");
});

test("full resolution is held only while a picture needs it", async () => {
  const before = globalThis.devicePixelRatio;
  globalThis.devicePixelRatio = 3;
  try {
    await withEngine({ pixelRatio: 2 }, async ({ engine, map }) => {
      const ratios = [];
      map.setPixelRatio = (ratio) => ratios.push(ratio);
      engine.holdFullResolution(700)();
      assert.deepEqual(ratios, [], "the canvas is already wide enough");
      const one = engine.holdFullResolution(1200), two = engine.holdFullResolution(1200);
      one(); one();
      assert.deepEqual(ratios, [3], "still held by the other");
      two();
      assert.deepEqual(ratios, [3, 2]);
    });
  } finally { if (before === undefined) delete globalThis.devicePixelRatio; else globalThis.devicePixelRatio = before; }
});

test("removing a 3D layer frees its pictures as well as its shapes", () => {
  const freed = [];
  const texture = { isTexture: true, image: { width: 100, height: 100 }, dispose: () => freed.push("texture") };
  const mesh = { geometry: { attributes: { position: { count: 10, array: new Float32Array(30) } }, dispose: () => freed.push("geometry") }, material: { map: texture, dispose: () => freed.push("material") } };
  const map = { getLayer: () => null, addLayer() {}, triggerRepaint() {} };
  const host = new ThreeHost({ map, THREE: {} });
  host.add("model", { scene: { traverse: (visit) => visit(mesh) } });
  assert.equal(host.bytes("model"), 2 * 120 + 80_000);
  assert.equal(host.releaseHidden(), 0);
  host.remove("model");
  assert.deepEqual(freed.sort(), ["geometry", "material", "texture"]);
});

test("the panel says plainly what was freed", () => {
  assert.match(freedNote({ freed: [], before: 5, after: 5 }), /Nothing spare/);
  assert.match(freedNote({ freed: ["map tiles kept off screen"], before: 50 * MIB, after: 20 * MIB }), /about 30 MB\. Your layers and styles are unchanged/);
});
