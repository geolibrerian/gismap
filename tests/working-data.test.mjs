import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EventBus } from '../js/events.js';
import { SelectionStore } from '../js/data/selection-store.js';
import { WorkingStore } from '../js/data/working-store.js';
import { GeoJSONWriter } from '../js/data/output-writer.js';

const feature = (id) => ({ type: 'Feature', id, properties: { OID: id }, geometry: { type: 'Point', coordinates: [1, 2] } });
test('selection persists across identify, paging and filter events and snapshots do not change', () => {
  const events = new EventBus();
  const selection = new SelectionStore(events, { limit: 3 });
  selection.update({ layerId: 'poles', objectIds: [1, '9007199254740993'] });
  const snapshot = selection.snapshot({ layerId: 'poles' });
  for (const event of ['identify:complete', 'layer:changed', 'table:open']) events.publish(event, {});
  selection.update({ layerId: 'poles', objectIds: [2], mode: 'add' });
  assert.deepEqual(snapshot.objectIds, [1, '9007199254740993']);
  assert.throws(() => selection.update({ layerId: 'poles', objectIds: [3], mode: 'add' }), /Too many/);
  assert.equal(selection.count('poles'), 3);
  selection.update({ layerId: 'poles', objectIds: [1], mode: 'subtract' });
  selection.update({ layerId: 'poles', objectIds: [2], mode: 'intersect' });
  assert.deepEqual(selection.snapshot({ layerId: 'poles' }).objectIds, [2]);
  events.publish('layer:removed', { uid: 'poles' });
  assert.equal(selection.count('poles'), 0);
});

test('GeoJSON writer keeps encoded chunks, enforces bytes/rows and aborts staging', async () => {
  const writer = new GeoJSONWriter({ maxFeatures: 2 });
  writer.write([feature(1)]); writer.write([feature('9007199254740993')]);
  assert.ok(writer.parts.every((part) => part instanceof Blob));
  const json = JSON.parse(await writer.finish().text());
  assert.equal(json.features[1].id, '9007199254740993');
  assert.equal(writer.parts, null);
  const limited = new GeoJSONWriter({ maxBytes: 60 });
  assert.throws(() => limited.write([feature(1)]), /memory budget/);
  limited.abort(); assert.equal(limited.parts, null);
  const rows = new GeoJSONWriter({ maxFeatures: 1 });
  assert.throws(() => rows.write([feature(1), feature(2)]), /feature limit/);
});

function host() {
  const events = new EventBus();
  const assets = new Map();
  let id = 0;
  const map = {
    addLocalFile: async (file, path) => { const uid = `local-${++id}`; assets.set(uid, { file, path }); return { uid }; },
    setTitle: (uid, title) => { assets.get(uid).title = title; },
    removeLayer: (uid) => { assets.delete(uid); },
  };
  return { map, assets, store: new WorkingStore(map, events) };
}
test('same-title outputs have unique files, own their bytes and retain independent lineage', async () => {
  const { store, assets } = host();
  const collection = { type: 'FeatureCollection', features: [feature(1)] };
  const a = await store.fromCollection(collection, { title: 'Buffer', operation: 'buffer', inputs: ['parent'] });
  collection.features[0].properties.OID = 99;
  const b = await store.fromCollection(collection, { title: 'Buffer', operation: 'buffer', inputs: ['parent'] });
  assert.notEqual(a.datasetId, b.datasetId);
  assert.notEqual(assets.get(a.layer.id).path, assets.get(b.layer.id).path);
  const saved = JSON.parse(await assets.get(a.layer.id).file.text());
  assert.equal(saved.features[0].properties.OID, 1);
  assert.deepEqual(saved.gismapWorking.inputs, ['parent']);
  assert.equal(saved.gismapWorking.complete, true);
});

test('empty outputs do not add layers and cancellation during attach removes staged output', async () => {
  const { store, map, assets } = host();
  const empty = await store.fromCollection({ features: [] });
  assert.equal(empty.layer, null);
  assert.equal(assets.size, 0);
  const add = map.addLocalFile;
  map.addLocalFile = async (...args) => { const result = await add(...args); store.cancel(); return result; };
  await assert.rejects(store.fromCollection({ features: [feature(1)] }), { name: 'AbortError' });
  assert.equal(assets.size, 0);
  assert.equal(store.active, null);
});

test('working-layer total budget refuses new extractions before allocation', async () => {
  const { store, map, assets } = host();
  map.getLayers = () => [{ uid: 'large' }];
  map.getLayerConfig = () => ({ workingDataset: { complete: true } });
  map.getLocalAsset = () => ({ size: 110 * 1024 * 1024 });
  map.getQueryableLayer = () => ({ uid: 'large', title: 'Large' });
  await assert.rejects(store.extract({ input: 'large' }), /session memory budget/);
  assert.equal(assets.size, 0);
  assert.equal(store.active, null);
});

test('metadata in reopened output is bounded and excludes unknown data/credentials', async () => {
  const { workingMetadata } = await import('../js/data/working-metadata.js');
  const value = workingMetadata({ datasetId: 'abc-123', title: 'x'.repeat(1000), complete: false, features: [feature(1)], token: 'secret', inputs: ['parent'] });
  assert.equal(value.title.length, 160);
  assert.equal(value.complete, false);
  assert.equal('features' in value, false);
  assert.equal('token' in value, false);
});

test('real export worker emits chunked GeoJSON and reports conversion limits', async () => {
  const old = globalThis.self;
  let receive;
  const messages = [];
  globalThis.self = { addEventListener: (_type, listener) => { receive = listener; }, postMessage: (message) => messages.push(message) };
  try {
    await import('../js/export/export-worker.js?test=working-data');
    const send = (data) => receive({ data });
    send({ type: 'start', id: 'a', format: 'geojson' });
    send({ type: 'batch', id: 'a', features: [feature(1)] });
    send({ type: 'batch', id: 'a', features: [feature('9007199254740993')] });
    send({ type: 'finish', id: 'a' });
    assert.deepEqual(messages.map((item) => item.type), ['progress', 'progress', 'complete']);
    const complete = messages.at(-1);
    assert.equal(complete.featureCount, 2);
    assert.equal('collection' in complete, false);
    assert.equal(JSON.parse(await complete.blob.text()).features[1].id, '9007199254740993');
    send({ type: 'start', id: 'b', format: 'shapefile' });
    send({ type: 'batch', id: 'b', features: Array.from({ length: 100001 }, (_, i) => feature(i)) });
    assert.equal(messages.at(-1).type, 'error');
    assert.match(messages.at(-1).message, /limited to 100,000 features and 512 MB.*GeoJSON/);
    // A Shapefile keeps 254 bytes of a text and drops the rest, so only the file's own size counts.
    const heavy = Array(4).fill({ ...feature(1), properties: { note: 'x'.repeat(65 * 1024 * 1024) } });
    for (const [format, outcome] of [['shapefile', 'progress'], ['kml', 'error']]) {
      send({ type: 'start', id: format, format, fileName: 'heavy' });
      send({ type: 'batch', id: format, features: heavy });
      assert.equal(messages.at(-1).type, outcome, format);
      if (format === 'shapefile') send({ type: 'finish', id: format });
    }
    const zipped = messages.find((item) => item.type === 'complete' && item.id === 'shapefile');
    assert.equal(zipped.blob.type, 'application/zip');
    assert.equal(zipped.featureCount, 4);
  } finally { globalThis.self = old; }
});

test('same-title outputs package and reopen independently through the real MapLibre local adapter', async () => {
  const { MaplibreEngine } = await import('../js/engines/maplibre/maplibre-engine.js');
  const { ProjectManager } = await import('../js/project.js');
  const events = new EventBus();
  const makeMap = () => {
    const engine = new MaplibreEngine(events);
    engine.map = { addSource() {}, removeSource() {}, getSource: () => ({ setData() {} }), isStyleLoaded: () => true, addLayer() {}, getLayer: () => null, setFilter() {}, setLayoutProperty() {}, setPaintProperty() {}, setLayerZoomRange() {} };
    const map = { getBasemapId: () => 'topo', getDefaultBasemapId: () => 'topo', getGroundId: () => 'world-elevation', getEngineId: () => 'maplibre', getViewState: () => ({ center: [0, 0], zoom: 3 }),
      setDefaultBasemap() {}, setBasemap() {}, setGround() {}, restoreView: async () => {} };
    for (const method of ['addLocalFile', 'getLayers', 'getLayerConfig', 'getLocalAsset', 'setTitle', 'removeLayer', 'clearOperationalLayers', 'setVisibility', 'setOpacity', 'setDefinitionExpression', 'queryFeatures']) map[method] = engine[method].bind(engine);
    map.getAllLayerConfigs = () => engine.getLayers().map((layer) => engine.getLayerConfig(layer));
    return map;
  };
  const map = makeMap();
  const store = new WorkingStore(map, events);
  const parent = await map.addLocalFile(new File([JSON.stringify({ type: 'FeatureCollection', features: [feature(7)] })], 'parent.geojson'));
  await store.fromCollection({ features: [feature(1)] }, { title: 'Buffer', inputs: [parent.uid] });
  await store.fromCollection({ features: [feature(2)] }, { title: 'Buffer', inputs: [parent.uid] });
  map.removeLayer(parent.uid);
  const entries = new Map();
  const oldZip = globalThis.JSZip;
  globalThis.JSZip = class {
    file(path, value) { entries.set(path, value); }
    async generateAsync() { return new Blob(['test archive']); }
  };
  try {
    await new ProjectManager(events, map).createPackage();
    const project = JSON.parse(entries.get('project.json'));
    assert.equal(project.layers.length, 2);
    assert.notEqual(project.layers[0].projectPath, project.layers[1].projectPath);
    const files = new Map([...entries].filter(([, value]) => value instanceof File));
    const reopened = makeMap();
    const loaded = await new ProjectManager(events, reopened).load(project, files);
    assert.deepEqual(loaded.missingFiles, []);
    assert.deepEqual(reopened.getLayers().map((layer) => layer.title), ['Buffer', 'Buffer']);
    const originalIds = [];
    for (const layer of reopened.getLayers()) {
      const result = await reopened.queryFeatures(layer.uid, { outFields: ['*'], returnGeometry: true });
      originalIds.push(result.features[0].attributes.OID);
      assert.equal(reopened.getLayerConfig(layer).workingDataset.complete, true);
    }
    assert.deepEqual(originalIds, [1, 2]);
  } finally { globalThis.JSZip = oldZip; }
});
