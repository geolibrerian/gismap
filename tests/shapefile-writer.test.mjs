import assert from "node:assert/strict";
import { test } from "node:test";
import { crc32 } from "node:zlib";
import { ShapefileWriter } from "../js/export/shapefile-writer.js";
import { graphicToGeoJSONFeature } from "../js/export/export-core.js";

const feature = (type, coordinates, properties = {}) => ({ type: "Feature", geometry: type && { type, coordinates }, properties });
const square = (x, y, size, clockwise = false) => {
  const ring = [[x, y], [x + size, y], [x + size, y + size], [x, y + size], [x, y]];
  return clockwise ? ring.reverse() : ring;
};
const area = (ring) => ring.slice(1).reduce((sum, [x, y], index) => sum + ring[index][0] * y - x * ring[index][1], 0) / 2;

/** Reads the archive back from its directory, checking every offset, size and checksum. */
async function unzip(blob) {
  const bytes = Buffer.from(await blob.arrayBuffer());
  const end = bytes.length - 22;
  assert.equal(bytes.readUInt32LE(end), 0x06054b50);
  const files = {};
  let at = bytes.readUInt32LE(end + 16);
  for (let left = bytes.readUInt16LE(end + 10); left > 0; left -= 1) {
    assert.equal(bytes.readUInt32LE(at), 0x02014b50);
    const size = bytes.readUInt32LE(at + 24), nameLength = bytes.readUInt16LE(at + 28), local = bytes.readUInt32LE(at + 42);
    const name = bytes.toString("utf8", at + 46, at + 46 + nameLength);
    assert.equal(bytes.readUInt32LE(local), 0x04034b50);
    assert.equal(bytes.toString("utf8", local + 30, local + 30 + nameLength), name);
    files[name] = bytes.subarray(local + 30 + nameLength, local + 30 + nameLength + size);
    assert.equal(bytes.readUInt32LE(at + 16), crc32(files[name]), name);
    at += 46 + nameLength;
  }
  assert.equal(at, end);
  return files;
}

function readShapes(shp, shx) {
  assert.equal(shp.readInt32BE(24) * 2, shp.length);
  assert.equal(shx.readInt32BE(24) * 2, shx.length);
  const shapes = [];
  for (let at = 100; at < shp.length; at += 8 + shp.readInt32BE(at + 4) * 2) {
    const entry = 100 + shapes.length * 8;
    assert.equal(shx.readInt32BE(entry) * 2, at);
    assert.equal(shx.readInt32BE(entry + 4), shp.readInt32BE(at + 4));
    assert.equal(shp.readInt32BE(at), shapes.length + 1);
    const type = shp.readInt32LE(at + 8);
    const points = (from, count) => Array.from({ length: count }, (_, index) => [shp.readDoubleLE(from + index * 16), shp.readDoubleLE(from + index * 16 + 8)]);
    if (type === 0) shapes.push(null);
    else if (type === 1) shapes.push([points(at + 12, 1)]);
    else if (type === 8) shapes.push([points(at + 48, shp.readInt32LE(at + 44))]);
    else {
      const parts = shp.readInt32LE(at + 44), all = points(at + 52 + parts * 4, shp.readInt32LE(at + 48));
      const starts = Array.from({ length: parts }, (_, index) => shp.readInt32LE(at + 52 + index * 4));
      shapes.push(starts.map((start, index) => all.slice(start, starts[index + 1])));
    }
  }
  assert.equal(shx.length, 100 + shapes.length * 8);
  return shapes;
}

function readTable(dbf) {
  const count = dbf.readUInt32LE(4), header = dbf.readUInt16LE(8), length = dbf.readUInt16LE(10);
  assert.equal(dbf.length, header + count * length + 1);
  const fields = [];
  for (let at = 32; dbf[at] !== 13; at += 32) {
    fields.push({ name: dbf.toString("utf8", at, at + 11).replace(/\0.*$/s, ""), type: String.fromCharCode(dbf[at + 11]), width: dbf[at + 16], decimals: dbf[at + 17] });
  }
  const rows = Array.from({ length: count }, (_, row) => {
    let at = header + row * length + 1;
    return fields.map(({ width }) => dbf.toString("utf8", at, at += width).trim());
  });
  return { fields, rows };
}

async function write(batches, options = {}) {
  const writer = new ShapefileWriter({ maxBytes: 1e8, maxFeatures: 1000, name: "out", ...options });
  for (const batch of batches) writer.write(batch);
  const expected = writer.bytes;
  const files = await unzip(writer.finish());
  return { files, expected, layer: (name) => ({ shapes: readShapes(files[`out/${name}.shp`], files[`out/${name}.shx`]), ...readTable(files[`out/${name}.dbf`]) }) };
}

test("single-part and multi-part polygons are all kept, in one file", async () => {
  const { files, layer } = await write([
    [feature("Polygon", [square(0, 0, 1)], { n: 1 }), feature("MultiPolygon", [[square(10, 0, 1)], [square(20, 0, 1)]], { n: 2 })],
    [feature("Polygon", [square(5, 0, 1)], { n: 3 })],
  ]);
  assert.deepEqual(Object.keys(files).sort(), ["cpg", "dbf", "prj", "shp", "shx"].map((type) => `out/polygons.${type}`));
  const { shapes, rows } = layer("polygons");
  assert.deepEqual(shapes.map((parts) => parts.length), [1, 2, 1]);
  assert.deepEqual(rows, [["1"], ["2"], ["3"]]);
  assert.deepEqual([36, 44, 52, 60].map((at) => files["out/polygons.shp"].readDoubleLE(at)), [0, 0, 21, 1]);
});

test("each line is its own record", async () => {
  const lines = [[[0, 0], [1, 1]], [[3, 3], [4, 4], [5, 9]]];
  const { shapes, rows } = (await write([[feature("LineString", lines[0], { n: 1 }), feature("LineString", lines[1], { n: 2 }), feature("MultiLineString", lines, { n: 3 })]])).layer("lines");
  assert.deepEqual(shapes, [[lines[0]], [lines[1]], lines]);
  assert.equal(rows.length, 3);
});

test("outer rings are clockwise and holes counter-clockwise, however they arrive", async () => {
  const drawn = graphicToGeoJSONFeature({ geometry: { type: "polygon", rings: [square(0, 0, 10, true), square(2, 2, 2)] }, attributes: {} });
  const { shapes } = (await write([[
    feature("Polygon", [square(0, 0, 10), square(2, 2, 2, true)]), feature("Polygon", [square(0, 0, 10, true), square(2, 2, 2)]), drawn,
  ]])).layer("polygons");
  for (const [outer, hole] of shapes) {
    assert.equal(area(outer), -100);
    assert.equal(area(hole), 4);
  }
});

test("points, multipoints and records without a shape", async () => {
  const { files, layer, expected } = await write([[
    feature(null, null, { n: 9 }), feature("Point", [1, 2, 300], { n: 1 }), feature("MultiPoint", [[1, 1], [2, 2]]), feature("Polygon", [], { n: 8 }),
  ]]);
  assert.deepEqual(layer("points").shapes, [[[[1, 2]]], null, null]);
  assert.deepEqual(layer("points").rows, [["1"], ["9"], ["8"]]);
  assert.deepEqual(layer("multipoints").shapes, [[[[1, 1], [2, 2]]]]);
  assert.deepEqual(layer("multipoints").rows, [["1"]], "a table needs a column: records are numbered");
  assert.ok(expected > 0 && expected < Object.values(files).reduce((sum, file) => sum + file.length, 0));
  await assert.rejects(write([[feature(null, null)]]), /no shapes/);
  await assert.rejects(write([[feature("GeometryCollection", [])]]), /GeometryCollection/);
});

test("attributes: types, widths, long names, accents and gaps", async () => {
  const { fields, rows } = (await write([
    [feature("Point", [0, 0], { a_long_field_name: "é…ñ", a_long_field_label: 1.25, A_LONG_FIEld: 7, on: true, mixed: 1, big: 1e20, none: null, note: "é".repeat(200) })],
    [feature("Point", [0, 0], { a_long_field_name: null, a_long_field_label: -300, on: false, mixed: "x", tiny: 1e-7, list: [1, 2], bad: NaN })],
  ])).layer("points");
  assert.deepEqual(fields.map(({ name, type, width, decimals }) => [name, type, width, decimals]), [
    ["a_long_fie", "C", 7, 0], ["a_long_f_1", "N", 7, 2], ["A_LONG_F_2", "N", 1, 0], ["on", "L", 1, 0], ["mixed", "C", 1, 0], ["big", "C", 21, 0],
    ["none", "C", 1, 0], ["note", "C", 254, 0], ["tiny", "N", 9, 7], ["list", "C", 5, 0], ["bad", "C", 1, 0],
  ]);
  assert.deepEqual(rows[0], ["é…ñ", "1.25", "7", "T", "1", "100000000000000000000", "", "é".repeat(127), "", "", ""]);
  assert.deepEqual(rows[1], ["", "-300.00", "", "F", "x", "", "", "", "0.0000001", "[1,2]", ""]);
  const broken = (await write([[feature("Point", [0, 0], { a: "x\ud83d", b: "\ude00y", c: "after" })]])).layer("points");
  assert.deepEqual(broken.rows, [["x\ufffd", "\ufffdy", "after"]]);
});

test("attributes of several batches keep their order when fields change on the way", async () => {
  const batches = Array.from({ length: 3 }, (_, batch) => Array.from({ length: 5 }, (__, index) => feature("Point", [index, 0], {
    ...(batch !== 1 && { first: `${batch}:${index}` }), mixed: [true, 1.5, "é"][batch], ...(batch && { late: batch * 10 + index }),
  })));
  const { layer } = await write(batches);
  const { fields, rows } = layer("points");
  assert.deepEqual(fields.map(({ name, type }) => name + type), ["firstC", "mixedC", "lateN"]);
  assert.deepEqual(rows, batches.flatMap((batch) => batch.map(({ properties }) => [properties.first ?? "", String(properties.mixed), String(properties.late ?? "")])));
});

test("the limits are checked as features arrive, on the size of the files", async () => {
  const batch = Array.from({ length: 10 }, (_, index) => feature("Point", [index, 0], { n: index }));
  const { files, expected } = await write([batch]);
  assert.equal(expected, ["shp", "shx", "dbf"].reduce((sum, type) => sum + files[`out/points.${type}`].length, 0));
  await assert.rejects(write([batch, batch], { maxBytes: expected }), /limited to 1,000 features and 0 MB.*GeoJSON/);
  await assert.rejects(write([batch, batch], { maxFeatures: 19 }), /limited to 19 features/);
  const wide = Object.fromEntries(Array.from({ length: 300 }, (_, index) => [`f${index}`, "x".repeat(300)]));
  await assert.rejects(write([[feature("Point", [0, 0], wide)]]), /more fields than a Shapefile can hold/);
});
