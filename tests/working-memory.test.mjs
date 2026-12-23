import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ArcGISEngine } from '../js/engines/arcgis/arcgis-engine.js';
import { fetchFeatures } from '../js/engines/maplibre/arcgis-service.js';

function engineHost() {
  const engine = new ArcGISEngine({ publish() {} });
  const layers = [];
  engine.map = { allLayers: layers, layers: { get length() { return layers.length; }, toArray: () => [...layers], includes: (layer) => layers.includes(layer) },
    add: (layer) => layers.push(layer), remove: (layer) => { const i = layers.indexOf(layer); if (i >= 0) layers.splice(i, 1); } };
  let id = 0;
  engine.modules.GeoJSONLayer = class {
    constructor(options) { Object.assign(this, options); this.uid = `local-${++id}`; this.type = 'geojson'; }
    async load() {}
    destroy() { this.destroyed = true; }
  };
  return engine;
}
const input = () => new File([JSON.stringify({ type: 'FeatureCollection', features: [{ type: 'Feature', geometry: { type: 'Point', coordinates: [1, 2] }, properties: {} }] })], 'same.geojson');

test('ten ArcGIS add/remove cycles release owned Blob URLs and local files', async () => {
  const engine = engineHost();
  const create = URL.createObjectURL, revoke = URL.revokeObjectURL;
  const live = new Set();
  let next = 0;
  URL.createObjectURL = () => { const url = `blob:test-${++next}`; live.add(url); return url; };
  URL.revokeObjectURL = (url) => live.delete(url);
  try {
    for (let i = 0; i < 10; i++) {
      const layer = await engine.addLocalFile(input());
      assert.equal(live.size, 1);
      const raw = engine.map.allLayers[0];
      engine.removeLayer(layer.uid);
      assert.equal(raw.destroyed, true);
      assert.equal(live.size, 0);
      assert.equal(engine.localAssets.size, 0);
      assert.equal(engine.localAssetUrls.size, 0);
    }
    await engine.addLocalFile(input());
    await engine.addLocalFile(input());
    await engine.clearOperationalLayers();
    assert.equal(live.size, 0);
    assert.equal(engine.localAssets.size, 0);
  } finally { URL.createObjectURL = create; URL.revokeObjectURL = revoke; }
});

test('preview cancellation aborts the fetch and does not retry the format or request more pages', async () => {
  const controller = new AbortController();
  let calls = 0;
  const pending = fetchFeatures({ url: 'https://example.test/FeatureServer/0', paginated: true, maxRecordCount: 10 }, {
    signal: controller.signal,
    fetchImpl: (_url, options) => {
      calls++;
      return new Promise((_resolve, reject) => options.signal.addEventListener('abort', () => reject(new DOMException('Cancelled', 'AbortError')), { once: true }));
    },
  });
  await new Promise((resolve) => setImmediate(resolve));
  controller.abort();
  await assert.rejects(pending, { name: 'AbortError' });
  assert.equal(calls, 1);
});
