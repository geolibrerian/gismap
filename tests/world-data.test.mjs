// What the World prototype reads: surveys, rockyweb addresses, links, the user's data, buildings and point clouds.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { createMapSpecLink } from "../js/map-spec.js";
import { readShareLocation } from "../js/map-share.js";
import { drapeOf, fittingScale, footingsOf, geoJsonAddress, readData, standing } from "../world-prototype/data.js";
import { fromEcef } from "../world-prototype/globe.js";
import { looksLikeFeet, reachOf, shareToDraw, titleOf } from "../world-prototype/lidar.js";
import { isPrivate, mapCamera, readWorldLink, sceneFromLink, writeWorldLink } from "../world-prototype/link.js";
import { CORNER, FLAG, Solid, shapesOf } from "../world-prototype/shapes.js";
import { covers, filesAt, placeOfFile, readRockyweb, readSurvey, surveysAt, surveysForRockyweb } from "../world-prototype/sources.js";
import { cellsOf } from "../world-prototype/work.js";

const LPC = "https://rockyweb.usgs.gov/vdelivery/Datasets/Staged/Elevation/LPC/";
const surveys = JSON.parse(readFileSync(new URL("../world-prototype/surveys.json", import.meta.url), "utf8")).surveys.map(readSurvey);

test("the list of surveys has usable outlines and addresses", () => {
  assert.ok(surveys.length > 3000);
  assert.equal(new Set(surveys.map(({ id, agency }) => agency + id)).size, surveys.length, "each survey once");
  for (const { id, box, url, folder, outline } of surveys) {
    assert.ok(box[0] >= -180.1 && box[2] <= 180.1 && box[1] >= -90 && box[3] <= 90 && box[0] < box[2] && box[1] < box[3], `${id} ${box}`);
    assert.match(url, /^https:\/\/(s3-us-west-2\.amazonaws\.com\/usgs-lidar-public|noaa-nos-coastal-lidar-pds\.s3\.amazonaws\.com\/entwine)\/.+\/ept\.json$/);
    assert.ok(folder === null || folder.startsWith(`${LPC}Projects/`)); assert.ok(outline.every((ring) => ring.length >= 3), id);
  }
});

test("a place gets its surveys, the best first", () => {
  assert.equal(surveysAt(surveys, [-122.4036, 37.7936])[0].id, "CA_SanFrancisco_1_B23");
  assert.deepEqual(surveysAt(surveys, [-40, 30]), [], "mid-Atlantic");
  const square = [[[0, 0, 2000, 0, 0, 2000, -2000, 0]]], make = (id, year, quality) => readSurvey(["u", id, null, year, quality, 1, null, square[0]]);
  const list = [make("old_good", 2019, 1), make("newest_untested", 2021, null), make("newer_good", 2020, 2)];
  assert.deepEqual(surveysAt(list, [1, 1]).map(({ id }) => id), ["newer_good", "old_good", "newest_untested"]);
  assert.ok(covers(list[0], [1.9, 0.1]) && !covers(list[0], [2.1, 0.1]));
});

test("rockyweb addresses lead to the streaming copy of the same survey", () => {
  const find = (path) => surveysForRockyweb(surveys, readRockyweb(LPC + path)).map(({ id }) => id);
  assert.ok(find("Projects/CA_SanFrancisco_B23/CA_SanFrancisco_1_B23/LAZ/USGS_LPC_CA_SanFrancisco_B23_04500310.laz").includes("CA_SanFrancisco_1_B23"));
  assert.ok(find("Projects/WI_Statewide_2021_B21/").length > 1, "a folder of several surveys");
  assert.deepEqual(find("Projects/No_Such_Project_2099/"), []);
  assert.equal(readRockyweb(`${LPC}Projects/A/B/LAZ/x_1.laz`).file, "x_1.laz");
  assert.deepEqual(readRockyweb(LPC).names, []);
  assert.equal(readRockyweb("https://example.com/vdelivery/Datasets/Staged/Elevation/LPC/Projects/A/"), null);
  assert.equal(readRockyweb("not an address"), null);
});

test("the National Map is asked again when it gives up on its own question", async () => {
  let asked = 0; const item = { title: "USGS Lidar Point Cloud CA_X 1", downloadLazURL: "https://rockyweb.usgs.gov/x.laz", sizeInBytes: 5, publicationDate: "2024-01-02" };
  const answers = [{ message: "Endpoint request timed out" }, { items: [item, { title: "no address" }] }];
  const files = await filesAt([-122, 37], { fetchImpl: async (url) => { assert.match(url, /^https:\/\/tnmaccess\.nationalmap\.gov\//); return { ok: true, json: async () => answers[asked++] }; } });
  assert.equal(asked, 2); assert.deepEqual(files, [{ title: "CA_X 1", url: item.downloadLazURL, bytes: 5, box: undefined, year: 2024 }]);
  await assert.rejects(filesAt([-122, 37], { fetchImpl: async () => { throw new TypeError("Failed to fetch"); } }), /National Map did not answer/);
});

test("a rockyweb file is placed by its tile number, and only by its own record", async () => {
  const file = "USGS_LPC_CA_X_B23_05150280.laz", item = (name, minX) => ({ downloadLazURL: `https://rockyweb.usgs.gov/a/${name}`, boundingBox: { minX, maxX: minX + 2, minY: 10, maxY: 12 } }), asked = [];
  const answer = (items) => async (url) => { asked.push(new URL(url).searchParams.get("q")); return { ok: true, json: async () => ({ items }) }; };
  assert.deepEqual(await placeOfFile(file, { fetchImpl: answer([item("USGS_LPC_WI_Y_05150280.laz", 50), item(file, 20)]) }), [21, 11]);
  assert.deepEqual(asked, ["05150280", "CA_X_B23 05150280"]);
  assert.equal(await placeOfFile(file, { fetchImpl: answer([item("USGS_LPC_WI_Y_05150280.laz", 50)]) }), null);
  assert.equal(await placeOfFile(file, { fetchImpl: async () => { throw new TypeError("Failed to fetch"); } }), null);
});

test("World's own link brings back the view, the choices and the surveys", () => {
  const usual = { base: "satellite", labels: true, detail: 3 }, view = { lon: -122.403612, lat: 37.793641, distance: 1500, heading: 330, tilt: 64 };
  const hash = writeWorldLink({ view, ground: 8.4, settings: { base: "topo", labels: false, detail: 3 }, usual, walking: true, clouds: [{ id: "CA_1", url: "https://x/ept.json" }, { url: "https://example.com/a.copc.laz", crs: "EPSG:2992" }] });
  assert.ok(!hash.includes("detail"), "only what differs");
  assert.deepEqual(readWorldLink(hash, usual), { view: { ...view, height: 8 }, walking: true, settings: { base: "topo", labels: false }, surveys: ["CA_1"], clouds: [{ url: "https://example.com/a.copc.laz", crs: "EPSG:2992" }] });
  assert.equal(readWorldLink("#map=zabc"), null); assert.equal(readWorldLink("#at=95,10"), null); assert.equal(readWorldLink("#at="), null);
  assert.deepEqual(readWorldLink("#at=1,2&cloud=javascript:alert(1)").clouds, []);
});

test("an address with a password, token or signature stays out of links", () => {
  const view = { lon: 1, lat: 2, distance: 3, heading: 0, tilt: 0 };
  for (const url of ["https://me:pw@example.com/a.copc.laz", "https://example.com/a.copc.laz?token=SECRET", "https://example.com/a.copc.laz?X-Amz-Credential=A&X-Amz-Signature=SECRET", "https://example.com/a.copc.laz?sv=1&sig=SECRET", "https://example.com/a.copc.laz?AWSAccessKeyId=SECRET"]) { assert.ok(isPrivate(url), url); assert.deepEqual(readWorldLink(writeWorldLink({ view, clouds: [{ url }] })).clouds, []); }
  assert.ok(!isPrivate("https://example.com/a.copc.laz?version=2"));
});

test("a map link gives its place, its point clouds and the layers World can draw", async () => {
  const layers = [{ url: "https://example.com/a.geojson", type: "geojson", title: "Shapes" }, { url: "https://example.com/a.copc.laz", type: "pointcloud", title: "Cloud", scene3d: { crs: "EPSG:2992" } }, { url: "https://example.com/arcgis/rest/services/A/FeatureServer/0", type: "feature", title: "Features", where: "A = 1" }, { url: "https://example.com/arcgis/rest/services/B/ImageServer", type: "imagery", title: "Picture" }];
  const spec = { version: 1, title: "Site", camera: { center: [-123.07, 44.05], zoom: 17, heading: 30, tilt: 60 }, layers };
  for (const compress of [false, true]) {
    const link = new URL((await createMapSpecLink(spec, { baseUrl: "https://example.com/", compress })).url), scene = sceneFromLink(await readShareLocation(link));
    assert.deepEqual(scene.camera, { lon: -123.07, lat: 44.05, zoom: 17, heading: 30, tilt: 60 });
    assert.deepEqual(scene.clouds, [{ url: layers[1].url, crs: "EPSG:2992", title: "Cloud" }]);
    assert.deepEqual(scene.data.map(({ title, where }) => [title, where]), [["Shapes", undefined], ["Features", "A = 1"]]); assert.equal(scene.skipped, 1);
  }
  assert.equal(sceneFromLink({ kind: "map-spec", spec: { ...spec, camera: { fit: "layers" } } }).camera, null);
  assert.deepEqual(mapCamera({ lon: 1, lat: 2, heading: 20.4, tilt: 88 }, 15.123), { center: [1, 2], zoom: 15.12, heading: 20, tilt: 80 }, "the map tilts to 80 at most");
});

const square = (x, y, size) => [[x, y], [x + size, y], [x + size, y + size], [x, y + size], [x, y]];
test("GeoJSON is read whatever its shape, with the numbers that can raise it", () => {
  const data = readData({ type: "FeatureCollection", features: [
    { type: "Feature", properties: { people: 10, name: "a", same: 1 }, geometry: { type: "Polygon", coordinates: [square(10, 50, 0.01)] } },
    { type: "Feature", properties: { people: 40, same: 1 }, geometry: { type: "MultiPoint", coordinates: [[10, 50], [10.02, 50.02]] } },
    { type: "Feature", properties: null, geometry: { type: "LineString", coordinates: [[10, 50], [10.01, 50.03]] } }, { type: "Feature", properties: {}, geometry: null }] });
  assert.deepEqual(data.features.map(({ kind }) => kind), ["area", "point", "point", "line"]);
  assert.deepEqual(data.fields.map(({ name, low, high }) => [name, low, high]), [["people", 10, 40]]);
  assert.deepEqual(data.box, [10, 50, 10.02, 50.03]);
  assert.throws(() => readData({ type: "FeatureCollection", features: [{ type: "Feature", geometry: { type: "Point", coordinates: [500000, 4100000] } }] }), /longitude and latitude/);
  assert.throws(() => readData({ a: 1 }), /not GeoJSON/); assert.throws(() => readData({ type: "FeatureCollection", features: [] }), /no shapes/);
});

test("areas lie flat until a number raises them, and points stand either way", () => {
  const data = readData({ type: "FeatureCollection", features: [{ type: "Feature", properties: { people: 10 }, geometry: { type: "Polygon", coordinates: [square(10, 50, 0.01)] } }, { type: "Feature", properties: { people: 40 }, geometry: { type: "Point", coordinates: [10.02, 50.02] } }] });
  assert.equal(drapeOf(data, { color: "#ff0000", field: "" }).length, 1); assert.equal(footingsOf(data, { field: "" }).length, 1);
  const flat = standing(data, { color: "#ff0000", field: "" }, [100]); assert.equal(flat.solid, null); assert.equal(flat.pins.length, 3);
  assert.equal(drapeOf(data, { color: "#ff0000", field: "people" }).length, 0); assert.equal(footingsOf(data, { field: "people" }).length, 2);
  const { solid } = standing(data, { color: "#ff0000", field: "people", scale: 2 }, [100, 200]), view = new DataView(solid.corners), tops = new Set();
  for (let at = 0; at < solid.corners.byteLength; at += CORNER) tops.add(view.getFloat32(at + 12, true));
  assert.ok(tops.has(120) && tops.has(280), [...tops].join());
  assert.equal(fittingScale({ name: "height_m", high: 80 }, [0, 0, 1, 1]), 1); assert.equal(fittingScale({ name: "people", high: 340 }, [-122.4215, 37.7775, -122.414, 37.781]), 0.2);
});

test("a feature layer is asked for GeoJSON with its filter", () => {
  const url = new URL(geoJsonAddress("https://example.com/arcgis/rest/services/A/FeatureServer/0", "STATE = 'CO'"));
  assert.ok(url.pathname.endsWith("/FeatureServer/0/query")); assert.equal(url.searchParams.get("where"), "STATE = 'CO'"); assert.equal(url.searchParams.get("f"), "geojson");
  assert.equal(geoJsonAddress("https://example.com/a.geojson"), "https://example.com/a.geojson");
});

test("a building's walls look outward, its roof upward, and its courtyard inward", () => {
  const solid = new Solid([0, 0, 0]); solid.center = [...solidCenter];
  solid.block([square(10, 50, 0.001), square(10.0003, 50.0003, 0.0003)], 100, 112, { wall: [1, 2, 3], roof: [4, 5, 6], flag: FLAG.assumed });
  const { corners, faces } = solid.done(), view = new DataView(corners);
  const place = (i) => fromEcef([0, 4, 8].map((at, a) => view.getFloat32(i * CORNER + at, true) + solidCenter[a])), normal = (i) => [0, 1, 2].map((a) => view.getInt8(i * CORNER + 16 + a) / 127);
  assert.equal(view.getInt8(19), FLAG.assumed); assert.equal(faces.length % 3, 0);
  // 8 roof corners, then four for each of 8 walls; the roof with a hole takes 8 triangles.
  assert.equal(corners.byteLength / CORNER, 8 + 32); assert.equal(faces.length / 3, 8 + 16);
  const middle = [10.0005, 50.0005];
  for (let wall = 0; wall < 8; wall++) {
    const at = 8 + wall * 4, [ax, ay] = place(at), [bx, by] = place(at + 1), n = normal(at), east = [-Math.sin(ax * Math.PI / 180), Math.cos(ax * Math.PI / 180), 0], up = Math.sin(50 * Math.PI / 180);
    const e = n[0] * east[0] + n[1] * east[1], north = n[2] / Math.cos(50 * Math.PI / 180), outward = e * ((ax + bx) / 2 - middle[0]) * 0.64 + north * ((ay + by) / 2 - middle[1]);
    assert.ok(up > 0 && (wall < 4 ? outward > 0 : outward < 0), `wall ${wall}`);
  }
});
const solidCenter = [3984000, 702000, 4917000];

test("a tile's rings become shapes with their holes", () => {
  const outer = [[0, 0], [10, 0], [10, 10], [0, 10]], hole = [[2, 2], [2, 4], [4, 4], [4, 2]], other = [[20, 0], [30, 0], [30, 10], [20, 10]];
  assert.deepEqual(shapesOf([outer, hole, other]).map((shape) => shape.length), [2, 1]);
});

test("a file's points are put in cells without losing any, and each cell is well mixed", () => {
  const count = 200000, positions = new Float64Array(count * 3); for (let i = 0; i < count; i++) { positions[i * 3] = i % 500; positions[i * 3 + 1] = Math.floor(i / 500); }
  const cells = cellsOf(positions, count, { min: [0, 0], max: [499, 399] }, 50000), all = cells.flatMap((cell) => [...cell]);
  assert.ok(cells.length >= 4); assert.equal(new Set(all).size, count); assert.equal(all.length, count);
  // The first tenth of a cell covers its width.
  const [cell] = cells, xs = [...cell.slice(0, cell.length / 10)].map((i) => positions[i * 3]), full = [...cell].map((i) => positions[i * 3]);
  assert.ok(Math.max(...xs) - Math.min(...xs) > (full.reduce((a, b) => Math.max(a, b)) - full.reduce((a, b) => Math.min(a, b))) * 0.95);
});

test("feet passed off as metres are noticed, and an ordinary offset is not", () => {
  assert.ok(looksLikeFeet(500 / 0.3048 - 500, 500)); assert.ok(!looksLikeFeet(0.5, 500)); assert.ok(!looksLikeFeet(-32, 60), "geoid heights");
  assert.equal(shareToDraw(5), 1); assert.ok(shareToDraw(0.3) < 0.1); assert.ok(shareToDraw(1e-9) >= 0.01);
});

test("colors by height span what nearly all points span", () => {
  assert.equal(reachOf([]), null);
  const pieces = Array.from({ length: 50 }, (_, i) => ({ low: 180, high: 200 + i, over: 20 + i, count: 1000 }));
  const { low, high, over } = reachOf([...pieces, { low: -900, high: 9000, over: 1600, count: 5 }]); assert.equal(low, 180); assert.ok(high >= 245 && high < 250); assert.ok(over < 70);
});

test("a survey is named after its file or folder", async () => {
  assert.equal(titleOf("https://a.com/b/autzen-classified.copc.laz"), "autzen-classified"); assert.equal(titleOf("https://a.com/CA_SanFrancisco_1_B23/ept.json"), "CA SanFrancisco 1 B23"); assert.equal(titleOf("https://a.com/x%20y.laz?sig=1"), "x y");
});
