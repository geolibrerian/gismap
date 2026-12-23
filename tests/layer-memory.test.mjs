// Layers give back what they hold: removing one, changing its filter or closing the
// engine cancels its requests, and nothing keeps its features afterwards.
import assert from "node:assert/strict";
import test from "node:test";
import v8 from "node:v8";
import vm from "node:vm";
import { MaplibreEngine } from "../js/engines/maplibre/maplibre-engine.js";
import { fetchFeatures } from "../js/engines/maplibre/arcgis-service.js";
import { createLoadProgress } from "../js/load-progress.js";

const URL_A = "https://x.org/arcgis/rest/services/Fires/FeatureServer/0";
const tick = (ms = 5) => new Promise((resolve) => setTimeout(resolve, ms));

/** An engine on a stand-in map, and a service whose feature pages wait until released (or cancelled). */
function setup(context, { count = 3000 } = {}) {
  const published = [];
  const engine = new MaplibreEngine({ publish: (topic, payload) => published.push([topic, payload]) });
  engine.map = { addSource() {}, removeSource() {}, removeLayer() {}, remove() {}, getSource: () => null, isStyleLoaded: () => true, addLayer() {}, getLayer: () => null, setFilter() {}, setLayoutProperty() {}, setPaintProperty() {}, setLayerZoomRange() {} };
  const pages = [];
  const realFetch = globalThis.fetch;
  context.after(() => { globalThis.fetch = realFetch; });
  globalThis.fetch = async (url, { signal } = {}) => {
    const query = new URL(url).searchParams;
    const answer = (body) => ({ ok: true, status: 200, json: async () => body });
    if (query.has("returnCountOnly")) return answer({ count });
    if (!/\/query$/.test(new URL(url).pathname)) return answer({ type: "Feature Layer", name: "Fires", geometryType: "esriGeometryPolygon", objectIdField: "OBJECTID", fields: [{ name: "OBJECTID", type: "esriFieldTypeOID" }], maxRecordCount: 1000, advancedQueryCapabilities: { supportsPagination: true } });
    const start = Number(query.get("resultOffset") || 0);
    const page = { start, where: query.get("where"), aborted: false };
    pages.push(page);
    return new Promise((resolve, reject) => {
      page.release = () => resolve(answer({ type: "FeatureCollection", features: Array.from({ length: Math.min(1000, count - start) }, (_, i) => ({ type: "Feature", id: start + i + 1, geometry: { type: "Polygon", coordinates: [[[0, 0], [1, 0], [1, 1], [0, 0]]] }, properties: { OBJECTID: start + i + 1 } })) }));
      signal?.addEventListener("abort", () => { page.aborted = true; reject(new DOMException("Cancelled", "AbortError")); }, { once: true });
    });
  };
  /** Answers every page as it is asked for, until none is waiting. */
  const releaseAll = async () => { for (let i = 0; i < pages.length || i < 1; i += 1) { pages[i]?.release(); await tick(); } };
  const errors = () => published.filter(([topic]) => topic === "app:error");
  return { engine, pages, releaseAll, errors };
}

for (const [how, stop] of [
  ["removing the layer", (engine, layer) => engine.removeLayer(layer.uid)],
  ["clearing the map", (engine) => engine.clearOperationalLayers()],
  ["closing the engine", (engine) => engine.destroy()],
]) {
  test(`${how} cancels its download, asks for no more pages and reports no error`, async (context) => {
    const { engine, pages, errors } = setup(context);
    const layer = await engine.addService({ url: URL_A, serviceType: "arcgis-auto" });
    await tick();
    assert.ok(pages.length > 0, "the download is under way");
    await stop(engine, layer);
    const asked = pages.length;
    await tick(20);
    assert.ok(pages.every((page) => page.aborted));
    assert.equal(pages.length, asked);
    assert.deepEqual(errors(), []);
  });
}

test("line and polygon layers are downloaded once, a few pages at a time", async (context) => {
  const { engine, pages, releaseAll } = setup(context, { count: 9000 });
  const layer = await engine.addService({ url: URL_A, serviceType: "arcgis-auto" });
  await tick();
  assert.ok(pages.length <= 4, `${pages.length} pages at once`);
  await releaseAll();
  await engine.loadLayer(layer.uid);
  const starts = pages.map((page) => page.start);
  assert.equal(new Set(starts).size, starts.length, "no page is asked for twice");
  assert.equal(await engine.queryFeatureCount(layer.uid, {}), 9000);
});

test("refreshing a layer that is still loading waits for it, so no part-loaded layer looks whole", async (context) => {
  const { engine, pages, releaseAll } = setup(context);
  const layer = await engine.addService({ url: URL_A, serviceType: "arcgis-auto" });
  await tick();
  const refreshed = engine.refreshLayer(layer.uid);
  await tick();
  assert.ok(pages.every((page) => !page.aborted));
  await releaseAll();
  await refreshed;
  await engine.loadLayer(layer.uid);
  assert.equal(await engine.queryFeatureCount(layer.uid, {}), 3000);
});

test("a second refresh replaces the first, quietly", async (context) => {
  const { engine, pages, releaseAll, errors } = setup(context, { count: 500 });
  const layer = await engine.addService({ url: URL_A, serviceType: "arcgis-auto" });
  await tick();
  await releaseAll();
  await engine.loadLayer(layer.uid);
  const first = engine.refreshLayer(layer.uid);
  await tick();
  const second = engine.refreshLayer(layer.uid);
  await tick();
  assert.equal(pages.filter((page) => page.aborted).length, 1);
  await releaseAll();
  await Promise.all([first, second]);
  assert.deepEqual(errors(), []);
  assert.equal(await engine.queryFeatureCount(layer.uid, {}), 500);
});

test("a cancelled page is not asked for again in another format", async () => {
  const controller = new AbortController();
  let calls = 0;
  const pending = fetchFeatures({ url: URL_A, paginated: true, maxRecordCount: 10 }, {
    signal: controller.signal,
    fetchImpl: (_url, { signal }) => { calls += 1; return new Promise((_resolve, reject) => signal.addEventListener("abort", () => reject(new DOMException("Cancelled", "AbortError")), { once: true })); },
  });
  await tick();
  const asked = calls;
  controller.abort();
  await assert.rejects(pending, { name: "AbortError" });
  assert.equal(calls, asked);
});

test("the loading strip keeps counts, not the features it was told about", async () => {
  v8.setFlagsFromString("--expose-gc");
  const gc = vm.runInNewContext("gc");
  const topics = new Map();
  const events = { subscribe: (topic, handler) => topics.set(topic, handler) };
  const strip = createLoadProgress({ events, mapController: {}, documentRef: { querySelector: () => null } });
  const held = (() => {
    const features = Array.from({ length: 1000 }, (_, id) => ({ id }));
    topics.get("layer:progress")({ uid: "a", loaded: 1000, total: 1000, done: true, features });
    return new WeakRef(features);
  })();
  await tick();
  gc();
  assert.equal(held.deref(), undefined);
  assert.ok(strip);
});
