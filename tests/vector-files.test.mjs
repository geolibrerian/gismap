import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { openWithDuckdb, readVectorFile } from '../js/vector-files.js';
import { parseLocalVectorFile } from '../js/local-vector-import.js';

// One point in EPSG:27700, written by GDAL 3.13, to check the header against another program's file.
const LONDON = readFileSync(new URL('./fixtures/london.fgb', import.meta.url));
const copy = (bytes) => new Uint8Array(bytes).buffer;
const encode = (value) => new TextEncoder().encode(value).buffer;

/** Little-endian WKB for a GeoJSON geometry. */
function wkb(geometry) {
  const out = [];
  const u32 = (value) => out.push(...new Uint8Array(new Uint32Array([value]).buffer));
  const position = (values) => out.push(...new Uint8Array(new Float64Array(values.slice(0, 2)).buffer));
  const line = (positions) => { u32(positions.length); positions.forEach(position); };
  const write = ({ type, coordinates, geometries }) => {
    const code = ['Point', 'LineString', 'Polygon', 'MultiPoint', 'MultiLineString', 'MultiPolygon', 'GeometryCollection', 'CircularString'].indexOf(type) + 1;
    out.push(1); u32(code);
    if (code === 1) position(coordinates);
    else if (code === 2 || code === 8) line(coordinates);
    else if (code === 3) { u32(coordinates.length); coordinates.forEach(line); }
    else {
      const parts = geometries || coordinates.map((part) => ({ type: type.slice(5), coordinates: part }));
      u32(parts.length); parts.forEach(write);
    }
  };
  write(geometry);
  return new Uint8Array(out);
}
const WGS84 = { auth_name: 'EPSG', auth_code: '4326', wkt: '' };
const point = (x, y) => ({ type: 'Point', coordinates: [x, y] });
const line = (...coordinates) => ({ type: 'LineString', coordinates });

/** Stands in for DuckDB: tables = { name: { crs, columns, rows: [[...values, geometry]] } }. */
function reader(tables, log = []) {
  return async () => ({
    layers: async () => Object.entries(tables).filter(([, table]) => !table.hidden).map(([name, { crs = null }]) => ({ name, geometry_fields: [{ crs }] })),
    table: async (name, { only } = {}) => {
      log.push(name);
      const { columns, rows } = tables[name];
      if (only) return { columns: only.map((column) => ({ name: column, type: 'DOUBLE' })), rows: rows.map((row) => only.map((column) => row[columns.indexOf(column)])) };
      return { columns: [...columns.map((column) => ({ name: column, type: 'VARCHAR' })), { name: 'geom', type: 'WKB_BLOB' }], rows: rows.map((row) => [...row.slice(0, -1), row.at(-1) && wkb(row.at(-1))]) };
    },
    close: async () => log.push('closed'),
  });
}
const offline = { fetchImpl: async () => { throw new Error('offline'); }, loadProjection: async () => (definition) => ({ forward: ([x, y]) => [x / 1e6, y / 1e6], definition }) };
const GPX = encode('<?xml version="1.0"?><gpx version="1.1" xmlns="http://www.topografix.com/GPX/1/1"></gpx>');
const DXF = encode('  0\nSECTION\n  2\nHEADER\n  0\nENDSEC\n  0\nEOF\n');
const GML = '<w:FeatureCollection xmlns:gml="http://www.opengis.net/gml/3.2"';

test('GPX gives waypoints, routes and tracks, with heights, UTC times and no empty columns', async () => {
  const log = [];
  const tables = {
    waypoints: { crs: WGS84, columns: ['ele', 'time', 'name', 'cmt'], rows: [[12.5, '2024-05-06T07:08:09', 'Camp', null, point(-122.6, 45.5)]] },
    routes: { crs: WGS84, columns: ['name'], rows: [] },
    tracks: { crs: WGS84, columns: ['name', 'src'], rows: [['Day 1', '', { type: 'MultiLineString', coordinates: [[[1, 2], [3, 4]], [[5, 6], [7, 8]]] }], ['No heights', null, line([1, 2], [3, 4])]] },
    route_points: { crs: WGS84, columns: ['route_fid', 'ele'], rows: [] },
    track_points: { crs: WGS84, columns: ['track_fid', 'ele'], rows: [[0, 10, null], [0, 20, null], [0, 30, null], [0, 40, null], [1, null, null], [1, null, null]] },
  };
  const { collections, warnings } = await readVectorFile(GPX, 'gpx', { open: reader(tables, log) });
  assert.deepEqual(collections.map((part) => part.key), ['waypoints', 'tracks']);
  assert.deepEqual(collections[0].data.features[0].properties, { ele: 12.5, time: '2024-05-06T07:08:09Z', name: 'Camp' });
  const [first, second] = collections[1].data.features;
  assert.deepEqual(first.geometry.coordinates, [[[1, 2, 10], [3, 4, 20]], [[5, 6, 30], [7, 8, 40]]]);
  assert.deepEqual(first.properties, { name: 'Day 1' });
  assert.deepEqual(second.geometry.coordinates, [[1, 2], [3, 4]]);
  assert.deepEqual(warnings, []);
  assert.equal(log.at(-1), 'closed');
});

test('a drawing asks for its coordinate system, then splits into one layer for each kind of shape', async () => {
  const entities = { columns: ['Layer', 'PaperSpace', 'Text', 'Linetype'], rows: [
    ['ROADS', null, null, null, line([500000, 45e6], [510000, 46e6])],
    ['LABELS', null, 'Tank 1', null, point(500000, 45e6)],
    ['SYMBOLS', null, null, null, { type: 'GeometryCollection', geometries: [point(1e6, 2e6), line([1e6, 2e6], [3e6, 4e6])] }],
    ['TITLE', true, 'Sheet 1', null, point(1, 1)],
  ] };
  await assert.rejects(readVectorFile(DXF, 'dxf', { open: reader({ entities }), ...offline }), /which coordinate system/);
  await assert.rejects(readVectorFile(DXF, 'dxf', { open: reader({ entities }), crs: 'somewhere', ...offline }), /not a coordinate system/);
  for (const crs of ['26910', 'EPSG:26910', 'epsg: 26910']) {
    const { collections, warnings } = await readVectorFile(DXF, 'dxf', { open: reader({ entities }), crs, ...offline });
    assert.deepEqual(collections.map((part) => [part.key, part.data.features.length]), [['points', 2], ['lines', 2]]);
    assert.deepEqual(collections[0].data.features.map((feature) => feature.properties), [{ Layer: 'LABELS', Text: 'Tank 1' }, { Layer: 'SYMBOLS', Text: null }]);
    assert.deepEqual(collections[0].data.features[0].geometry.coordinates, [0.5, 45]);
    assert.deepEqual(warnings, ['1 shape on paper layouts was left out.']);
  }
  // Reopening a project asks for one part by its key.
  const lines = await readVectorFile(DXF, 'dxf', { open: reader({ entities }), crs: 'EPSG:26910', only: 'lines', ...offline });
  assert.deepEqual(lines.collections.map((part) => part.key), ['lines']);
  await assert.rejects(readVectorFile(encode('AutoCAD Binary DXF\r\n'), 'dxf'), /binary DXF/);
});

test('groups of points become single points, and records without a shape stay in the table', async () => {
  const table = { crs: WGS84, columns: ['n'], rows: [['a', point(1, 2)], ['b', { type: 'MultiPoint', coordinates: [[3, 4], [5, 6]] }], ['c', null], ['arc', { type: 'CircularString', coordinates: [[0, 0], [1, 1], [2, 0]] }]] };
  const { collections, warnings } = await readVectorFile(encode(`${GML}/>`), 'gml', { open: reader({ wells: table }) });
  assert.equal(collections.length, 1);
  assert.equal(collections[0].key, null);
  assert.deepEqual(collections[0].data.features.map((feature) => feature.geometry), [point(1, 2), point(3, 4), point(5, 6), null, null]);
  assert.deepEqual(collections[0].data.features.map((feature) => feature.properties.n), ['a', 'b', 'b', 'c', 'arc']);
  assert.deepEqual(warnings, ['1 shape in “wells” could not be read, such as true curves.', 'Groups of points in “wells” were split into single points, each with the group’s values.']);
});

test('several layers keep their names, and one can be read alone', async () => {
  const tables = { areas: { crs: WGS84, columns: ['n'], rows: [['a', point(1, 2)], ['b', line([1, 2], [3, 4])]] }, area: { crs: WGS84, columns: ['n'], rows: [['a', point(1, 2)]] } };
  const all = await readVectorFile(encode(`${GML}/>`), 'gml', { open: reader(tables) });
  assert.deepEqual(all.collections.map((part) => part.key), ['areas (points)', 'areas (lines)', 'area']);
  for (const only of all.collections.map((part) => part.key)) {
    assert.deepEqual((await readVectorFile(encode(`${GML}/>`), 'gml', { open: reader(tables), only })).collections.map((part) => part.key), [only]);
  }
  await assert.rejects(readVectorFile(encode(`${GML}/>`), 'gml', { open: reader(tables), only: 'missing' }), /“missing” was not found/);
});

test('the coordinate system of a FlatGeobuf file is read from its header and hidden from DuckDB', async () => {
  let given;
  const definitions = [];
  const open = async (bytes) => { given = bytes; return (await reader({ p: { columns: ['n'], rows: [['a', point(530041, 180358)]] } }))(); };
  const loadProjection = async () => (definition) => { definitions.push(definition); return { forward: () => [-0.1276, 51.5072] }; };
  const { collections, warnings } = await readVectorFile(copy(LONDON), 'fgb', { open, loadProjection, fetchImpl: async (url) => { assert.equal(url, 'https://epsg.io/27700.proj4'); return { ok: true, text: async () => '+proj=tmerc +ellps=airy +nadgrids=uk_os_OSTN15_NTv2_OSGBtoETRS.tif +units=m +no_defs' }; } });
  assert.deepEqual(collections[0].data.features[0].geometry.coordinates, [-0.1276, 51.5072]);
  assert.deepEqual(definitions, ['+proj=tmerc +ellps=airy +towgs84=446.448,-125.157,542.06,0.15,0.247,0.842,-20.489 +units=m +no_defs']);
  assert.deepEqual(warnings, []);
  assert.equal(given.length, LONDON.length);
  assert.equal(given.filter((byte, index) => byte !== LONDON[index]).length > 0, true);
  // What DuckDB is given has no coordinate system left in it.
  await assert.rejects(readVectorFile(copy(given), 'fgb', { open }), /which coordinate system/);
});

test('GML that DuckDB cannot describe is read by the names and code in its text', async () => {
  const source = encode(`${GML} gml:id="all"><w:member><w:Well gml:id="w.1"><w:shape><gml:Point srsName="urn:ogc:def:crs:EPSG::26910" gml:id="g.1"/></w:shape></w:Well></w:member></w:FeatureCollection>`);
  const tables = { Well: { columns: ['depth'], rows: [[3, point(500000, 45e6)]] } };
  const open = async () => ({ ...await reader(tables)(), layers: async () => { throw new Error('Transformation cannot be formatted'); } });
  const { collections } = await readVectorFile(source, 'gml', { open, ...offline });
  assert.deepEqual(collections[0].data.features, [{ type: 'Feature', geometry: { type: 'Point', coordinates: [0.5, 45] }, properties: { depth: 3 } }]);
  await assert.rejects(readVectorFile(source, 'gml', { open: async () => ({ layers: async () => null, table: async () => { throw new Error('no such layer'); }, close: async () => {} }), ...offline }), /EPSG:26910\) may be too new/);
});

test('TopoJSON is longitude and latitude unless its numbers say otherwise, also when saved as .json', async () => {
  const topology = { objects: { a: {} }, arcs: [], type: 'Topology' };
  let given;
  const open = (x, y) => async (bytes) => { given = new TextDecoder().decode(bytes); return (await reader({ a: { columns: ['n'], rows: [['a', point(x, y)]] } }))(); };
  const { collections } = await readVectorFile(encode(JSON.stringify(topology)), 'topojson', { open: open(-122, 45) });
  assert.deepEqual(collections[0].data.features[0].geometry.coordinates, [-122, 45]);
  assert.match(given, /^\{"type":"Topology"/); // GDAL looks for it there
  await assert.rejects(readVectorFile(encode(JSON.stringify(topology)), 'topojson', { open: open(487, 305) }), /which coordinate system/);
  await assert.rejects(readVectorFile(encode('{"type":"FeatureCollection"}'), 'topojson', { open: open(0, 0) }), /not TopoJSON/);

  const calls = [];
  const loadVectorFiles = async () => ({ readVectorFile: async (_buffer, extension, options) => { calls.push([extension, options]); return { collections: [], warnings: [] }; } });
  const parsed = await parseLocalVectorFile(new File([JSON.stringify(topology)], 'countries.json'), { loadVectorFiles, crs: 'EPSG:3857' });
  assert.equal(parsed.extension, 'topojson');
  assert.deepEqual(calls, [['topojson', { only: null, crs: 'EPSG:3857' }]]);
  assert.equal((await parseLocalVectorFile(new File(['{"type":"FeatureCollection","features":[]}'], 'a.json'), { loadVectorFiles })).extension, 'json');
});

test('a file must be what its name says, so it cannot point GDAL at another one', async () => {
  const open = async () => assert.fail('must not be opened');
  const vrt = encode('<OGRVRTDataSource><OGRVRTLayer name="x"><SrcDataSource>https://example.com/a.json</SrcDataSource></OGRVRTLayer></OGRVRTDataSource>');
  for (const extension of ['gpx', 'fgb', 'gml', 'dxf']) await assert.rejects(readVectorFile(vrt, extension, { open }), /This file is not /);
});

test('DuckDB is asked for one driver, safe names and readable values', async () => {
  const queries = [];
  const answer = (rows) => ({ toArray: () => rows, batches: [] });
  const make = (missing) => ({
    checkSpatial: async () => true, close: async () => {}, db: { registerFileBuffer: async () => {} },
    connection: { query: async (sql) => {
      queries.push(sql);
      if (/^DESCRIBE/.test(sql)) return answer([['at', 'TIMESTAMP_MS'], ['day', 'DATE'], ['tags', 'VARCHAR[]'], ['raw', 'BLOB'], ['a "b"', 'INTEGER'], ['wkb_geometry', 'WKB_BLOB']].map(([column_name, column_type]) => ({ column_name, column_type })));
      return answer(/count\(\*\)/.test(sql) ? [{ total: missing }] : []);
    } },
  });
  for (const missing of [0, 2]) {
    queries.length = 0;
    const opened = await openWithDuckdb(new Uint8Array(100), 'fgb', { client: make(missing) });
    const { columns } = await opened.table("it's");
    await opened.close();
    assert.deepEqual(columns.map((column) => column.name), ['at', 'day', 'tags', 'a "b"', 'wkb_geometry']);
    const read = queries.at(-1);
    assert.match(read, /layer='it''s', keep_wkb=true, allowed_drivers=\['FlatGeobuf'\]/);
    assert.match(read, /strftime\("at"::TIMESTAMP, .*"day"::VARCHAR AS c1, array_to_string\("tags", ', '\) AS c2, "a ""b""" AS c3, "wkb_geometry"::BLOB AS c4/);
    // A record without a shape scrambles its neighbours unless records are read one at a time.
    assert.equal(/max_batch_size=1\)/.test(read), missing > 0);
  }
});
