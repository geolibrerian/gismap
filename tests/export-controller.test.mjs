import assert from 'node:assert/strict';
import { test, beforeEach, afterEach } from 'node:test';
import { ExportController } from '../js/export/export-controller.js';

const deferred = () => {
  let resolve, reject;
  const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
};
const tick = () => new Promise((resolve) => setImmediate(resolve));
class FakeWorker extends EventTarget {
  static instances = [];
  static acknowledge = true;
  static finish = true;
  constructor() { super(); this.messages = []; FakeWorker.instances.push(this); }
  postMessage(message) {
    this.messages.push(message);
    if (message.type === 'batch' && FakeWorker.acknowledge) this.reply('progress', message.id);
    if (message.type === 'finish' && FakeWorker.finish) this.reply('complete', message.id, { blob: new Blob(['{}']), featureCount: 2 });
  }
  reply(type, id, extra = {}) { this.dispatchEvent(new MessageEvent('message', { data: { type, id, ...extra } })); }
  terminate() { this.terminated = true; }
}
let downloads, saved;
beforeEach(() => {
  saved = { Worker: globalThis.Worker, document: globalThis.document, JSZip: globalThis.JSZip, setTimeout: globalThis.setTimeout };
  downloads = 0;
  FakeWorker.instances = []; FakeWorker.acknowledge = true; FakeWorker.finish = true;
  globalThis.Worker = FakeWorker;
  globalThis.document = { createElement: () => ({ click() { downloads++; } }) };
  globalThis.setTimeout = (callback, delay) => saved.setTimeout(callback, delay).unref();
});
afterEach(() => Object.assign(globalThis, saved));
function setup(overrides = {}) {
  const events = [];
  const layer = { uid: 'poles', title: 'Poles', objectIdQueryable: true, objectIdField: 'OBJECTID', maxRecordCount: 1, paginated: false };
  const map = {
    getLayer: () => layer, getQueryableLayer: () => layer, loadLayer: async () => layer,
    getViewExtent: () => ({ xmin: 1, ymin: 2, xmax: 3, ymax: 4 }),
    queryFeatureCount: async () => 2,
    queryObjectIds: async () => [1, 2],
    queryFeatures: async (_uid, query) => ({ features: query.objectIds.map((id) => ({ attributes: { OBJECTID: id }, geometry: { type: 'point', x: id, y: 0 } })) }),
    ...overrides,
  };
  return { controller: new ExportController({ publish: (type, payload) => events.push({ type, ...payload }) }, map), events, map, layer };
}

test('reserves job during preparation and cancels without waiting for the preview', async () => {
  const pending = deferred();
  const { controller, events } = setup({ loadLayer: () => pending.promise });
  const running = controller.exportLayer({ uid: 'poles' });
  await assert.rejects(controller.exportLayer({ uid: 'poles' }), /already running/);
  assert.equal(controller.cancel(), true);
  assert.equal(await running, null);
  pending.reject(new Error('late preview failure'));
  await tick();
  assert.equal(FakeWorker.instances.length, 0);
  assert.deepEqual(events.map((e) => e.type), ['export:start', 'export:cancelled']);
});

test('cancels a request even when the adapter ignores the signal; no late batches', async () => {
  const pending = deferred();
  let signal;
  const { controller, events } = setup({ queryFeatures: (_uid, _query, options) => { signal = options.signal; return pending.promise; } });
  const running = controller.exportLayer({ uid: 'poles' });
  await tick();
  controller.cancel();
  assert.equal(signal.aborted, true);
  assert.equal(await running, null);
  pending.resolve({ features: [] });
  await tick();
  assert.equal(FakeWorker.instances[0].messages.some((m) => m.type === 'batch'), false);
  assert.equal(events.some((e) => e.type === 'export:complete'), false);
});

test('worker acknowledgments bound outstanding batches and respect small service limits', async () => {
  FakeWorker.acknowledge = false;
  const queries = [];
  const { controller, map } = setup();
  const query = map.queryFeatures;
  map.queryFeatures = (...args) => { queries.push(args[1]); return query(...args); };
  const running = controller.exportLayer({ uid: 'poles' });
  await tick();
  const worker = FakeWorker.instances[0];
  assert.equal(queries.length, 1);
  assert.deepEqual(queries[0].objectIds, [1]);
  worker.reply('progress', worker.messages[0].id);
  await tick();
  assert.equal(queries.length, 2);
  controller.cancel();
  assert.equal(await running, null);
  assert.equal(worker.terminated, true);
});

test('cancelling worker packaging settles the caller', async () => {
  FakeWorker.finish = false;
  const { controller } = setup();
  const running = controller.exportLayer({ uid: 'poles' });
  await tick();
  assert.equal(FakeWorker.instances[0].messages.at(-1).type, 'finish');
  controller.cancel();
  assert.equal(await running, null);
  assert.equal(downloads, 0);
});

test('a Shapefile is converted in the worker, and cancelling that stops it', async () => {
  const { controller } = setup();
  assert.equal((await controller.exportLayer({ uid: 'poles', format: 'shapefile', fileName: 'My poles' })).featureCount, 2);
  assert.equal(FakeWorker.instances[0].messages[0].fileName, 'My-poles');
  assert.equal(downloads, 1);
  FakeWorker.finish = false;
  const running = controller.exportLayer({ uid: 'poles', format: 'shapefile' });
  await tick();
  const worker = FakeWorker.instances[1];
  assert.equal(worker.messages.at(-1).type, 'finish');
  controller.cancel();
  assert.equal(worker.terminated, true);
  assert.equal(await running, null);
  worker.reply('complete', worker.messages[0].id, { blob: new Blob(['zip']), featureCount: 2 });
  await tick();
  assert.equal(downloads, 1);
});

test('cancelling ZIP packaging prevents a late download and permits a new job', async () => {
  const pending = deferred();
  globalThis.JSZip = class { file() {} generateAsync() { return pending.promise; } };
  const { controller, events } = setup();
  const running = controller.exportLayer({ uid: 'poles', format: 'kmz' });
  await tick();
  controller.cancel();
  assert.equal(await running, null);
  const next = await controller.exportLayer({ uid: 'poles' });
  assert.equal(next.featureCount, 2);
  pending.resolve(new Blob(['zip']));
  await tick();
  assert.equal(downloads, 1);
  assert.equal(events.filter((e) => e.type === 'export:complete').length, 1);
});

test('early worker errors fail the job instead of hanging or becoming cancellations', async () => {
  FakeWorker.acknowledge = false;
  const { controller, events } = setup();
  const running = controller.exportLayer({ uid: 'poles' });
  const failed = assert.rejects(running, /worker broke/);
  await tick();
  const event = new Event('error');
  event.message = 'worker broke';
  FakeWorker.instances[0].dispatchEvent(event);
  await failed;
  assert.equal(controller.activeJob, null);
  assert.equal(events.filter((e) => e.type === 'export:error').length, 1);
  assert.equal(downloads, 0);
});

test('captures extent before preview loading and completes normal export', async () => {
  const pending = deferred();
  const extent = { xmin: 1, ymin: 2, xmax: 3, ymax: 4 };
  let captured;
  const { controller, layer, events } = setup({ loadLayer: () => pending.promise, getViewExtent: () => extent,
    queryObjectIds: async (_uid, query) => { captured = query.geometry; return [1, 2]; } });
  const running = controller.exportLayer({ uid: 'poles', scope: 'extent' });
  extent.xmin = 99;
  pending.resolve(layer);
  assert.equal((await running).featureCount, 2);
  assert.equal(captured.xmin, 1);
  assert.equal(downloads, 1);
  assert.equal(events.at(-1).type, 'export:complete');
});

test('truncated previews still fail closed until an independent provider is available', async () => {
  const { controller, events } = setup({ loadLayer: async () => { throw new Error('layer exceeds feature limit'); } });
  await assert.rejects(controller.exportLayer({ uid: 'poles' }), /feature limit/);
  assert.equal(events.at(-1).type, 'export:error');
  assert.equal(downloads, 0);
});

test('real MapLibre adapter exports all 42 filtered source matches while overview is still loading', async () => {
  const { MaplibreEngine } = await import('../js/engines/maplibre/maplibre-engine.js');
  const previousFetch = globalThis.fetch;
  const requests = [];
  globalThis.fetch = async (url, options = {}) => {
    const parsed = new URL(url);
    const params = options.body ? new URLSearchParams(options.body) : parsed.searchParams;
    requests.push(Object.fromEntries(params));
    if (!parsed.pathname.endsWith('/query')) return new Response(JSON.stringify({ type: 'Feature Layer', name: 'Poles', geometryType: 'esriGeometryPoint', objectIdField: 'OID', fields: [{ name: 'OID', type: 'esriFieldTypeOID' }], maxRecordCount: 7, advancedQueryCapabilities: { supportsPagination: true } }));
    if (params.has('returnCountOnly')) return new Response(JSON.stringify({ count: params.get('where') === '1=1' ? 75000 : 42 }));
    if (params.get('f') === 'geojson') return new Promise((_resolve, reject) => {
      options.signal?.addEventListener('abort', () => reject(new DOMException('Cancelled', 'AbortError')), { once: true });
    });
    const start = Number(params.get('resultOffset'));
    const num = Number(params.get('resultRecordCount'));
    return new Response(JSON.stringify({ features: Array.from({ length: Math.min(num, 42 - start) }, (_, i) => ({ attributes: { OID: 50001 + start + i }, geometry: { x: 1, y: 2 } })) }));
  };
  const engine = new MaplibreEngine({ publish() {} });
  engine.map = { addSource() {}, removeSource() {}, getSource: () => ({ setData() {} }), isStyleLoaded: () => true, addLayer() {}, getLayer: () => null, setFilter() {}, setLayoutProperty() {}, setPaintProperty() {}, setLayerZoomRange() {} };
  try {
    const layer = await engine.addService({ url: 'https://example.test/FeatureServer/0', definitionExpression: "CITY = 'Oakland'" });
    const controller = new ExportController({ publish() {} }, engine);
    const run = controller.exportLayer({ uid: layer.uid });
    engine.setDefinitionExpression(layer.uid, "CITY = 'Berkeley'");
    await run;
    const batches = FakeWorker.instances.at(-1).messages.filter((m) => m.type === 'batch');
    assert.equal(batches.reduce((sum, batch) => sum + batch.features.length, 0), 42);
    assert.equal(batches[0].features[0].id, 50001);
    const queries = requests.filter((q) => q.outFields && q.f === 'json');
    assert.ok(queries.every((q) => q.where.includes('Oakland')));
    assert.equal(requests.some((q) => q.returnIdsOnly), false);
    assert.equal(downloads, 1);
    engine.removeLayer(layer.uid);
  } finally { await engine.clearOperationalLayers(); globalThis.fetch = previousFetch; }
});
