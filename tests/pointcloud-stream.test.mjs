// Streamed point clouds: COPC and EPT reading, choosing nodes for a view, and placing points.
// The decoder is a stand-in here; the real one and the drawing are checked in a browser.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { wktCrs } from "../js/pointcloud-las.js";
import { RangeUnsupportedError, ROOT_KEY, boxOnScreen, offCentre, byteReader, childKeys, isCopcHead, isEptUrl, nodeBox, openCopc, openEpt, parseCopcHierarchy, selectNodes } from "../js/pointcloud-octree.js";
import { cloudProjection, decodeChunk, placePoints } from "../js/pointcloud-read.js";
import { fromMercator, mercator, mercatorScale } from "../js/geo-frame.js";
import { normalizeScene3d, scene3dTypeFor } from "../js/scene3d.js";
import { cutLimits, toggleClass } from "../js/pointcloud-controls.js";
import { classifyLink } from "../js/data-link-detect.js";
import { assertPackageSize } from "../js/project.js";

const COMPOUND = 'COMPD_CS["NAD83 / Oregon GIC Lambert (ft) + NAVD88 height (ftUS)",PROJCS["NAD83 / Oregon GIC Lambert (ft)",GEOGCS["NAD83",DATUM["North_American_Datum_1983",SPHEROID["GRS 1980",6378137,298.257222101,AUTHORITY["EPSG","7019"]],AUTHORITY["EPSG","6269"]],UNIT["degree",0.0174532925199433,AUTHORITY["EPSG","9122"]],AUTHORITY["EPSG","4269"]],PROJECTION["Lambert_Conformal_Conic_2SP"],UNIT["foot",0.3048,AUTHORITY["EPSG","9002"]],AUTHORITY["EPSG","2992"]],VERT_CS["NAVD88 height (ftUS)",VERT_DATUM["North American Vertical Datum 1988",2005,AUTHORITY["EPSG","5103"]],UNIT["US survey foot",0.304800609601219,AUTHORITY["EPSG","9003"]],AUTHORITY["EPSG","6360"]]]';

/** A COPC file in WGS84 degrees: a root node, one child, and one child on a second index page. */
function makeCopc() {
  const pointOffset = 375 + 54 + 160, pageA = 1000, pageB = 1064 + 32;
  const buffer = new ArrayBuffer(1200), view = new DataView(buffer), bytes = new Uint8Array(buffer);
  const write = (at, value) => bytes.set(new TextEncoder().encode(value), at);
  write(0, "LASF"); view.setUint8(24, 1); view.setUint8(25, 4);
  view.setUint16(94, 375, true); view.setUint32(96, pointOffset, true); view.setUint32(100, 1, true);
  view.setUint8(104, 6 | 0x80); view.setUint16(105, 30, true);
  [0.0001, 0.0001, 0.01].forEach((value, i) => view.setFloat64(131 + i * 8, value, true));
  // max/min pairs for x, y and z
  [10.8, 10, 45.8, 45, 90, 50].forEach((value, i) => view.setFloat64(179 + i * 8, value, true));
  view.setBigUint64(247, 60n, true);
  write(377, "copc"); view.setUint16(375 + 18, 1, true); view.setUint16(375 + 20, 160, true);
  [10.5, 45.5, 50.5, 0.5, 1 / 128].forEach((value, i) => view.setFloat64(429 + i * 8, value, true));
  view.setBigUint64(429 + 40, BigInt(pageA), true); view.setBigUint64(429 + 48, 96n, true);
  const entry = (at, key, offset, length, count) => { key.forEach((value, i) => view.setInt32(at + i * 4, value, true)); view.setBigUint64(at + 16, BigInt(offset), true); view.setInt32(at + 24, length, true); view.setInt32(at + 28, count, true); };
  entry(pageA, [0, 0, 0, 0], 600, 10, 30); entry(pageA + 32, [1, 0, 0, 0], 610, 10, 20); entry(pageA + 64, [1, 1, 0, 0], pageB, 32, -1);
  entry(pageB, [1, 1, 0, 0], 620, 10, 10);
  return buffer;
}

test("a compound WKT gives the map projection's own code and the units of its heights", () => {
  const crs = wktCrs(COMPOUND);
  assert.equal(crs.epsg, 2992, "not 7019, the ellipsoid inside it");
  assert.match(crs.wkt, /^PROJCS\["NAD83 \/ Oregon GIC Lambert \(ft\)".*"2992"\]\]$/);
  assert.equal(crs.verticalFactor, 0.304800609601219);
  assert.equal(wktCrs('PROJCRS["x",BASEGEOGCRS["y",ID["EPSG",4269]],CONVERSION["z",ID["EPSG",16010]],ID["EPSG",26910]]').epsg, 26910);
  assert.equal(wktCrs('PROJCS["local",GEOGCS["y",AUTHORITY["EPSG","4269"]],UNIT["metre",1]]').epsg, null, "a system without a code of its own has none");
  assert.deepEqual(wktCrs(""), { epsg: null, wkt: null, verticalFactor: null });
});

test("COPC: header, index pages and node addresses, from a local file read in pieces", async () => {
  const buffer = makeCopc();
  const reads = [];
  const file = { size: buffer.byteLength, slice: (begin, end) => { reads.push([begin, end]); return { arrayBuffer: async () => buffer.slice(begin, end) }; } };
  const source = await openCopc({ file });
  assert.deepEqual([source.kind, source.total, source.cube, source.spacing], ["COPC", 60, { min: [10, 45, 50], size: 1 }, 1 / 128]);
  assert.deepEqual(source.extent, [10, 45, 50, 10.8, 45.8, 90]);
  const nodes = await source.loadPage(source.rootPage);
  assert.deepEqual(nodes.get("1-0-0-0"), { count: 20, offset: 610, length: 10 });
  assert.deepEqual(nodes.get("1-1-0-0"), { page: { offset: 1096, length: 32 } });
  assert.deepEqual((await source.loadPage(nodes.get("1-1-0-0").page)).get("1-1-0-0").count, 10);
  const request = source.request("1-0-0-0", nodes.get("1-0-0-0"));
  assert.deepEqual([request.begin, request.end, request.count, request.pointFormat, request.file === file], [610, 620, 20, 6, true]);
  assert.ok(reads.every(([begin, end]) => end - begin <= 65536));
  assert.throws(() => parseCopcHierarchy(new Uint8Array(33)), /damaged/);
});

test("a plain LAZ file is not taken for COPC, and a server without byte ranges is noticed", async () => {
  const plain = makeCopc();
  new Uint8Array(plain).set([0, 0, 0, 0], 377);
  assert.equal(isCopcHead(new Uint8Array(plain)), false);
  const file = { size: plain.byteLength, slice: (begin, end) => ({ arrayBuffer: async () => plain.slice(begin, end) }) };
  assert.equal(await openCopc({ file }), null);
  let cancelled = false;
  const whole = async () => ({ status: 200, ok: true, body: { cancel: async () => { cancelled = true; } } });
  await assert.rejects(openCopc({ url: "https://example.org/a.laz" }, { fetchImpl: whole }), RangeUnsupportedError);
  assert.ok(cancelled, "the whole file is not left downloading");
  await assert.rejects(byteReader({ url: "https://example.org/a.laz" }, { fetchImpl: async () => ({ status: 404, ok: false }) })(0, 10), /HTTP 404/);
});

test("EPT: dataset details, index pages and node files, keeping a query such as a signature", async () => {
  const asked = [];
  const answers = {
    "ept.json": { bounds: [0, 0, 0, 1000, 1000, 1000], boundsConforming: [100, 100, 5, 900, 900, 60], dataType: "laszip", points: 500, span: 100, srs: { authority: "EPSG", horizontal: "3857" } },
    "ept-hierarchy/0-0-0-0.json": { "0-0-0-0": 100, "1-0-0-0": -1, junk: 4 },
  };
  const fetchImpl = async (url) => { asked.push(url); const body = answers[url.replace("https://example.org/set/", "").split("?")[0]]; return { ok: Boolean(body), status: body ? 200 : 404, json: async () => body }; };
  const source = await openEpt("https://example.org/set/ept.json?sig=1", { fetchImpl });
  assert.deepEqual([source.kind, source.total, source.spacing, source.crs.epsg], ["EPT", 500, 10, 3857]);
  assert.deepEqual(source.extent, [100, 100, 5, 900, 900, 60]);
  const nodes = await source.loadPage(source.rootPage);
  assert.deepEqual([...nodes], [["0-0-0-0", { count: 100 }], ["1-0-0-0", { page: { key: "1-0-0-0" } }]]);
  assert.equal(source.request("0-0-0-0", nodes.get("0-0-0-0")).url, "https://example.org/set/ept-data/0-0-0-0.laz?sig=1");
  assert.ok(asked.every((url) => url.endsWith("?sig=1")));
  answers["ept.json"] = { ...answers["ept.json"], dataType: "zstandard" };
  await assert.rejects(openEpt("https://example.org/set/ept.json", { fetchImpl }), /zstandard.*only LAZ/);
});

test("the tree: children, boxes cut to the data, and boxes in and out of view", () => {
  assert.deepEqual([childKeys("1-1-0-2").length, childKeys("1-1-0-2")[7]], [8, "2-3-1-5"]);
  const tree = { cube: { min: [0, 0, 0], size: 100 }, extent: [0, 0, 10, 40, 100, 20] };
  assert.deepEqual(nodeBox(tree, "1-0-1-0"), [0, 50, 10, 40, 100, 20]);
  assert.equal(nodeBox(tree, "1-1-0-0"), null, "no data on that side");
  // Looking straight down from w = 2 with a focal length of 1.
  const matrix = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, -1, 0, 0, 0, 2];
  assert.equal(boxOnScreen([-0.1, -0.1, 0, 0.1, 0.1, 0], matrix, 800), 200);
  assert.equal(boxOnScreen([-0.1, -0.1, 0, 0.1, 0.1, 1], matrix, 800), 400, "the nearest corner counts");
  assert.equal(boxOnScreen([5, 0, 0, 6, 1, 0], matrix, 800), null);
  assert.deepEqual([offCentre([-1, -1, 0, 1, 1, 0], matrix), offCentre([0.5, -1, 0, 1.5, 1, 0], matrix), offCentre([9, 0, 0, 9, 0, 0], matrix)], [0, 0.5, 1]);
  assert.ok(boxOnScreen([-9, -9, 0, 9, 9, 5], matrix, 800) > 1e6, "a box around the viewer is as near as can be");
});

test("nodes are chosen nearest detail first, within the budget, parents before children", () => {
  const nodes = new Map([[ROOT_KEY, { count: 100 }], ["1-0-0-0", { count: 100 }], ["1-1-0-0", { count: 100 }], ["1-0-1-0", { page: { key: "1-0-1-0" } }], ["2-0-0-0", { count: 100 }], ["2-2-0-0", { count: 100 }]]);
  const px = { [ROOT_KEY]: 16, "1-0-0-0": 8, "1-1-0-0": 2, "1-0-1-0": 3, "2-0-0-0": 4, "2-2-0-0": 1 };
  const measure = (key) => px[key] ?? null;
  const all = selectNodes({ nodes, measure, budget: 1000 });
  assert.deepEqual(all.keys, [ROOT_KEY, "1-0-0-0", "2-0-0-0", "1-1-0-0", "2-2-0-0"]);
  assert.deepEqual(all.pages, [{ key: "1-0-1-0", page: { key: "1-0-1-0" } }]);
  assert.deepEqual(selectNodes({ nodes, measure, budget: 300 }).keys, [ROOT_KEY, "1-0-0-0", "2-0-0-0"]);
  assert.deepEqual(selectNodes({ nodes, measure, budget: 10 }).keys, [ROOT_KEY], "the root is drawn whatever its size");
  assert.deepEqual(selectNodes({ nodes, measure, budget: 1000, spacingPx: 5 }).keys, [ROOT_KEY, "1-0-0-0", "2-0-0-0", "1-1-0-0"], "points already this close together are not split further");
  assert.deepEqual(selectNodes({ nodes, measure, budget: 200, rank: (key, value) => (key === "1-1-0-0" ? 50 : value) }).keys, [ROOT_KEY, "1-1-0-0"], "another order, such as the middle of the view first");
  assert.deepEqual(selectNodes({ nodes, measure: () => null, budget: 1000 }).keys, []);
});

test("points are placed in metres around their own origin, with colour, class and return packed", async () => {
  const { projection, zFactor } = await cloudProjection({ epsg: 4326, verticalFactor: 0.5 });
  assert.equal(zFactor, 0.5);
  const cloud = { count: 2, positions: Float64Array.of(10, 45, 100, 10.001, 45, 200), intensity: Uint16Array.of(258, 0), classification: Uint8Array.of(2, 18), returns: Uint8Array.of(1 | 3 << 4, 3 | 3 << 4), rgb: Uint16Array.of(65535, 0, 0, 0, 32768, 0) };
  const placed = placePoints(cloud, { projection, zFactor });
  const [x] = mercator(10.0005, 45);
  assert.ok(Math.abs(placed.origin[0] - x) < 1e-12);
  const width = placed.positions[3] - placed.positions[0];
  assert.ok(Math.abs(width - 0.001 * 111319.49 * Math.cos(Math.PI / 4)) < 0.05, `${width} m`);
  assert.deepEqual([placed.positions[2], placed.positions[5], placed.heights], [50, 100, [50, 100]]);
  assert.deepEqual([...placed.colors], [255, 0, 0, 2, 0, 127, 0, 18]);
  assert.deepEqual([...placed.details], [1, 2, 1, 3, 0, 0, 3, 3]);
  assert.deepEqual([placed.classCounts[2], placed.classCounts[18], placed.rgbMax], [1, 1, 65535]);
  assert.throws(() => placePoints({ ...cloud, positions: Float64Array.of(551000, 4180000, 1, 551000, 4180000, 1) }, { projection }), /check the CRS/);
  await assert.rejects(cloudProjection({}), /which coordinate system/);
  const [lon, lat] = fromMercator(...mercator(-122.4, 37.7));
  assert.ok(Math.abs(lon + 122.4) < 1e-9 && Math.abs(lat - 37.7) < 1e-9 && mercatorScale(60) > mercatorScale(0));
});

test("a COPC chunk is decoded point by point and the decoder's memory is given back", () => {
  const heap = new ArrayBuffer(4096), freed = [];
  let next = 64, made = 0, deleted = 0;
  const lazPerf = {
    HEAPU8: new Uint8Array(heap), _malloc: (size) => { const at = next; next += size; return at; }, _free: (at) => freed.push(at),
    ChunkDecoder: class { constructor() { made++; this.i = 0; } open(format, length, data) { assert.deepEqual([format, length], [6, 30]); this.data = data; } getPoint(at) { new DataView(heap).setInt32(at, 100 + this.i++, true); new DataView(heap).setUint8(at + 16, 2); } delete() { deleted++; } },
  };
  const cloud = decodeChunk(new Uint8Array(10), lazPerf, { pointFormat: 6, pointLength: 30, scale: [0.5, 1, 1], offset: [1000, 0, 0], count: 3 });
  assert.deepEqual([cloud.count, cloud.positions[0], cloud.positions[6], cloud.classification[1]], [3, 1050, 1051, 2]);
  assert.deepEqual([made, deleted, freed.length], [1, 1, 2]);
});

test("point options: streams by address, hidden classes, ranges, and shapes stay bounded", () => {
  assert.deepEqual([scene3dTypeFor("https://x.org/set/ept.json?a=1"), scene3dTypeFor("a.copc.laz"), scene3dTypeFor("https://x.org/adept.json")], ["pointcloud", "pointcloud", null]);
  assert.ok(isEptUrl("https://x.org/set/ept.json") && !isEptUrl("https://x.org/adept.json"));
  const options = normalizeScene3d({ colorBy: "returns", pointShape: "circle", colorRange: [5, 40], elevationRange: [null, 90], hideClasses: [7, 7, 18, 999] });
  assert.deepEqual([options.colorBy, options.pointShape, options.colorRange, options.elevationRange, options.hideClasses], ["returns", "circle", [5, 40], [null, 90], [7, 18]]);
  const bad = normalizeScene3d({ colorRange: [9, 1], elevationRange: [null, null], pointShape: "star", hideClasses: [] });
  for (const key of ["colorRange", "elevationRange", "pointShape", "hideClasses"]) assert.equal(key in bad, false, key);
  assert.deepEqual(toggleClass({}, 7, false), { classes: null, hideClasses: [7] });
  assert.deepEqual(toggleClass({ hideClasses: [7] }, 7, true), { classes: null, hideClasses: null });
  assert.deepEqual(toggleClass({ classes: [2] }, 5, true), { classes: [2, 5], hideClasses: null });
  assert.deepEqual(cutLimits({ colorMode: "elevation", colorRange: [10, 20], heightRange: [-500, 9000] }), [0, 40], "stray points do not stretch the sliders");
});

test("pasted links to point clouds are recognised, and ept.json is not taken for GeoJSON", () => {
  const best = (url) => classifyLink(url).candidates.map(({ type }) => type);
  assert.deepEqual(best("https://s3-us-west-2.amazonaws.com/usgs-lidar-public/CA_SanFrancisco_1_B23/ept.json"), ["pointcloud"]);
  assert.deepEqual(best("https://example.org/a.copc.laz"), ["pointcloud"]);
  assert.deepEqual(best("https://example.org/a.las?x=1"), ["pointcloud"]);
  assert.deepEqual(best("https://example.org/pole.glb"), ["model"]);
  assert.equal(best("https://example.org/data.json")[0], "geojson");
});

test("the LAZ decoder ships with the app, with its licence, and every module names one version", () => {
  const text = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
  assert.match(text("js/vendor/LICENSE-laz-perf.txt"), /laz-perf 0\.0\.7[\s\S]*Apache License/);
  assert.match(text("js/pointcloud-worker.js"), /importScripts\("\.\/vendor\/laz-perf-0\.0\.7\.js"\)/);
  assert.equal(readFileSync(new URL("../js/vendor/laz-perf-0.0.7.wasm", import.meta.url)).subarray(1, 4).toString(), "asm");
});

test("a project package refuses local files too big to zip in memory, naming the largest", () => {
  const sizes = { a: 300, b: 900, c: null, d: 5000 };
  const map = { getLayers: () => [{ uid: "a", title: "Roads" }, { uid: "b", title: "Survey" }, { uid: "c", title: "Online" }, { uid: "d", title: "Not packaged" }], getLayerConfig: ({ uid }) => (uid === "d" ? {} : { projectPath: `data/${uid}` }), getLocalAsset: (uid) => (sizes[uid] ? { size: sizes[uid] } : null) };
  assert.doesNotThrow(() => assertPackageSize(map, 1200));
  assert.throws(() => assertPackageSize(map, 1199), /too large.*"Survey"/);
});
