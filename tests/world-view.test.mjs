import assert from "node:assert/strict";
import test from "node:test";
import { createMapSpecLink, decodeMapSpec } from "../js/map-spec.js?v=0.104.0-pointstream";
import { View, axes, distanceForZoom, groundUnder, nearestGround, readGrid, siteFromLink, zoomForDistance } from "../world-prototype/view.js";

/** A slope rising 1 m in 10 to the east, with no ground in its north-east quarter. */
function slope() {
  const half = 20, step = 1, wide = 41, heights = new Float32Array(wide * wide), sources = new Uint8Array(wide * wide);
  for (let row = 0; row < wide; row++) for (let column = 0; column < wide; column++) { heights[row * wide + column] = row > 25 && column > 25 ? NaN : 100 + (column - 20) * 0.1; sources[row * wide + column] = column < 5 ? 1 : 0; }
  return { half, step, wide, heights, sources };
}
const project = (m, [x, y, z]) => { const at = (r) => m[r] * x + m[4 + r] * y + m[8 + r] * z + m[12 + r]; return [at(0) / at(3), at(1) / at(3), at(2) / at(3)]; };

test("heading and tilt mean what they mean on the map", () => {
  assert.deepEqual(axes(0, 0).forward.map((value) => Math.round(value) + 0), [0, 0, -1]);
  assert.deepEqual(axes(0, 90).forward.map((value) => Math.round(value) + 0), [0, 1, 0]);
  assert.deepEqual(axes(90, 90).forward.map((value) => Math.round(value) + 0), [1, 0, 0]);
});

test("the target is in the middle, and a ray through a pixel meets what is drawn there", () => {
  const view = Object.assign(new View(), { target: [3, -4, 100], distance: 80, heading: 35, tilt: 50 }), matrix = view.matrix(1.5);
  const middle = project(matrix, view.target);
  assert.ok(Math.hypot(middle[0], middle[1]) < 1e-5 && middle[2] > 0 && middle[2] < 1);
  const ray = view.ray(0.4, -0.3, 1.5), seen = project(matrix, view.eye.map((value, i) => value + ray[i] * 60));
  assert.ok(Math.abs(seen[0] - 0.4) < 1e-4 && Math.abs(seen[1] + 0.3) < 1e-4);
});

test("zoom and distance undo each other", () => {
  const unit = 1 / 40075016.7 / Math.cos(44 * Math.PI / 180);
  assert.ok(Math.abs(zoomForDistance(distanceForZoom(17.4, 900, unit), 900, unit) - 17.4) < 1e-9);
});

test("reading the ground gives its height and whether it was measured", () => {
  const grid = slope(), found = groundUnder(grid, [0, 0, 130], [0, 0, -1]);
  assert.ok(Math.abs(found.z - 100) < 0.01 && found.source === 0);
  assert.equal(groundUnder(grid, [-18, 0, 130], [0, 0, -1]).source, 1);
  assert.equal(readGrid(grid, 15, 15), null);
  assert.equal(groundUnder(grid, [0, 0, 130], [0, 0, 1]), null);
});

test("walking stops where no ground is known", () => {
  const grid = slope(), view = new View();
  view.walker = [15, 0, 101.7]; view.heading = 0;
  for (let i = 0; i < 40; i++) view.slide(0, 0.5, 20, grid);
  assert.ok(view.walker[1] < 6 && readGrid(grid, view.walker[0], view.walker[1]));
  const [x, y] = nearestGround(grid, 15, 15);
  assert.ok(readGrid(grid, x, y) && Math.hypot(x - 15, y - 15) < 14);
});

test("a map link gives its first point cloud, coordinate system and camera", async () => {
  const spec = { version: 1, title: "Site", camera: { center: [-123.07, 44.05], zoom: 17, heading: 30, tilt: 60 }, layers: [{ url: "https://example.com/a.geojson", type: "geojson" }, { url: "https://example.com/a.copc.laz", type: "pointcloud", scene3d: { crs: "EPSG:2992" } }] };
  for (const compress of [false, true]) {
    const link = await createMapSpecLink(spec, { baseUrl: "https://example.com/", compress });
    const site = siteFromLink(await decodeMapSpec(new URL(link.url).hash.slice(1).replace(/^map=/, "")));
    assert.deepEqual({ ...site, title: "" }, { url: "https://example.com/a.copc.laz", crs: "EPSG:2992", title: "", center: [-123.07, 44.05], zoom: 17, heading: 30, tilt: 60 });
  }
  assert.equal(siteFromLink({ ...spec, camera: { fit: "layers" } }).center, null);
  assert.throws(() => siteFromLink({ layers: [spec.layers[0]] }), /no point cloud layer/);
  assert.equal(siteFromLink({ layers: [{ url: "https://example.com/plain.laz", type: "pointcloud" }, spec.layers[1]] }).url, "https://example.com/a.copc.laz", "one that streams comes first");
});
