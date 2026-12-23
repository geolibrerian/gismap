import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { EventBus } from '../js/events.js';
import { MaplibreEngine } from '../js/engines/maplibre/maplibre-engine.js';
import { SelectionStore } from '../js/data/selection-store.js';
import { WorkingStore } from '../js/data/working-store.js';
import { createSpatialAnalysisApi } from '../js/spatial-analysis.js';

function host() {
  const events = new EventBus();
  const engine = new MaplibreEngine(events);
  engine.map = { addSource() {}, removeSource() {}, getSource: () => ({ setData() {} }), isStyleLoaded: () => true, addLayer() {}, getLayer: () => null, setFilter() {}, setLayoutProperty() {}, setPaintProperty() {}, setLayerZoomRange() {} };
  const mapController = { getEngineId: () => 'maplibre' };
  for (const name of ['addLocalFile', 'getLayer', 'getLayers', 'getQueryableLayer', 'getLayerConfig', 'getLocalAsset', 'setTitle', 'removeLayer', 'loadLayer', 'queryFeatures', 'queryFeatureCount', 'queryObjectIds', 'setDefinitionExpression']) mapController[name] = engine[name].bind(engine);
  mapController.selection = new SelectionStore(events);
  mapController.working = new WorkingStore(mapController, events);
  const layers = { get: (id) => { const layer = engine.getLayer(id); return { id: layer.uid, title: layer.title }; } };
  return { mapController, analysis: createSpatialAnalysisApi({ mapController, layers }) };
}
const file = (name, features) => new File([JSON.stringify({ type: 'FeatureCollection', features })], name, { type: 'application/geo+json' });

test('12 selected poles remain after parent removal, buffer by 100 metres, select parcels and reopen GeoJSON', async () => {
  const sandbox = {}; sandbox.globalThis = sandbox; sandbox.self = sandbox;
  vm.runInNewContext(readFileSync(new URL('../js/vendor/turf-7.4.0.min.js', import.meta.url), 'utf8'), sandbox);
  const previousTurf = globalThis.turf;
  globalThis.turf = sandbox.turf;
  try {
    const { mapController: map, analysis } = host();
    const points = Array.from({ length: 30 }, (_, i) => ({ type: 'Feature', properties: { OID: i + 1 }, geometry: { type: 'Point', coordinates: [i * 0.01, 0] } }));
    const source = await map.addLocalFile(file('poles.geojson', points));
    for (const ids of [[1, 2, 3, 4], [5, 6, 7, 8], [9, 10, 11, 12]]) map.selection.update({ layerId: source.uid, objectIds: ids, mode: 'add' });
    map.setDefinitionExpression(source.uid, 'OID > 20'); // Selected rows are now hidden.
    const selected = await map.working.extract({ input: map.selection.snapshot({ layerId: source.uid }), output: { title: 'Poles to inspect' } });
    assert.equal(selected.featureCount, 12);
    map.removeLayer(source.uid);
    const buffers = await analysis.run('buffer', { input: selected.layer.id, options: { distanceKm: 0.1 }, output: { kind: 'temporary', title: 'Inspection buffers' } });
    assert.equal(buffers.featureCount, 12);
    const buffered = JSON.parse(await map.getLocalAsset(buffers.layer.id).text());
    const distance = sandbox.turf.distance(points[0], buffered.features[0].geometry.coordinates[0][0], { units: 'meters' });
    assert.ok(Math.abs(distance - 100) < 1);
    const parcel = (x, id) => ({ type: 'Feature', properties: { OID: id }, geometry: { type: 'Polygon', coordinates: [[[x - 0.0001, -0.0001], [x + 0.0001, -0.0001], [x + 0.0001, 0.0001], [x - 0.0001, 0.0001], [x - 0.0001, -0.0001]]] } });
    const parcels = await map.addLocalFile(file('parcels.geojson', [parcel(0, 101), parcel(5, 102)]));
    const affected = await analysis.run('select', { input: parcels.uid, overlay: buffers.layer.id, output: { kind: 'temporary', title: 'Affected parcels' } });
    assert.equal(affected.featureCount, 1);
    const saved = map.getLocalAsset(affected.layer.id);
    map.removeLayer(parcels.uid); map.removeLayer(buffers.layer.id);
    const fresh = host().mapController;
    const reopened = await fresh.addLocalFile(saved);
    const rows = await fresh.queryFeatures(reopened.uid, { outFields: ['*'], returnGeometry: true });
    assert.equal(rows.features.length, 1);
    assert.equal(rows.features[0].attributes.OID, 101);
    assert.deepEqual(rows.features[0].geometry, parcel(0, 101).geometry);
  } finally { globalThis.turf = previousTurf; }
});
