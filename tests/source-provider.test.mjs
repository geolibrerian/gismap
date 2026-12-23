import { test } from 'node:test';
import assert from 'node:assert/strict';
import { captureSource, openSource, DATA_LIMITS } from '../js/data/source-provider.js';
import { requestArcGIS } from '../js/engines/maplibre/arcgis-service.js';

function fixture({ count = 42, pageSize = 7, paginated = true, type = 'FeatureServer', mutate } = {}) {
  const calls = [];
  const layer = { uid: 'service', title: 'Poles', url: `https://example.test/${type}/0`, where: "CITY = 'Oakland'", objectIdField: 'OID', queryable: true, truncated: true };
  const map = { getQueryableLayer: () => layer, getLayerConfig: () => ({ url: layer.url }), loadLayer: () => { throw new Error('Must not load the preview'); } };
  const service = { objectIdField: 'OID', maxRecordCount: pageSize, paginated, fields: [{ name: 'OID', type: 'oid' }], json: { editingInfo: { lastEditDate: 10 } } };
  const request = async (url, query, options) => {
    options.signal?.throwIfAborted();
    calls.push({ url, query: { ...query } });
    if (!url.endsWith('/query')) return { editingInfo: { lastEditDate: 10 } };
    if (query.returnCountOnly) return { count };
    if (query.returnIdsOnly) return { objectIds: Array.from({ length: count }, (_, i) => i + 1) };
    const ids = query.objectIds ? query.objectIds.split(',').map((id) => /^\d{16,}$/.test(id) ? id : Number(id)) : Array.from({ length: Math.min(query.resultRecordCount, count - query.resultOffset) }, (_, i) => query.resultOffset + i + 1);
    let result = { features: ids.map((id) => ({ attributes: { OID: id, CITY: 'Oakland' }, geometry: { x: 1, y: 2 } })) };
    if (mutate) result = mutate(result, query);
    return result;
  };
  return { map, layer, calls, open: (snapshot, signal) => openSource(map, snapshot, { signal, request, describe: async () => service }) };
}
async function collect(source, options) {
  const features = [];
  for await (const page of source.readPages(options)) features.push(...page.features);
  return features;
}

test('42 filtered matches bypass a truncated 75,000-feature preview; scope stays frozen', async () => {
  const f = fixture();
  const snapshot = captureSource(f.map, { uid: 'service' });
  f.layer.where = '1=1';
  const features = await collect(await f.open(snapshot));
  assert.equal(features.length, 42);
  assert.ok(f.calls.filter((c) => c.query.where).every((c) => c.query.where.includes('Oakland')));
  assert.equal(f.calls.some((c) => c.query.returnIdsOnly), false);
  assert.equal(f.calls.filter((c) => c.query.resultRecordCount).length, 6);
  assert.ok(f.calls.filter((c) => c.query.outSR).every((c) => c.query.outSR === 4326 && !('maxAllowableOffset' in c.query)));
});

test('selected IDs beyond the preview cap go straight to bounded ID requests for both service types', async () => {
  for (const type of ['FeatureServer', 'MapServer']) {
    const f = fixture({ type, count: 1000000 });
    const ids = [999999, '9007199254740993'];
    const snapshot = captureSource(f.map, { uid: 'service', scope: 'selected', objectIds: ids });
    ids.length = 0;
    const features = await collect(await f.open(snapshot));
    assert.deepEqual(features.map((feature) => feature.id), [999999, '9007199254740993']);
    assert.equal(f.calls.some((c) => c.query.returnIdsOnly || c.query.returnCountOnly), false);
    assert.equal(f.calls[0].query.where, '1=1');
  }
});

test('entire source preserves dataset-defining query constraints while ignoring display filter', () => {
  const f = fixture();
  f.map.getLayerConfig = () => ({ url: `${f.layer.url}/query?where=REGION%3D7` });
  const snapshot = captureSource(f.map, { uid: 'service', scope: 'source' });
  assert.match(snapshot.where, /REGION=7/);
  assert.doesNotMatch(snapshot.where, /Oakland/);
});

test('consumer backpressure prevents another request until the next page is requested', async () => {
  const f = fixture();
  const source = await f.open(captureSource(f.map, { uid: 'service' }));
  const pages = source.readPages();
  await pages.next();
  const count = f.calls.length;
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(f.calls.length, count);
  await pages.return();
});

test('empty selections, oversized jobs, repeated pages, missing IDs and unsafe numeric IDs fail closed', async () => {
  const empty = fixture();
  assert.throws(() => captureSource(empty.map, { uid: 'service', scope: 'selected' }), /No features/);
  const large = fixture({ count: DATA_LIMITS.outputRows + 1 });
  await assert.rejects(collect(await large.open(captureSource(large.map, { uid: 'service' }))), /limited/);
  assert.equal(large.calls.some((c) => c.query.outFields), false);
  for (const mutate of [
    (result) => ({ features: result.features.map((feature) => ({ ...feature, attributes: { OID: 1 } })) }),
    () => ({ features: [] }),
    () => ({ features: [{ attributes: { OID: 9007199254740992 } }] }),
  ]) {
    const f = fixture({ mutate });
    await assert.rejects(collect(await f.open(captureSource(f.map, { uid: 'service' }))), /repeated|empty page|unsafe/);
  }
  const missing = fixture({ mutate: (result) => ({ features: result.features.slice(1) }) });
  await assert.rejects(collect(await missing.open(captureSource(missing.map, { uid: 'service', scope: 'selected', objectIds: [1, 2] }))), /not returned/);
});

test('no-pagination fallback is count-bounded and verifies requested IDs', async () => {
  const f = fixture({ count: 9, pageSize: 3, paginated: false });
  assert.equal((await collect(await f.open(captureSource(f.map, { uid: 'service' })))).length, 9);
  assert.equal(f.calls.filter((c) => c.query.objectIds).length, 3);
});

test('cancellation stops further page requests', async () => {
  const f = fixture();
  const abort = new AbortController();
  const source = await f.open(captureSource(f.map, { uid: 'service' }), abort.signal);
  const pages = source.readPages();
  await pages.next();
  const count = f.calls.length;
  abort.abort();
  await assert.rejects(pages.next(), { name: 'AbortError' });
  assert.equal(f.calls.length, count);
});

test('authenticated transport forwards abort signal and rejects oversized decoded responses before parsing', async () => {
  const abort = new AbortController();
  let requestOptions;
  await assert.rejects(requestArcGIS('https://example.test/FeatureServer/0/query', {}, {
    signal: abort.signal, maxResponseBytes: 10,
    auth: { tokenFor: async () => 'test-token' },
    fetchImpl: async (_url, options) => { requestOptions = options; return new Response(JSON.stringify({ features: ['x'.repeat(100)] })); },
  }), /memory budget/);
  assert.equal(requestOptions.signal, abort.signal);
  assert.equal(requestOptions.method, 'POST');
});
