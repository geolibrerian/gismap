import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { decodeGeometry, readGeoPackage, tableProjection } from '../js/geopackage.js';
import { parseLocalVectorFile } from '../js/local-vector-import.js';

// Written by GDAL 3.13 (ogr2ogr), so the reader is checked against another program's file:
// towns (EPSG:4326, one without a shape), City parks (EPSG:26910), trails (EPSG:2992, with heights)
// and codes, a table without shapes.
const SAMPLE = readFileSync(new URL('./fixtures/sample.gpkg', import.meta.url));
const folder = mkdtempSync(join(tmpdir(), 'gismap-gpkg-'));
process.on('exit', () => rmSync(folder, { recursive: true, force: true }));

/** The reader's database interface over Node's SQLite, in place of the browser's. */
const open = async (bytes) => {
  const path = join(folder, `${Math.random()}.gpkg`);
  writeFileSync(path, bytes);
  const database = new DatabaseSync(path, { readOnly: true });
  return { rows: (sql) => database.prepare(sql).iterate(), close: () => database.close() };
};
/** The sample after some SQL has changed it. */
function changed(sql) {
  const path = join(folder, `${Math.random()}.gpkg`);
  writeFileSync(path, SAMPLE);
  const database = new DatabaseSync(path);
  // GDAL's triggers call its own functions, which plain SQLite does not have.
  for (const { name } of database.prepare("SELECT name FROM sqlite_master WHERE type = 'trigger'").all()) database.exec(`DROP TRIGGER "${name}"`);
  database.exec(sql);
  database.close();
  return readFileSync(path);
}
// Projections are tested without the network: a stand-in that records the definition it was given.
const definitions = [];
const offline = { open, fetchImpl: async () => { throw new Error('offline'); }, loadProjection: async () => (definition) => { definitions.push(definition); return { forward: ([x, y]) => [x / 1e6, y / 1e6] }; } };
const only = (name, options = {}) => readGeoPackage(SAMPLE, { ...offline, only: name, ...options });

test('each feature table becomes a layer, and other tables are named as left out', async () => {
  const { collections, warnings } = await readGeoPackage(SAMPLE, offline);
  assert.deepEqual(collections.map((part) => part.key), ['towns', 'City parks', 'trails']);
  assert.deepEqual(warnings, ['1 table without shapes was not added.']);
  const [portland, , nowhere] = collections[0].data.features;
  assert.deepEqual(portland.geometry, { type: 'Point', coordinates: [-122.6765, 45.5231] });
  assert.deepEqual(portland.properties, { fid: 1, name: 'Portland', pop: 652503, share: 0.153, capital: 0, founded: '1845-02-08', seen: '2024-05-06T07:08:09Z' });
  assert.equal(nowhere.geometry, null);
  assert.equal(nowhere.properties.name, 'Nowhere "Ñ"');
});

test('holes, parts and heights survive', async () => {
  const parks = (await only('City parks')).collections[0].data.features;
  assert.deepEqual(parks.map((park) => park.geometry.coordinates.map((polygon) => polygon.length)), [[2], [1, 1]]);
  const trail = (await only('trails')).collections[0].data.features[0];
  assert.deepEqual(trail.geometry.coordinates.map((position) => position[2]), [10, 20, 35.5]);
});

test('one table can be read alone, as when a project is reopened', async () => {
  assert.deepEqual((await only('trails')).collections.map((part) => part.key), ['trails']);
  await assert.rejects(only('missing'), /“missing” was not found/);
  const file = { name: 'Sample.GPKG', size: SAMPLE.length, arrayBuffer: async () => SAMPLE };
  const asked = [];
  const result = await parseLocalVectorFile(file, { collectionKey: 'towns', loadGeoPackage: async () => ({ readGeoPackage: async (_, options) => { asked.push(options.only); return { collections: [], warnings: [] }; } }) });
  assert.equal(result.extension, 'gpkg');
  assert.deepEqual(asked, ['towns']);
});

test('a file left in write-ahead mode opens', async () => {
  const wal = Buffer.from(SAMPLE);
  wal[18] = wal[19] = 2;
  let seen;
  const buffer = new Uint8Array(wal).buffer;
  await readGeoPackage(buffer, { ...offline, only: 'towns', open: (bytes) => { seen = [bytes[18], bytes[19]]; return open(bytes); } });
  assert.deepEqual(seen, [1, 1]);
});

test('names are quoted, and binary columns are left out', async () => {
  const bytes = changed(`CREATE TABLE "a ""b"" c" (fid INTEGER PRIMARY KEY, geom POINT, photo BLOB, n INTEGER);
    INSERT INTO "a ""b"" c" SELECT fid, geom, x'0102', 7 FROM towns WHERE fid = 1;
    INSERT INTO gpkg_contents (table_name, data_type, identifier, srs_id) VALUES ('a "b" c', 'features', 'odd', 4326);
    INSERT INTO gpkg_geometry_columns VALUES ('a "b" c', 'geom', 'POINT', 4326, 0, 0);`);
  const { collections } = await readGeoPackage(bytes, { ...offline, only: 'a "b" c' });
  assert.deepEqual(collections[0].data.features[0].properties, { fid: 1, n: 7 });
});

test('files that cannot be shown say why', async () => {
  await assert.rejects(readGeoPackage(new TextEncoder().encode('{"type":"FeatureCollection"}'), offline), /not a GeoPackage/);
  await assert.rejects(readGeoPackage(changed("DELETE FROM gpkg_geometry_columns"), offline), /no vector layers/);
  const unplaced = await readGeoPackage(changed("UPDATE gpkg_geometry_columns SET srs_id = 0 WHERE table_name = 'towns'"), offline);
  assert.deepEqual(unplaced.collections.map((part) => part.key), ['City parks', 'trails']);
  assert.match(unplaced.warnings[0], /“towns” has no coordinate system/);
  const damaged = await readGeoPackage(changed("UPDATE towns SET geom = x'4750000100000000010A' WHERE fid = 2"), { ...offline, only: 'towns' });
  assert.equal(damaged.collections[0].data.features.length, 3);
  assert.match(damaged.warnings.join(' '), /1 shape in “towns” could not be read/);
});

test('geometry headers, dimensions and empty shapes are read as the standard says', () => {
  const hex = (text) => Uint8Array.from(Buffer.from(text.replaceAll(' ', ''), 'hex'));
  const big = (value) => { const b = Buffer.alloc(8); b.writeDoubleBE(value); return b.toString('hex'); };
  const nan = '7ff8000000000000';
  // Big-endian, no envelope; then M and ZM (the measure is dropped, the height kept).
  assert.deepEqual(decodeGeometry(hex(`4750 00 00 000010e6 00 00000001 ${big(1)}${big(2)}`)), { type: 'Point', coordinates: [1, 2] });
  assert.deepEqual(decodeGeometry(hex(`4750 00 00 000010e6 00 000007d1 ${big(1)}${big(2)}${big(9)}`)).coordinates, [1, 2]);
  assert.deepEqual(decodeGeometry(hex(`4750 00 00 000010e6 00 00000bb9 ${big(1)}${big(2)}${big(3)}${big(9)}`)).coordinates, [1, 2, 3]);
  assert.equal(decodeGeometry(hex(`4750 00 10 000010e6 00 00000001 ${nan}${nan}`)), null);
  assert.equal(decodeGeometry(null), null);
  // An XY envelope comes before the shape, and a surface of plain polygons is a MultiPolygon.
  const ring = `00000004 ${big(0)}${big(0)} ${big(1)}${big(0)} ${big(1)}${big(1)} ${big(0)}${big(0)}`;
  assert.deepEqual(decodeGeometry(hex(`4750 00 02 000010e6 ${big(0).repeat(4)} 00 0000000c 00000001 00 00000003 00000001 ${ring}`)), { type: 'MultiPolygon', coordinates: [[[[0, 0], [1, 0], [1, 1], [0, 0]]]] });
  assert.throws(() => decodeGeometry(hex(`4750 00 00 000010e6 00 00000008 00000000`)), /cannot be shown/);
});

test('coordinate systems are looked up by code, and doubtful ones are flagged', async () => {
  const srs = (code, definition = '') => ({ id: code, organization: 'EPSG', code, definition });
  const answer = (text) => ({ ...offline, fetchImpl: async (url) => { assert.match(url, /^https:\/\/epsg\.io\/\d+\.proj4$/); return { ok: true, text: async () => text }; } });
  definitions.length = 0;
  assert.deepEqual((await tableProjection(srs(4326), offline)).forward(5, 6), [5, 6]);
  // A missing correction grid becomes the published average shift, and the Dutch one is put right.
  assert.equal((await tableProjection(srs(27700), answer('+proj=tmerc +ellps=airy +nadgrids=uk_os_OSTN15_NTv2_OSGBtoETRS.tif +units=m'))).note, null);
  await tableProjection(srs(28992), answer('+proj=sterea +ellps=bessel +towgs84=565.4171,50.3319,465.5524,1.9342,-1.6677,9.1019,4.0725 +units=m'));
  assert.match(definitions[0], /\+towgs84=446\.448,/);
  assert.match(definitions[1], /\+towgs84=565\.2369,.*4\.0812 \+units=m$/);
  assert.equal((await tableProjection(srs(2154), answer('+proj=lcc +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +units=m'))).note, null);
  assert.match((await tableProjection(srs(2391), answer('+proj=tmerc +ellps=intl +towgs84=-96.062,-82.428,-121.753 +units=m'))).note, /older coordinate system/);
  // Offline, the file's own text is used; an older ellipsoid in it is flagged.
  assert.equal((await tableProjection(srs(2992, 'PROJCS["x",GEOGCS["NAD83",DATUM["d",SPHEROID["GRS 1980",6378137,298.257]],UNIT["degree",0.0174]],UNIT["foot",0.3048]]'), offline)).note, null);
  assert.match((await tableProjection(srs(2392, 'PROJCS["x",GEOGCS["KKJ",DATUM["d",SPHEROID["International 1924",6378388,297]],UNIT["degree",0.0174]],UNIT["metre",1]]'), offline)).note, /older coordinate system/);
  await assert.rejects(tableProjection(srs(2391), offline), /could not be looked up/);
  await assert.rejects(tableProjection(srs(3140), answer('+proj=cass +ellps=GRS80 +units=link')), /cannot be converted/);
  await assert.rejects(tableProjection({ id: -1, organization: 'NONE', code: -1, definition: 'undefined' }, offline), /no coordinate system/);
});
