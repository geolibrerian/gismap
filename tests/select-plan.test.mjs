import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PLANS, candidateEnvelope, geometryBounds, planAnalysis } from '../js/data/select-plan.js';
import { DecodedLedger, estimateDecodedBytes } from '../js/data/memory-budget.js';
import { BoxIndex } from '../js/spatial-select-session.js';
import { MAX_LINEAGE_FILTER, sourceReference, workingMetadata } from '../js/data/working-metadata.js';

test('only a filtered or whole remote input of an intersecting selection is streamed', () => {
  const remote = { url: 'https://example.test/FeatureServer/0', scope: 'filtered', objectIds: null, geometry: null };
  assert.equal(planAnalysis({ operation: 'select', input: remote }), PLANS.remote);
  assert.equal(planAnalysis({ operation: 'select', input: { ...remote, scope: 'source' } }), PLANS.remote);
  for (const input of [{ ...remote, url: null }, { ...remote, scope: 'selected', objectIds: [1] }, { ...remote, scope: 'extent', geometry: {} }, { ...remote, geometry: {} }, undefined]) assert.equal(planAnalysis({ operation: 'select', input }), PLANS.bounded);
  for (const operation of ['join', 'nearest', 'erase', 'clip', 'count', 'buffer']) assert.equal(planAnalysis({ operation, input: remote }), PLANS.bounded);
});

// Spherical forms of the projections services commonly use.
const RAD = Math.PI / 180;
const cone = (lat1, lat2) => { const [a, b] = [lat1 * RAD, lat2 * RAD]; const t = (p) => Math.tan(Math.PI / 4 + p / 2); const n = Math.log(Math.cos(a) / Math.cos(b)) / Math.log(t(b) / t(a)); const f = Math.cos(a) * t(a) ** n / n; return { n, rho: (p) => f / t(p) ** n }; };
const conic = ({ n, rho }, lon0) => ([lon, lat]) => { const r = rho(lat * RAD); const theta = n * (lon - lon0) * RAD; return [r * Math.sin(theta), -r * Math.cos(theta)]; };
const albers = (lat1, lat2) => { const n = (Math.sin(lat1 * RAD) + Math.sin(lat2 * RAD)) / 2; const c = Math.cos(lat1 * RAD) ** 2 + 2 * n * Math.sin(lat1 * RAD); return { n, rho: (p) => Math.sqrt(c - 2 * n * Math.sin(p)) / n }; };
const transverse = (lon0) => ([lon, lat]) => { const b = Math.cos(lat * RAD) * Math.sin((lon - lon0) * RAD); return [Math.atanh(b), Math.atan2(Math.tan(lat * RAD), Math.cos((lon - lon0) * RAD))]; };
const polar = ([lon, lat]) => { const r = 2 * Math.tan(Math.PI / 4 - lat * RAD / 2); return [r * Math.sin(lon * RAD), -r * Math.cos(lon * RAD)]; };

test('a projected envelope drawn only through its corners still holds the whole overlay', () => {
  const inside = (corners, point) => { const signs = corners.map((a, i) => { const b = corners[(i + 1) % 4]; return Math.sign((b[0] - a[0]) * (point[1] - a[1]) - (b[1] - a[1]) * (point[0] - a[0])); }); return signs.every((s) => s >= 0) || signs.every((s) => s <= 0); };
  const cases = [
    ['Lambert conformal conic', conic(cone(33, 45), -96), [[-122, 37, 0.1], [-118, 34, 5], [-110, 30, 28], [-75, 45, 2]]],
    ['Albers', conic(albers(29.5, 45.5), -96), [[-122, 37, 0.1], [-118, 34, 5], [-110, 28, 28]]],
    ['UTM zone 10', transverse(-123), [[-123, 37, 0.1], [-126, 60, 3], [-120.1, 5, 6]]],
    ['Polar stereographic', polar, [[10, 60, 1], [-120, 50, 20], [0, 78, 5]]],
  ];
  for (const [name, project, places] of cases) for (const [west, south, span] of places) {
    const bounds = [west, south, west + span, south + Math.min(span, 84 - south)];
    const e = candidateEnvelope(bounds, { wkid: 2227 });
    const corners = [[e.xmin, e.ymin], [e.xmax, e.ymin], [e.xmax, e.ymax], [e.xmin, e.ymax]].map(project);
    for (let i = 0; i <= 40; i++) for (const point of [[0, i], [40, i], [i, 0], [i, 40]]) {
      const at = [bounds[0] + (bounds[2] - bounds[0]) * point[0] / 40, bounds[1] + (bounds[3] - bounds[1]) * point[1] / 40];
      assert.ok(inside(corners, project(at)), `${name}: ${at} is outside`);
    }
  }
});

test('envelopes are padded a little in longitude and latitude, and unsafe areas are refused', () => {
  const plain = candidateEnvelope([-122.3, 37.7, -122.2, 37.8], { wkid: 102100, latestWkid: 3857 });
  assert.ok(plain.xmin < -122.3 && plain.xmin > -122.301 && plain.ymax > 37.8 && plain.ymax < 37.801);
  const unknown = candidateEnvelope([-122.3, 37.7, -121.3, 37.8], null);
  assert.ok(unknown.ymin < candidateEnvelope([-122.3, 37.7, -121.3, 37.8], { wkid: 4326 }).ymin, 'an unknown system is treated as projected');
  for (const bounds of [[-181, 0, 1, 1], [0, 0, 181, 1], [-90, 0, 90, 1], [0, 80, 1, 86], [0, -86, 1, 0]]) assert.throws(() => candidateEnvelope(bounds, { wkid: 4326 }), /180° meridian|pole/);
  assert.throws(() => candidateEnvelope([0, 0, 31, 1], { wkid: 2227 }), /too wide/);
  assert.equal(candidateEnvelope([-180, 0, -179.9, 1], { wkid: 4326 }).xmin, -180);
});

test('bounds cover every part, and reject broken coordinates', () => {
  assert.deepEqual(geometryBounds([{ type: 'MultiPolygon', coordinates: [[[[0, 0, 9], [1, 1, 9]]], [[[5, -3], [6, 2]]]] }, { type: 'Point', coordinates: [-2, 1] }]), [-2, -3, 6, 2]);
  assert.equal(geometryBounds([{ type: 'Polygon', coordinates: [] }]), null);
  for (const coordinates of [[NaN, 1], [1], ['a', 'b'], [[0, null]]]) assert.throws(() => geometryBounds([{ type: 'Point', coordinates }]), /invalid coordinates/);
});

test('the estimator counts coordinates, parts, attributes and containers, and fails safely', () => {
  const points = (n) => Array.from({ length: n }, (_, i) => [i, i]);
  assert.ok(estimateDecodedBytes(points(1000)) >= 1000 * 105, 'at least what a cloned position was measured to use');
  assert.ok(estimateDecodedBytes({ type: 'MultiPolygon', coordinates: [[points(500)], [points(500)]] }) > estimateDecodedBytes({ type: 'Polygon', coordinates: [points(500)] }) * 1.9);
  assert.ok(estimateDecodedBytes({ NOTE: 'x'.repeat(1e6) }) >= 2e6);
  assert.ok(estimateDecodedBytes({ type: 'GeometryCollection', geometries: [{ type: 'LineString', coordinates: points(1000) }] }) > 1e5);
  let read = 0;
  const watched = Array.from({ length: 1000 }, () => ({ get note() { read++; return 'x'.repeat(1000); } }));
  assert.ok(estimateDecodedBytes(watched, { limit: 50000 }) > 50000);
  assert.ok(read < 60, 'it stopped at the limit');
  const loop = {}; loop.self = loop;
  assert.throws(() => estimateDecodedBytes(loop), /refers to itself/);
  assert.throws(() => estimateDecodedBytes(points(100), { maxValues: 50 }), /too many values/);
  for (const value of [new Map(), new Date(), () => {}, 5n]) assert.throws(() => estimateDecodedBytes({ value }), /not GeoJSON/);
});

test('the ledger refuses what does not fit beside everything else, and remembers its peak', () => {
  const ledger = new DecodedLedger(100);
  ledger.set('overlay', 40, 'no'); ledger.set('page', 60, 'no');
  assert.equal(ledger.available('page'), 60);
  assert.throws(() => ledger.set('ids', 1, 'IDs are too large'), (error) => error.limit === 'geometry-memory' && /IDs/.test(error.message));
  ledger.release('page'); ledger.set('ids', 60, 'no');
  assert.equal(ledger.peak, 100);
  ledger.clear(); assert.equal(ledger.total, 0);
});

test('the overlay index finds exactly what a full scan finds, in the bytes it declares', () => {
  let seed = 7;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const make = (size) => { const x = random() * 100, y = random() * 100; return [x, y, x + random() * size, y + random() * size]; };
  for (const count of [0, 1, 2, 16, 17, 257, 5000]) {
    const boxes = Array.from({ length: count }, () => make(3));
    const index = new BoxIndex(boxes);
    assert.equal(index.bytes, count ? BoxIndex.bytesFor(count) : 0);
    for (let i = 0; i < 60; i++) {
      const query = make(10);
      const found = [];
      index.some(query, (item) => { found.push(item); return false; });
      assert.deepEqual(found.sort((a, b) => a - b), boxes.flatMap((b, item) => (b[0] <= query[2] && b[2] >= query[0] && b[1] <= query[3] && b[3] >= query[1] ? [item] : [])));
    }
  }
});

test('lineage keeps no credentials, long filters or unknown fields, and says what it left out', () => {
  assert.equal(sourceReference('https://user:pass@example.test/arcgis/FeatureServer/0?token=secret#x'), 'https://example.test/arcgis/FeatureServer/0');
  assert.equal(sourceReference('blob:https://example.test/1'), null);
  const lineage = { version: 1, operation: 'select', predicate: 'intersects', plan: 'remote-spatial-select', candidateCount: 9, matchCount: 2, features: [1], token: 'secret', omitted: ['overlay.geometry'],
    input: { kind: 'service', url: 'https://u:p@example.test/FeatureServer/0?token=secret', where: 'x'.repeat(MAX_LINEAGE_FILTER + 1), scope: 'filtered', uid: 'layer-3', objectIds: [1, 2] },
    overlay: { kind: 'working-layer', datasetId: 'abc-123', where: '1=1' } };
  const value = workingMetadata({ datasetId: 'out-1', lineage });
  const text = JSON.stringify(value);
  assert.ok(!/secret|u:p|layer-3|objectIds|features/.test(text));
  assert.ok(text.length < 1500);
  assert.equal(value.lineage.input.where, null);
  assert.deepEqual(value.lineage.omitted, ['overlay.geometry', 'input.where']);
  assert.equal(value.lineage.overlay.datasetId, 'abc-123');
  assert.deepEqual(workingMetadata(structuredClone(value)), value, 'reading it back changes nothing');
  assert.equal('lineage' in workingMetadata({ datasetId: 'out-1', lineage: { ...lineage, version: 2 } }), false);
});
