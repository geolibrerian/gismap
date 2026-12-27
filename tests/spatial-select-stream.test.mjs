// Select by location against large services: the acceptance tests of
// docs/browser-gis-next-phase-spec.md that do not need a browser. The MapLibre adapter,
// Turf, the worker and message cloning are real; the service is tests/fixtures/parcel-service.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { EventBus } from '../js/events.js';
import { MaplibreEngine } from '../js/engines/maplibre/maplibre-engine.js';
import { SelectionStore } from '../js/data/selection-store.js';
import { WorkingStore } from '../js/data/working-store.js';
import { DATA_LIMITS } from '../js/data/source-provider.js';
import { createSpatialAnalysisApi, runSpatialOperation } from '../js/spatial-analysis.js';
import { geometryToGeoJSON } from '../js/export/export-core.js';
import { createParcelService, parcel, poles } from './fixtures/parcel-service.mjs';
import { workerClass } from './fixtures/node-worker.mjs';

const sandbox = {}; sandbox.globalThis = sandbox; sandbox.self = sandbox;
vm.runInNewContext(readFileSync(new URL('../js/vendor/turf-7.4.0.min.js', import.meta.url), 'utf8'), sandbox);
const { turf } = sandbox;
const SERVICE = 'https://example.test/arcgis/rest/services/Parcels/FeatureServer/0';
const MIB = 1024 * 1024;

const file = (name, features) => new File([JSON.stringify({ type: 'FeatureCollection', features })], name, { type: 'application/geo+json' });
const asGeoJSON = ({ attributes, geometry }) => ({ type: 'Feature', id: attributes.OID, properties: attributes, geometry: geometry && geometryToGeoJSON(geometry) });
const buffers = (distance = 0.1) => runSpatialOperation(turf, 'buffer', { input: { type: 'FeatureCollection', features: poles() }, options: { distanceKm: distance } }).collection.features;
const box = (west, south, east, north) => ({ type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [[[west, south], [east, south], [east, north], [west, north], [west, south]]] } });
const esriBox = (id, west, south, east, north, attributes = {}) => ({ attributes: { OID: id, ...attributes }, geometry: { rings: [[[west, south], [west, north], [east, north], [east, south], [west, south]]] } });
const ids = (features) => features.map((feature) => feature.id ?? feature.properties.OID);

/** Runs `body` with a map holding the service, and restores the page's globals whatever happens. */
async function withService(service, body, { worker = {}, where, url = SERVICE, preview } = {}) {
  const previous = { fetch: globalThis.fetch, Worker: globalThis.Worker, turf: globalThis.turf };
  const Worker = worker && workerClass(worker);
  globalThis.fetch = service.fetch(preview);
  globalThis.turf = turf;
  if (Worker) globalThis.Worker = Worker; else delete globalThis.Worker;
  const events = new EventBus();
  const engine = new MaplibreEngine(events);
  engine.map = { addSource() {}, removeSource() {}, getSource: () => ({ setData() {} }), isStyleLoaded: () => true, addLayer() {}, getLayer: () => null, setFilter() {}, setLayoutProperty() {}, setPaintProperty() {}, setLayerZoomRange() {} };
  const map = { getEngineId: () => 'maplibre', getDrawings: () => [], getViewExtent: () => ({ xmin: -122.35, ymin: 37.7, xmax: -122.3, ymax: 37.75 }) };
  for (const name of ['addLocalFile', 'getLayer', 'getLayers', 'getQueryableLayer', 'getLayerConfig', 'getLocalAsset', 'setTitle', 'removeLayer', 'loadLayer', 'queryFeatures', 'queryFeatureCount', 'queryObjectIds', 'setDefinitionExpression', 'clearOperationalLayers']) map[name] = engine[name].bind(engine);
  map.selection = new SelectionStore(events);
  map.working = new WorkingStore(map, events);
  const progress = [];
  events.subscribe('analysis:progress', (item) => progress.push(item));
  const layers = { get: (id) => { const layer = engine.getLayer(id); if (!layer) throw new Error(`No layer ${id}`); return { id: layer.uid, title: layer.title }; } };
  const analysis = createSpatialAnalysisApi({ mapController: map, layers });
  try {
    const parcels = await engine.addService({ url, ...(where ? { definitionExpression: where } : {}) });
    service.requests.length = 0;
    const saved = async (uid) => JSON.parse(await map.getLocalAsset(uid).text());
    return await body({ map, engine, events, analysis, parcels, progress, saved, Worker });
  } finally {
    await engine.clearOperationalLayers();
    if (Worker) assert.equal(Worker.live, 0, 'every worker was ended');
    assert.equal(map.working.active, null, 'the reservation was released');
    globalThis.fetch = previous.fetch;
    globalThis.turf = previous.turf;
    if (previous.Worker) globalThis.Worker = previous.Worker; else delete globalThis.Worker;
  }
}
/** Asks for a complete result or an error, as the Spatial Analysis panel does for a service. */
const COMPLETE = { output: { kind: 'temporary' } };
const overlayOf = (features) => ({ type: 'FeatureCollection', features });

test('12 poles, 100 m buffers and 75,000 parcels: exact matches, only spatial page queries, and a result that outlives its inputs', async () => {
  const service = createParcelService();
  await withService(service, async ({ map, analysis, parcels, progress, saved }) => {
    const poleLayer = await map.addLocalFile(file('poles.geojson', [...poles(), { type: 'Feature', id: 99, properties: { OID: 99 }, geometry: { type: 'Point', coordinates: [-122.34, 37.79] } }]));
    map.selection.update({ layerId: poleLayer.uid, objectIds: Array.from({ length: 12 }, (_, i) => i + 1) });
    const inspected = await map.working.extract({ input: map.selection.snapshot({ layerId: poleLayer.uid }) });
    assert.equal(inspected.featureCount, 12);
    map.removeLayer(poleLayer.uid);
    const zones = await analysis.run('buffer', { input: inspected.layer.id, options: { distanceKm: 0.1 } });
    const zoneFeatures = (await saved(zones.layer.id)).features;
    const result = await analysis.run('select', { input: parcels.uid, overlay: zones.layer.id, output: { kind: 'temporary', title: 'Affected parcels' } });

    const trusted = runSpatialOperation(turf, 'select', { input: overlayOf(service.features.map(asGeoJSON)), overlay: overlayOf(zoneFeatures) }).collection.features;
    const output = await saved(result.layer.id);
    assert.ok(trusted.length > 100);
    assert.deepEqual(ids(output.features), ids(trusted));
    assert.deepEqual(output.features.map((f) => f.geometry), JSON.parse(JSON.stringify(trusted.map((f) => f.geometry))));
    assert.deepEqual(output.features[0].properties, trusted[0].properties, 'attributes are unchanged');
    assert.ok(result.candidateCount > result.featureCount, 'the envelope held candidates that do not touch');
    assert.ok(result.candidateCount < 10000);

    const queries = service.requests.filter((item) => item.pathname.endsWith('/query') && item.f === 'json');
    assert.ok(queries.length > 3);
    for (const query of queries) {
      assert.equal(query.geometryType, 'esriGeometryEnvelope');
      assert.equal(query.spatialRel, 'esriSpatialRelIntersects');
      assert.equal(query.inSR, '4326');
      assert.ok(!('returnIdsOnly' in query) && !('maxAllowableOffset' in query));
    }
    assert.ok(service.candidatePages.every((page) => page.orderByFields === 'OID ASC' && Number(page.resultRecordCount) <= 1000));

    assert.deepEqual([...new Set(progress.map((item) => item.label))], ['Preparing overlay', 'Finding candidates', 'Checking candidates', 'Writing result', 'Adding layer']);
    const last = progress.filter((item) => item.phase === 'checking').at(-1);
    assert.deepEqual([last.checked, last.total, last.matches], [result.candidateCount, result.candidateCount, result.featureCount]);
    assert.ok(progress.every((item) => JSON.stringify(item).length < 200 && !/http/.test(JSON.stringify(item))));

    const { lineage, inputs } = output.gismapWorking;
    assert.equal(lineage.version, 1);
    assert.deepEqual([lineage.operation, lineage.predicate, lineage.plan], ['select', 'intersects', 'remote-spatial-select']);
    assert.equal(lineage.input.url, SERVICE);
    assert.equal(lineage.input.sourceRevision, 1000);
    assert.equal(lineage.overlay.datasetId, zones.datasetId);
    assert.deepEqual([lineage.candidateCount, lineage.matchCount], [result.candidateCount, result.featureCount]);
    assert.match(lineage.completeness, /not a historical snapshot/);
    assert.ok(lineage.omitted.includes('overlay.geometry'));
    assert.deepEqual(inputs, [SERVICE, zones.datasetId]);
    assert.ok(!JSON.stringify(output.gismapWorking).includes(parcels.uid));

    const bytes = map.getLocalAsset(result.layer.id);
    map.removeLayer(parcels.uid); map.removeLayer(zones.layer.id); map.removeLayer(inspected.layer.id);
    map.removeLayer(result.layer.id);
    const reopened = await map.addLocalFile(bytes);
    assert.deepEqual(map.getLayerConfig(reopened.uid).workingDataset.lineage, lineage);
    const next = await analysis.run('centroid', { input: reopened.uid, addToMap: false });
    assert.equal(next.featureCount, trusted.length, 'the result is a normal input to the next operation');
  });
});

test('exact predicate: envelope false positives, holes, parts, boundary contact, and a layer without a worker', async () => {
  const features = [
    esriBox(1, 0, 0, 1, 1), // Contains the overlay.
    { attributes: { OID: 2 }, geometry: { rings: [[[-1, -1], [-1, 2], [2, 2], [2, -1], [-1, -1]], [[-0.5, -0.5], [1.5, -0.5], [1.5, 1.5], [-0.5, 1.5], [-0.5, -0.5]]] } }, // The overlay is in its hole.
    { attributes: { OID: 3 }, geometry: { rings: [[[0, 0.9], [0, 1], [0.1, 1], [0.1, 0.9], [0, 0.9]], [[0.9, 0], [0.9, 0.1], [1, 0.1], [1, 0], [0.9, 0]]] } }, // Its box covers the overlay; neither part touches.
    { attributes: { OID: 4 }, geometry: { rings: [[[5, 5], [5, 6], [6, 6], [6, 5], [5, 5]], [[0.45, 0.45], [0.45, 0.5], [0.5, 0.5], [0.5, 0.45], [0.45, 0.45]]] } }, // Its second part is inside.
    esriBox(5, 0.6, 0.4, 0.8, 0.6), // Shares an edge.
    esriBox(6, 0.6, 0.6, 0.8, 0.8), // Shares one corner.
    esriBox(7, 0.600001, 0.4, 0.8, 0.6), // Just off the edge, inside the padding.
    { attributes: { OID: 8 }, geometry: null },
  ];
  const overlay = overlayOf([box(0.4, 0.4, 0.6, 0.6)]);
  const trusted = ids(runSpatialOperation(turf, 'select', { input: overlayOf(features.map(asGeoJSON)), overlay }).collection.features);
  assert.deepEqual(trusted, [1, 4, 5, 6]);
  for (const worker of [{}, null]) {
    const service = createParcelService({ features });
    await withService(service, async ({ analysis, parcels, map }) => {
      const result = await analysis.run('select', { input: parcels.uid, overlay, addToMap: false });
      assert.deepEqual(ids(result.collection.features), trusted);
      assert.equal(result.candidateCount, 7);
      assert.equal(result.layer, null);
      assert.equal(map.getLayers().length, 1);
    }, { worker });
  }
});

test('an overlay bbox member that is wrong does not change the answer', async () => {
  await withService(createParcelService({ features: [esriBox(1, 0, 0, 1, 1)] }), async ({ analysis, parcels }) => {
    const overlay = { ...box(0.4, 0.4, 0.6, 0.6), bbox: [50, 50, 51, 51] };
    assert.equal((await analysis.run('select', { input: parcels.uid, overlay, addToMap: false })).featureCount, 1);
  });
});

test('an overlay or service that cannot be searched near: a small layer is read whole, a large one is refused with the reason', async () => {
  const line = Array.from({ length: 120000 }, (_, i) => [Math.cos(i / 60000 * Math.PI), Math.sin(i / 60000 * Math.PI)]);
  // Features of the service, overlay, metadata, the reason, and what really touches.
  const inside = esriBox(1, 0.4, 0.4, 0.6, 0.6), away = esriBox(2, 50, 50, 51, 51);
  const both = box(0, 0, 1, 1);
  const cases = {
    'Alaska-like overlay on both sides of 180°': [[both, box(-179, 0, -178, 1), box(178, 0, 179, 1)], {}, /180° meridian/],
    'near a pole': [[both, box(0, 86, 1, 88)], {}, /pole/],
    'too wide for a projected service': [[both, box(39, 0, 40, 1)], { metadata: { extent: { spatialReference: { wkid: 2227 } } } }, /too wide/],
    'service without the relation': [[both], { metadata: { supportedSpatialRelationships: ['esriSpatialRelContains'] } }, /search by location/],
    'service that ignores the area': [[both], { ignoreGeometry: true }, /ignored the search area/],
    'very detailed overlay': [[both, { type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: line } }], {}, /overlay's geometry/],
    'too many overlay features': [[both, ...Array.from({ length: 20000 }, () => box(0, 0, 0.1, 0.1))], {}, /20,000/],
  };
  for (const [name, [overlay, service, reason]] of Object.entries(cases)) {
    await withService(createParcelService({ features: [inside, away], ...service }), async ({ analysis, parcels, saved }) => {
      const result = await analysis.run('select', { input: parcels.uid, overlay: overlayOf(overlay), ...COMPLETE });
      const output = await saved(result.layer.id);
      assert.deepEqual([ids(output.features), result.truncated, output.gismapWorking.complete], [[1], false, true], name);
      assert.equal(output.gismapWorking.lineage.plan, 'bounded');
      assert.match(result.warnings.at(-1), reason, name);
    });
    const large = createParcelService({ features: [inside, away], ...service, mutate: (json, params) => 'count' in json && !(service.ignoreGeometry && params.geometry) ? { count: 200000 } : json });
    await withService(large, async ({ analysis, parcels, map }) => {
      await assert.rejects(analysis.run('select', { input: parcels.uid, overlay: overlayOf(overlay), ...COMPLETE }), reason, name);
      assert.equal(map.getLayers().length, 1);
      assert.equal(large.candidatePages.filter((page) => !page.geometry).length, 0, `${name}: the large layer was not read`);
    });
  }
});

test('overlays and services no path can use fail clearly', async () => {
  const cases = [
    [[{ type: 'Feature', properties: {}, geometry: { type: 'GeometryCollection', geometries: [] } }], {}, /GeometryCollection/],
    [[{ type: 'Feature', properties: {}, geometry: null }], {}, /needs features with geometry/],
    [[box(0, 0, 1, 1)], { capabilities: 'Map' }, /does not allow queries/],
  ];
  for (const [overlay, metadata, message] of cases) {
    const service = createParcelService({ features: [esriBox(1, 0, 0, 1, 1)], metadata });
    await withService(service, async ({ analysis, parcels }) => {
      await assert.rejects(analysis.run('select', { input: parcels.uid, overlay: overlayOf(overlay), ...COMPLETE }), message);
      assert.equal(service.requests.some((item) => item.pathname.endsWith('/query') && item.f === 'json'), false);
    });
  }
});

test('calls without an output, as shared maps make, still get what the whole-layer read gives', async () => {
  const mutate = (json, params) => params.geometry && params.returnCountOnly ? { count: DATA_LIMITS.candidateRows + 1 } : params.returnCountOnly ? { count: 200000 } : json;
  const features = Array.from({ length: 21000 }, (_, i) => esriBox(i + 1, 0.1, 0.1, 0.2, 0.2));
  await withService(createParcelService({ features, mutate }), async ({ analysis, parcels, saved }) => {
    const result = await analysis.run('select', { input: parcels.uid, overlay: overlayOf([box(0, 0, 1, 1)]), title: 'Near' });
    assert.deepEqual([result.truncated, result.featureCount, result.layer.title], [true, 20000, 'Near (incomplete)']);
    assert.match(result.summary, /^Incomplete: used the first 20,000 of 200,000.*100,001 features lie/s);
    assert.match((await saved(result.layer.id)).gismapWorking.lineage.completeness, /Only part/);
  });
});

test('while another working layer is being read, or the session is full, a small layer is still answered', async () => {
  await withService(createParcelService({ features: [esriBox(1, 0, 0, 1, 1)] }), async ({ map, analysis, parcels }) => {
    const overlay = overlayOf([box(0.4, 0.4, 0.6, 0.6)]);
    map.working.active = true;
    assert.equal((await analysis.run('select', { input: parcels.uid, overlay, ...COMPLETE })).featureCount, 1);
    map.working.active = null;
    const asset = map.getLocalAsset;
    map.getLocalAsset = (uid) => ({ size: 40 * MIB, original: asset(uid) });
    assert.equal((await analysis.run('select', { input: parcels.uid, overlay, addToMap: false, ...COMPLETE })).featureCount, 1);
    map.getLocalAsset = asset;
  });
});

test('the submitted filter, query-URL constraint, overlay and GeoJSON are frozen when the job starts', async () => {
  let changed = false;
  let edit = null;
  const service = createParcelService({ delay: async () => { if (edit && !changed) { changed = true; edit(); } } });
  await withService(service, async ({ map, analysis, parcels, saved }) => {
    const overlay = overlayOf(buffers());
    edit = () => {
      map.setDefinitionExpression(parcels.uid, "CITY = 'Berkeley'");
      overlay.features[0].geometry.coordinates[0].forEach((position) => { position[0] = 0; });
      overlay.features.length = 1;
    };
    const result = await analysis.run('select', { input: parcels.uid, overlay });
    assert.equal(changed, true);
    const cities = new Set((await saved(result.layer.id)).features.map((feature) => feature.properties.CITY));
    assert.deepEqual([...cities], ['Oakland']);
    const queries = service.requests.filter((item) => item.pathname.endsWith('/query') && item.f === 'json');
    assert.ok(queries.every((item) => /Oakland/.test(item.where) && /VALUE > 0/.test(item.where) && !/Berkeley/.test(item.where)));
    const trusted = runSpatialOperation(turf, 'select', { input: overlayOf(service.features.filter((f) => f.attributes.CITY === 'Oakland').map(asGeoJSON)), overlay: overlayOf(buffers()) }).collection.features;
    assert.equal(result.featureCount, trusted.length);
  }, { where: "CITY = 'Oakland'", url: `${SERVICE}/query?where=VALUE%20%3E%200` });
});

test('selected scope reads only those IDs, hidden or not; an empty selection never widens; extents keep their own path', async () => {
  const service = createParcelService({ count: 3000 });
  await withService(service, async ({ map, analysis, parcels, saved }) => {
    const first = parcel(1).geometry.rings[0][0];
    const overlay = overlayOf([box(first[0], first[1], first[0] + 0.0001, first[1] + 0.0001)]);
    map.selection.update({ layerId: parcels.uid, objectIds: [1, 3, 5] });
    const selected = await analysis.run('select', { input: map.selection.snapshot({ layerId: parcels.uid }), overlay });
    assert.equal(selected.featureCount, 1);
    const queries = service.requests.filter((item) => item.pathname.endsWith('/query') && item.f === 'json');
    assert.deepEqual(queries.map((item) => item.objectIds), ['1,3,5']);
    assert.ok(queries.every((item) => !item.geometry && !/Berkeley/.test(item.where)), 'the display filter does not hide selected records');
    const { lineage } = (await saved(selected.layer.id)).gismapWorking;
    assert.equal(lineage.plan, 'bounded');
    assert.ok(lineage.omitted.includes('input.objectIds'));
    assert.equal(JSON.stringify(lineage).includes('1,3,5'), false);

    service.requests.length = 0;
    await assert.rejects(analysis.run('select', { input: { layerId: parcels.uid, scope: 'selected', objectIds: [] }, overlay }), /No features are selected/);
    assert.equal(service.requests.length, 0);

    const extent = await analysis.run('select', { input: { layerId: parcels.uid, scope: 'extent' }, overlay: overlayOf([box(-122.35, 37.7, -122.349, 37.701)]), addToMap: false });
    const areas = service.requests.filter((item) => item.geometry).map((item) => JSON.parse(item.geometry).xmax);
    assert.ok(areas.length && areas.every((xmax) => xmax === -122.3), 'the captured extent was not replaced by the overlay envelope');
    assert.ok(extent.featureCount > 0);
  }, { where: "CITY = 'Berkeley'" });
});

test('a service layer can be the overlay: read whole, geometry only, with its own revision in the record', async () => {
  const service = createParcelService({ count: 3000, pageCap: 50 });
  await withService(service, async ({ analysis, engine, parcels, saved }) => {
    const zones = await engine.addService({ url: SERVICE, definitionExpression: "CITY = 'Berkeley'" });
    service.requests.length = 0;
    const result = await analysis.run('select', { input: parcels.uid, overlay: zones.uid });
    const reads = service.requests.filter((item) => item.pathname.endsWith('/query') && item.f === 'json' && item.resultRecordCount);
    const overlayPages = reads.filter((item) => !item.geometry);
    assert.equal(overlayPages.length, 30, '1,500 overlay parcels, 50 at a time');
    assert.ok(overlayPages.every((item) => item.outFields === 'OID' && /Berkeley/.test(item.where)), 'its filter applies and its attributes are not read');
    assert.ok(reads.some((item) => item.geometry) && reads.filter((item) => item.geometry).every((item) => item.where === '1=1'));
    const all = service.features.map(asGeoJSON);
    const trusted = runSpatialOperation(turf, 'select', { input: overlayOf(all), overlay: overlayOf(all.filter((f) => f.properties.CITY === 'Berkeley')) }).collection.features;
    const output = await saved(result.layer.id);
    assert.ok(trusted.length > 0);
    assert.deepEqual(ids(output.features), ids(trusted));
    const { overlay } = output.gismapWorking.lineage;
    assert.deepEqual([overlay.kind, overlay.url, overlay.sourceRevision], ['service', SERVICE, 1000]);
    assert.match(overlay.where, /Berkeley/);
  });
});

test('drawings can be the overlay, as they were when the job started; none is an error', async () => {
  const service = createParcelService({ count: 3000, delay: async () => { drawn.length = 0; } });
  const drawn = [];
  await withService(service, async ({ map, analysis, parcels, saved }) => {
    const shape = box(-122.35, 37.7, -122.345, 37.701);
    map.getDrawings = () => drawn;
    await assert.rejects(analysis.run('select', { input: parcels.uid, overlay: 'drawings' }), /no drawings/);
    assert.equal(service.requests.length, 0);
    drawn.push(shape);
    const result = await analysis.run('select', { input: parcels.uid, overlay: 'drawings' });
    assert.equal(drawn.length, 0, 'they were cleared while the job ran');
    const trusted = runSpatialOperation(turf, 'select', { input: overlayOf(service.features.map(asGeoJSON)), overlay: overlayOf([shape]) }).collection.features;
    const output = await saved(result.layer.id);
    assert.deepEqual(ids(output.features), ids(trusted));
    assert.equal(output.gismapWorking.lineage.overlay.kind, 'drawings');
  });
});

test('an empty overlay gives an empty result without asking the service; no matches creates no layer', async () => {
  const service = createParcelService({ count: 1000 });
  await withService(service, async ({ map, analysis, parcels }) => {
    const empty = await analysis.run('select', { input: parcels.uid, overlay: overlayOf([]) });
    assert.equal(empty.featureCount, 0);
    assert.equal(service.requests.length, 0);
    const none = await analysis.run('select', { input: parcels.uid, overlay: overlayOf([box(10, 10, 10.1, 10.1)]) });
    assert.equal(none.layer, null);
    assert.match(none.summary, /No layer was created/);
    assert.equal(map.getLayers().length, 1);
    await assert.rejects(analysis.run('select', { input: parcels.uid }), /needs an overlay/);
  });
});

test('a service that sends 10 rows when asked for 200 is read without gaps', async () => {
  const service = createParcelService({ count: 3000, pageCap: 10 });
  await withService(service, async ({ analysis, parcels }) => {
    const overlay = overlayOf([box(-122.35, 37.7, -122.335, 37.702)]);
    const result = await analysis.run('select', { input: parcels.uid, overlay, addToMap: false });
    const trusted = runSpatialOperation(turf, 'select', { input: overlayOf(service.features.map(asGeoJSON)), overlay }).collection.features;
    assert.deepEqual(ids(result.collection.features), ids(trusted));
    assert.deepEqual(service.candidatePages.map((page) => Number(page.resultOffset)), Array.from({ length: Math.ceil(result.candidateCount / 10) }, (_, i) => i * 10));
  });
});

test('incomplete, repeated, changed or inconsistent answers discard the result', async () => {
  const overlay = overlayOf([box(-122.35, 37.7, -122.335, 37.702)]);
  let counts = 0;
  const pageOnly = (change) => (json, params) => params.resultRecordCount && params.outFields === '*' ? change(json, params) : json;
  const cases = {
    repeated: [pageOnly((json, { resultOffset }) => resultOffset === '0' ? json : { ...json, features: [json.features[0], json.features[0]] }), /repeated/],
    missing: [pageOnly((json) => ({ ...json, features: json.features.filter((f) => f.attributes.OID !== 5), exceededTransferLimit: false })), /repeated|empty page|count/],
    empty: [pageOnly((json, { resultOffset }) => resultOffset === '0' ? json : { ...json, features: [] }), /empty page/],
    count: [(json, params) => params.returnCountOnly && params.geometry ? { count: json.count - (counts++ ? 1 : 0) } : json, /count changed/],
    transferLimit: [pageOnly((json) => ({ ...json, exceededTransferLimit: true })), /more records than its count/],
    unsafeId: [pageOnly((json) => ({ ...json, features: json.features.map((f, i) => i ? f : { ...f, attributes: { OID: 2 ** 53 } }) })), /unsafe/],
    measures: [pageOnly((json) => ({ ...json, hasM: true })), /measures/],
    serviceError: [pageOnly(() => ({ error: { code: 500, message: 'Unable to complete operation.' } })), /Unable to complete/],
  };
  for (const [name, [mutate, message]] of Object.entries(cases)) {
    await withService(createParcelService({ count: 3000, pageCap: 50, mutate }), async ({ map, analysis, parcels }) => {
      await assert.rejects(analysis.run('select', { input: parcels.uid, overlay, ...COMPLETE }), message, name);
      assert.equal(map.getLayers().length, 1, name);
    });
  }
  // The edit date moves between the start and the end of retrieval.
  let descriptions = 0;
  const edited = createParcelService({ count: 3000, mutate: (json, params) => json.editingInfo && !('where' in params) ? { ...json, editingInfo: { lastEditDate: 1000 + descriptions++ } } : json });
  await withService(edited, async ({ analysis, parcels }) => assert.rejects(analysis.run('select', { input: parcels.uid, overlay, ...COMPLETE }), /edited during retrieval/));
});

test('sources without paging use the bounded ID list, and larger ones fail before asking for it', async () => {
  const metadata = { advancedQueryCapabilities: { supportsPagination: false } };
  const overlay = overlayOf([box(-122.35, 37.7, -122.335, 37.702)]);
  const small = createParcelService({ count: 3000, metadata });
  await withService(small, async ({ analysis, parcels }) => {
    const result = await analysis.run('select', { input: parcels.uid, overlay, addToMap: false });
    assert.ok(result.featureCount > 50);
    assert.ok(small.requests.filter((item) => item.returnIdsOnly && item.f === 'json').every((item) => item.geometry));
  });
  const large = createParcelService({ metadata });
  await withService(large, async ({ analysis, parcels }) => {
    await assert.rejects(analysis.run('select', { input: parcels.uid, overlay: overlayOf([box(-122.35, 37.7, -122.24, 37.8)]), ...COMPLETE }), /cannot page safely/);
    assert.equal(large.requests.some((item) => item.returnIdsOnly && item.f === 'json'), false);
  });
});

test('a slow worker or writer holds back the next page: never more than one in flight', async () => {
  const log = [];
  let open = 0, most = 0;
  const service = createParcelService({ count: 3000, pageCap: 50, delay: async (params) => {
    if (params.resultRecordCount && params.outFields === '*') { open++; most = Math.max(most, open); log.push('fetch'); }
  } });
  const worker = {
    sent: (message) => { if (message.type === 'page') log.push('sent'); },
    received: async (message) => { if (message.type === 'matches') { await new Promise((resolve) => setTimeout(resolve, 8)); log.push('checked'); } },
  };
  await withService(service, async ({ map, analysis, parcels }) => {
    const produce = map.working.fromProducer.bind(map.working);
    map.working.fromProducer = (body, options) => produce((writer, signal) => body({ get count() { return writer.count; }, write: async (features) => {
      await new Promise((resolve) => setTimeout(resolve, 8));
      writer.write(features); log.push('written');
    } }, signal).finally(() => { open = 0; }), options);
    const publish = map.working.progress.bind(map.working);
    map.working.progress = (item) => { if (item.phase === 'checking' && item.checked) { open--; log.push('done'); } publish(item); };
    await analysis.run('select', { input: parcels.uid, overlay: overlayOf([box(-122.35, 37.7, -122.335, 37.704)]) });
  }, { worker });
  assert.equal(most, 1);
  const rounds = log.join(' ').split('fetch').slice(1).map((round) => round.trim());
  assert.ok(rounds.length > 5);
  assert.ok(rounds.every((round) => /^sent checked( written)? done$/.test(round)), rounds[0]);
});

test('cancelling in any phase leaves no layer, worker, writer or reservation, and a new job then works', async () => {
  const overlay = overlayOf(buffers());
  const stops = {
    overlay: { phase: 'overlay' }, candidates: { phase: 'candidates' }, checking: { phase: 'checking' }, writing: { phase: 'writing' }, adding: { phase: 'adding' },
    request: { request: (params) => params.returnCountOnly }, page: { request: (params) => params.resultOffset === '50' }, worker: { sent: (message) => message.type === 'page' }, finish: { sent: (message) => message.type === 'finish' },
  };
  for (const [name, stop] of Object.entries(stops)) {
    for (const how of ['cancel', 'signal', 'reset']) {
      let end = () => {};
      const service = createParcelService({ delay: async (params) => { if (params.f === 'json' && stop.request?.(params)) { end(); } } });
      await withService(service, async ({ map, engine, events, analysis, parcels }) => {
        let cleared = null;
        const writers = [];
        const produce = map.working.fromProducer.bind(map.working);
        map.working.fromProducer = (body, options) => produce((writer, signal) => { writers.push(writer); return body(writer, signal); }, options);
        const controller = new AbortController();
        let stopped = 0;
        end = () => { if (stopped++) return; if (how === 'cancel') map.working.cancel(); else if (how === 'signal') controller.abort(); else cleared = engine.clearOperationalLayers(); };
        const watch = events.subscribe('analysis:progress', (item) => { if (item.phase === stop.phase) end(); });
        await assert.rejects(analysis.run('select', { input: parcels.uid, overlay, signal: controller.signal }), { name: 'AbortError' }, `${name} by ${how}`);
        assert.equal(stopped > 0, true, name);
        watch.remove();
        await cleared;
        assert.equal(map.getLayers().length, cleared ? 0 : 1, name);
        assert.equal(map.working.active, null, name);
        if (cleared) parcels = await engine.addService({ url: SERVICE });
        assert.ok(writers.every((writer) => writer.parts === null), 'output chunks were dropped');
        end = () => {};
        const again = await analysis.run('select', { input: parcels.uid, overlay, addToMap: false });
        assert.ok(again.featureCount > 100, name);
      }, { worker: { sent: (message) => { if (stop.sent?.(message)) end(); } } });
    }
  }
});

test('worker and transport failures, late answers and answers out of order publish nothing', async () => {
  const overlay = overlayOf(buffers());
  const run = async (options, message, inspect = () => {}) => {
    await withService(createParcelService(options.service), async (host) => {
      await assert.rejects(host.analysis.run('select', { input: host.parcels.uid, overlay, ...COMPLETE }), message);
      assert.equal(host.map.getLayers().length, 1);
      inspect(host);
    }, { worker: options.worker });
  };
  await run({ worker: { sent: (message, worker) => { if (message.type === 'page') queueMicrotask(() => worker.onerror({ message: 'Worker ran out of memory' })); } } }, /ran out of memory/);
  await run({ worker: { sent: (message, worker) => { if (message.type === 'page' && message.sequence === 1) worker.worker.postMessage({ ...message, sequence: 0 }); } } }, /twice or out of order/);
  await run({ worker: { received: (message, worker) => { if (message.type === 'matches') worker.onmessage({ data: { ...message, sequence: 7 } }); } } }, /answered out of order/);
  await run({ worker: { received: (message, worker) => { if (message.type === 'matches' && !message.sequence) worker.onmessage({ data: { ...message } }); } } }, /answered out of order|out of order/);
  await run({ service: { delay: async (params) => { if (params.resultOffset === '50') throw new TypeError('Failed to fetch'); } } }, /Failed to fetch/);
  // An answer to another job is ignored, not an error.
  await withService(createParcelService({ count: 3000 }), async ({ analysis, parcels }) => {
    const result = await analysis.run('select', { input: parcels.uid, overlay: overlayOf([box(-122.35, 37.7, -122.345, 37.701)]), addToMap: false });
    assert.ok(result.featureCount > 0);
  }, { worker: { received: (message, worker) => { worker.onmessage({ data: { type: 'error', jobId: 'old-job', message: 'stale' } }); } } });
});

test('each limit has its own message, and stops before more is read or kept', async () => {
  const area = overlayOf([box(0, 0, 1, 1)]);
  const rejects = async (service, limit, message, { overlay = area, addToMap = true } = {}) => withService(service, async ({ map, analysis, parcels }) => {
    await assert.rejects(analysis.run('select', { input: parcels.uid, overlay, addToMap, ...COMPLETE }), (error) => { assert.equal(error.limit, limit, error.message); assert.equal(error.details.limit, limit); assert.match(error.message, message); return true; });
    assert.equal(map.getLayers().length, 1);
  });
  const small = (id, extra = {}) => esriBox(id, 0.1, 0.1, 0.2, 0.2, extra);

  const crowded = createParcelService({ features: [small(1)], mutate: (json) => 'count' in json ? { count: DATA_LIMITS.candidateRows + 1 } : json });
  await rejects(crowded, 'candidate-count', /100,001 features.*Narrow the input filter/);
  assert.equal(crowded.candidatePages.length, 0, 'no geometry was fetched');

  const ring = Array.from({ length: 112000 }, (_, i) => [Math.cos(i / 112000 * 2 * Math.PI), Math.sin(i / 112000 * 2 * Math.PI)]);
  const dense = { attributes: { OID: 77 }, geometry: { rings: [[...ring, ring[0]].map(([x, y]) => [+x.toFixed(3), +y.toFixed(3)])] } };
  const sent = [];
  await withService(createParcelService({ features: [dense] }), async ({ analysis, parcels }) => {
    await assert.rejects(analysis.run('select', { input: parcels.uid, overlay: area, ...COMPLETE }), (error) => error.limit === 'geometry-memory' && /Feature 77 is too large/.test(error.message));
  }, { worker: { sent: (message) => sent.push(message.type) } });
  assert.deepEqual(sent, [], 'it was refused before it was copied to the worker');

  // Small features first, so the next page is large; its short coordinates grow about tenfold once decoded.
  const jagged = Array.from({ length: 3200 }, (_, i) => [i % 2 ? 0.1 : 0.2, 0.1]);
  const heavy = (id) => ({ attributes: { OID: id }, geometry: { rings: [[...jagged, [0.1, 0.3], jagged[0]]] } });
  await rejects(createParcelService({ features: [...Array.from({ length: 50 }, (_, i) => small(i + 1)), ...Array.from({ length: 60 }, (_, i) => heavy(i + 51))] }), 'geometry-memory', /A page of candidate features/);
  await rejects(createParcelService({ features: [small(1, { NOTE: 'x'.repeat(3 * MIB) })] }), 'response-size', /larger than the 2 MiB/);
  for (const addToMap of [true, false]) {
    await rejects(createParcelService({ features: Array.from({ length: 20001 }, (_, i) => small(i + 1)) }), 'output-size', /20,000/, { addToMap });
    await rejects(createParcelService({ features: Array.from({ length: 9000 }, (_, i) => small(i + 1, { NOTE: 'y'.repeat(4000) })) }), 'output-size', /32 MiB/, { addToMap });
  }
});

test('pages too large for the budget are asked for again in smaller ones', async () => {
  const features = Array.from({ length: 200 }, (_, i) => esriBox(i + 1, 0.1, 0.1, 0.2, 0.2, { NOTE: 'x'.repeat(60000) }));
  const service = createParcelService({ features });
  await withService(service, async ({ analysis, parcels }) => {
    const result = await analysis.run('select', { input: parcels.uid, overlay: overlayOf([box(0, 0, 1, 1)]), ...COMPLETE });
    assert.equal(result.featureCount, 200);
    assert.ok(service.candidatePages.some((page) => Number(page.resultRecordCount) < 50));
  });
});

test('IDs kept to prove completeness are charged by length', async () => {
  const features = Array.from({ length: 66000 }, (_, i) => ({ attributes: { OID: `${'k'.repeat(490)}${i}` }, geometry: { x: 0.5, y: 0.5 } }));
  await withService(createParcelService({ features, metadata: { geometryType: 'esriGeometryPoint' } }), async ({ analysis, parcels }) => {
    await assert.rejects(analysis.run('select', { input: parcels.uid, overlay: overlayOf([box(0, 0, 0.4, 0.4), box(0.6, 0.6, 1, 1)]), ...COMPLETE }), (error) => error.limit === 'geometry-memory' && /IDs exceed/.test(error.message));
  });
});

test('ten select and remove cycles leave nothing behind; other operations keep their path', async () => {
  const service = createParcelService({ count: 3000 });
  await withService(service, async ({ map, analysis, parcels, Worker }) => {
    const overlay = overlayOf([box(-122.35, 37.7, -122.345, 37.701)]);
    const paths = new Set();
    for (let i = 0; i < 10; i++) {
      const result = await analysis.run('select', { input: parcels.uid, overlay, title: 'Same name' });
      paths.add(map.getLayerConfig(result.layer.id).projectPath);
      assert.equal(Worker.live, 0);
      map.removeLayer(result.layer.id);
      assert.equal(map.getLayers().length, 1);
    }
    assert.equal(paths.size, 10);
    service.requests.length = 0;
    await analysis.run('join', { input: parcels.uid, overlay, addToMap: false });
    assert.ok(service.requests.every((item) => !item.geometry), 'a join needs features outside the envelope');
  });
});

test('any analysis can be cancelled while it reads its layer', async () => {
  const controller = new AbortController();
  const service = createParcelService({ count: 3000, delay: async (params) => { if (params.f === 'json' && params.resultOffset === '200') controller.abort(); } });
  await withService(service, async ({ map, analysis, parcels }) => {
    await assert.rejects(analysis.run('buffer', { input: parcels.uid, options: { distanceKm: 0.1 }, signal: controller.signal }), { name: 'AbortError' });
    assert.equal(map.getLayers().length, 1);
  });
});

test('incomplete working inputs are refused before their geometry is read', async () => {
  await withService(createParcelService({ count: 100 }), async ({ map, analysis, parcels }) => {
    const partial = await map.working.fromCollection(overlayOf([box(0, 0, 1, 1)]), { complete: false });
    map.loadLayer = () => assert.fail('the incomplete layer was read');
    await assert.rejects(analysis.run('select', { input: parcels.uid, overlay: partial.layer.id, ...COMPLETE }), /incomplete/);
    await assert.rejects(analysis.run('buffer', { input: partial.layer.id, ...COMPLETE }), /incomplete/);
  });
});
