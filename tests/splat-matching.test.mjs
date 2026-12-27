import assert from "node:assert/strict";
import test from "node:test";
import { mapSpec } from "../js/gismap-core.js";
import { alignCapture, describePlacement, meters, missOf, placePoint, placementQuality } from "../js/capture-align.js";
import { PointCloudView } from "../js/engines/three/point-cloud.js";
import { pickSplat } from "../js/engines/three/splat-pick.js";
import { groundPoint } from "../js/engines/maplibre/point-marks.js";
import { HEIGHT_RATIO, ThreeHost } from "../js/engines/three/three-host.js";
import { localFrame, mercator, mercatorScale } from "../js/geo-frame.js";
import { readShare, serializeShare } from "../js/map-share.js";
import { normalizeScene3d } from "../js/scene3d.js";
import { bindMatching, matchReport } from "../js/splat-matching.js";

const OPTIONS = { heightReference: "ground", zOffset: 0, anchor: [-123, 44, 0], heading: 0, pitch: 0, roll: 0, scale: 1, upAxis: "-y" };
const TRUTH = { ...OPTIONS, heightReference: "absolute", anchor: [-123.0002, 44.0001, 120], heading: 70, scale: 1.8 };
const SPOTS = [[-30, -2, -10], [28, 1, -14], [22, -9, 25], [-18, -20, 18], [4, -5, 2]];
const pairs = (count, truth = TRUTH, on = "cloud") => SPOTS.slice(0, count).map((capture) => ({ capture, map: placePoint(truth, capture), terrain: true, on }));

test("a click on a capture finds the surface behind the haze, not the first splat it meets", () => {
  const flat = Math.SQRT1_2, splats = [
    // A wall facing the viewer at z = 10, a faint floater at z = 2, and a second wall behind.
    [{ x: 0, y: 0, z: 10 }, { x: 1, y: 1, z: 0.001 }, { x: 0, y: 0, z: 0, w: 1 }, 0.95],
    [{ x: 0, y: 0, z: 2 }, { x: 1, y: 1, z: 1 }, { x: 0, y: 0, z: 0, w: 1 }, 0.1],
    [{ x: 0, y: 0, z: 30 }, { x: 5, y: 5, z: 0 }, { x: 0, y: 0, z: 0, w: 1 }, 1],
    // Behind the viewer.
    [{ x: 0, y: 0, z: -5 }, { x: 1, y: 1, z: 1 }, { x: 0, y: 0, z: 0, w: 1 }, 1],
    // A long thin pole along its own x, turned to stand along y at x = 20.
    [{ x: 20, y: 0, z: 10 }, { x: 4, y: 0.05, z: 0.05 }, { x: 0, y: 0, z: flat, w: flat }, 1],
  ];
  const each = (visit) => splats.forEach((splat) => visit(...splat)), hit = (origin, direction) => pickSplat(each, { origin, direction });
  const near = (point, wanted) => wanted.forEach((value, i) => assert.ok(Math.abs(point[i] - value) < 0.01, `${point} against ${wanted}`));
  near(hit([0.2, 0.1, 0], [0, 0, 3]), [0.2, 0.1, 10]);
  near(hit([20, 3, 0], [0, 0, 1]), [20, 3, 10]);
  assert.equal(hit([21, 3, 0], [0, 0, 1]), null, "beside the pole");
  assert.equal(hit([0, 0, 40], [0, 0, 1]), null, "past everything");
  // A thin sheet leaning 30° about x: its top (y = 1) is tan 30° nearer or farther depending on which way it is turned. By hand,
  // turning (0, 1, 0) by +30° about x gives (0, cos 30°, sin 30°), so at y = 1 the sheet is at z = 10 + tan 30°.
  const lean = [{ x: 0, y: 0, z: 10 }, { x: 2, y: 2, z: 0.001 }, { x: Math.sin(Math.PI / 12), y: 0, z: 0, w: Math.cos(Math.PI / 12) }, 1];
  near(pickSplat((visit) => visit(...lean), { origin: [0, 1, 0], direction: [0, 0, 1] }), [0, 1, 10 + Math.tan(Math.PI / 6)]);
});

/** Straight down over a place, `across` metres wide on an 800 by 400 page, from `up` metres. */
function lookingDown([lon, lat], across, up) {
  const s = mercatorScale(lat), [x, y] = mercator(lon, lat), f = (2 * up) / (across * s);
  return [f, 0, 0, 0, 0, -f * 2, 0, 0, 0, 0, -1 / s / HEIGHT_RATIO, -1 / s / HEIGHT_RATIO, -f * x, f * 2 * y, up - 1, up];
}

test("places go to the page and rays come back through them", () => {
  const matrix = lookingDown([-123, 44], 100, 200);
  const fake = { frame: { matrix, rise: HEIGHT_RATIO, width: 800, height: 400 } };
  const project = (point) => ThreeHost.prototype.project.call(fake, point), ray = (...args) => ThreeHost.prototype.ray.call(fake, ...args);
  const place = placePoint({ ...OPTIONS, upAxis: "z" }, [12, -7, 30]), at = project(place);
  assert.ok(Math.abs(at.x - (400 + 12 * 8 * 200 / 170)) < 1e-3 && Math.abs(at.y - (200 + 7 * 8 * 200 / 170)) < 1e-3, `${at.x} ${at.y}`);
  assert.equal(project([-123, 44, 250]), null, "above the viewer is behind it");
  const { origin, direction } = ray(at.x, at.y, mercator(-123, 44), mercatorScale(44)), reach = (30 - origin[2]) / direction[2];
  [12, -7, 30].forEach((value, i) => assert.ok(Math.abs(origin[i] + direction[i] * reach - value) < 1e-3, "through the same place"));
});

test("a ground pick follows the ray to the hillside, however rough the map's own answer", () => {
  const frame = { matrix: lookingDown([-123, 44], 100, 200), rise: HEIGHT_RATIO, width: 800, height: 400 };
  const host = { frame, project: (point) => ThreeHost.prototype.project.call({ frame }, point), ray: (...args) => ThreeHost.prototype.ray.call({ frame }, ...args) };
  // A slope of one in two up to the east.
  const height = ([lon]) => 20 + (mercator(lon, 44)[0] - mercator(-123, 44)[0]) / mercatorScale(44) / 2;
  const there = placePoint({ ...OPTIONS, upAxis: "z" }, [18, 6, 0]), wanted = [there[0], there[1], height(there)], { x, y } = host.project(wanted);
  const found = groundPoint(host, x, y, placePoint({ ...OPTIONS, upAxis: "z" }, [16.5, 7, 0]).slice(0, 2), height);
  assert.ok(Math.hypot(...localFrame(wanted).toLocal(...found).map((value, axis) => value - (axis === 2 ? wanted[2] : 0))) < 1e-3, `${found}`);
  assert.equal(groundPoint(host, x, y, [-123, 44], () => null), null, "not loaded yet");
});

test("a click takes the nearest drawn point of a cloud", () => {
  const unit = mercatorScale(44), points = [[0, 0, 0, 2], [0.5, 0, 0, 5], [0.45, 0, 20, 6], [10, 5, 3, 2], [10, 5, 40, 18]];
  const chunk = {
    count: points.length, origin: mercator(-123, 44), scale: unit, positions: Float32Array.from(points.flatMap(([x, y, z]) => [x, y, z])),
    colors: Uint8Array.from(points.flatMap(([, , , code]) => [0, 0, 0, code])), object: { visible: true },
  };
  const options = { pointSize: 2, verticalExaggeration: 1, zOffset: 0, heightReference: "absolute" };
  // A small three.js stands in: only the numbers matter here.
  class Part { constructor() { this.uniforms = {}; this.scale = {}; this.position = {}; this.image = { data: new Uint8Array(1024) }; } add() {} set() {} dispose() {} }
  const cloud = new PointCloudView({ Group: Part, Scene: Part, DataTexture: Part, Vector2: Part, Vector3: Part, ShaderMaterial: class { constructor(given) { Object.assign(this, given); } } }, { map: {}, options, info: {} });
  cloud.item.scale = unit;
  cloud.chunks.set("a", chunk);
  const frame = { matrix: lookingDown([-123, 44], 100, 200), rise: HEIGHT_RATIO, width: 800, height: 400 };
  const height = (x, y, more) => cloud.pick(x, y, frame, more)?.[2];
  assert.equal(height(404, 200), 20, "the roof hides the floor under it");
  assert.equal(height(400, 200, { reach: 3 }), 0);
  assert.equal(height(300, 200), undefined);
  assert.equal(height(400 + 80 * 200 / 197, 200 - 40 * 200 / 197, { reach: 3 }), 3);
  assert.equal(height(404, 200, { behind: 100 }), undefined, "nothing is found behind the ground");
  cloud.options = { ...options, classes: [2, 5], elevationRange: [-1, 10] };
  assert.equal(height(404, 200), 0, "points cut away cannot be picked");
});

test("the report gives the error in meters and says how far to trust it", () => {
  assert.deepEqual([0.004, 0.236, 12.34, 1234.5].map((value) => meters(value).replace(",", "")), ["0.00 m", "0.24 m", "12.3 m", "1235 m"]);
  assert.equal(matchReport([], OPTIONS, true).summary, "");
  assert.match(matchReport(pairs(1), OPTIONS, true).summary, /2 more pairs/);
  assert.match(matchReport(pairs(2), OPTIONS, true).summary, /1 more pair /);
  const three = matchReport(pairs(3), OPTIONS, true);
  assert.match(three.summary, /^Error after lining up: 0\.00 m/);
  assert.match(three.advice, /Add a fourth/);
  const lined = matchReport(pairs(4, TRUTH, "ground"), { ...three.fit.options, matching: { spots: pairs(4) } }, true);
  assert.equal(lined.lined, true);
  assert.match(lined.summary, /^Lined up\. Error: 0\.00 m/);
  assert.match(lined.advice, /leaving each pair out[\s\S]*terrain/);
  const moved = matchReport(pairs(4), { ...three.fit.options, heading: 71, matching: { spots: pairs(4) } }, true);
  assert.equal(moved.lined, false, "moved by hand since");
  assert.match(moved.summary, /Where it stands now, it is 0\.\d\d m/);
  assert.match(matchReport(pairs(5, { ...TRUTH, pitch: 20 }), OPTIONS, true).advice, /Correcting the tilt too would bring that to 0\.00 m/);
});

function panel(uid, answers, controller = {}) {
  const parts = {}, calls = [], said = [];
  let layer = controller.layer || { scene3d: structuredClone(OPTIONS) };
  const part = () => ({ heard: {}, addEventListener(type, run) { this.heard[type] = run; } });
  const root = { ...part(), offsetWidth: 300, querySelector: (selector) => parts[selector.slice(12, -1)] ??= part() };
  const mapController = Object.assign(controller, {
    heard: controller.heard || {}, events: { subscribe: (name, run) => { controller.heard[name] = run; } },
    getLayer: () => layer, setPointMarks: (_, list) => calls.push(["marks", list.length]), cancelPointPick: () => calls.push(["cancel"]),
    pickPoint: async ({ from }) => { calls.push([from]); return answers.length ? answers.shift() : null; },
    setScene3d: async (_, next) => { calls.push(["place"]); layer = controller.layer = { scene3d: normalizeScene3d({ ...layer.scene3d, ...next }, "splat") }; },
  });
  const bar = () => ({ say: (text) => said.push(text), remove: () => said.push("closed") });
  bindMatching(root, { uid, mapController, bar });
  return { parts, calls, said, root, layer: () => layer, click: async (name) => { parts[name].heard.click(); await new Promise((done) => setTimeout(done)); } };
}

test("picking goes capture, map, capture, map, and lining up can be put back", async () => {
  const answers = pairs(4).flatMap(({ capture, map }) => [{ point: capture }, { point: map, on: "cloud", terrain: true }]);
  answers.splice(1, 0, { miss: "There is no ground there." });
  const controller = {}, at = panel("flow", answers, controller);
  assert.equal(at.parts.apply.disabled, true);
  await at.click("pick");
  assert.deepEqual(at.calls.filter(([name]) => ["capture", "map"].includes(name)).map(([name]) => name), ["capture", "map", "map", "capture", "map", "capture", "map", "capture", "map", "capture"]);
  assert.match(at.said[2], /There is no ground there\. Pair 1: now click the same spot on the map/);
  assert.equal(at.said.at(-1), "closed");
  assert.equal((at.parts.list.innerHTML.match(/<li>/g) || []).length, 4);
  assert.match(at.parts.list.innerHTML, /<strong>0\.00 m<\/strong>/);
  await at.click("apply");
  assert.ok(Math.abs(at.layer().scene3d.heading - TRUTH.heading) < 1e-3);
  assert.equal(at.parts.apply.disabled, true, "already lined up");
  await at.click("back");
  const { matching, ...placed } = at.layer().scene3d;
  assert.deepEqual(placed, OPTIONS);
  assert.equal(matching.spots.length, 4, "putting it back keeps the spots");
  assert.equal(at.parts.back.hidden, true);
  // Opening the panel again shows the same pairs, and one can be taken out.
  const again = panel("flow", [], controller);
  assert.equal((again.parts.list.innerHTML.match(/<li>/g) || []).length, 4);
  again.root.heard.click({ target: { dataset: { matchDrop: "0" } } });
  await new Promise((done) => setTimeout(done));
  assert.match(again.parts.advice.textContent, /Add a fourth/);
  await new Promise((done) => setTimeout(done));
  assert.equal(controller.layer.scene3d.matching.spots.length, 3);
  // Another layer that later gets the same number has its own spots.
  controller.heard["layer:removed"]({ uid: "flow" });
  controller.layer = null;
  assert.equal(panel("flow", [], controller).parts.list.innerHTML, "");
});

test("a solved placement comes back from a link, map JSON and a saved project without moving", () => {
  const list = pairs(4, { ...TRUTH, anchor: [-123.27912345, 44.56498765, 79.26], heading: -170.3 }), { options } = alignCapture(list, OPTIONS);
  const url = "https://example.org/a.spz", sent = { url, sourceType: "splat", scene3d: options };
  const back = [readShare(serializeShare({ layers: [sent] })).layers[0].scene3d, mapSpec.validate({ version: 1, layers: [{ url, scene3d: options }] }).spec.layers[0].scene3d, JSON.parse(JSON.stringify(normalizeScene3d(options, "splat")))];
  for (const saved of back) list.forEach((pair) => assert.ok(Math.abs(missOf(saved, pair).total - missOf(options, pair).total) < 1e-6, JSON.stringify(saved)));
});

test("a map says how well a capture is placed, from where it stands now", () => {
  const spots = pairs(5), { options } = alignCapture(spots, OPTIONS), saved = normalizeScene3d({ ...options, matching: { spots } }, "splat");
  const say = (more = {}, ground = null) => describePlacement(placementQuality({ ...saved, ...more }, ground));
  assert.equal(say(), "Lined up on 5 matching spots: typical error 0.00 m, 0.00 m when tested");
  assert.match(say({ zOffset: 0.01 }), /^Lined up on 5 .* 0\.01 m/, "a nudge of a centimeter");
  assert.equal(say({ zOffset: 3 }), "Not lined up on its 5 matching spots: typically 3.00 m off");
  assert.equal(say({ matching: { spots: spots.slice(0, 3) } }), "Lined up on 3 matching spots: typical error 0.00 m, with too few to test it");
  assert.equal(say({ matching: { spots: spots.slice(0, 1) } }), "Placement not checked: only 1 matching spot");
  assert.equal(say({ matching: undefined }), "Placement not checked against the map");
  // Counted from the ground, it stands where the ground is: unknown until terrain has loaded.
  const grounded = { heightReference: "ground", anchor: [saved.anchor[0], saved.anchor[1], saved.anchor[2] - 100] };
  assert.match(say(grounded), /can only be measured with terrain on and the map zoomed in/);
  assert.match(say(grounded, 100), /^Lined up on 5 .* 0\.00 m/);
  assert.match(say(grounded, 98), /typically 2\.00 m off/);
  // Spots from a flat map keep their meaning when terrain comes on.
  const flat = spots.map((spot) => ({ ...spot, map: [spot.map[0], spot.map[1], spot.map[2] - 120], terrain: false })), onFlat = alignCapture(flat, OPTIONS).options;
  assert.match(describePlacement(placementQuality({ ...onFlat, matching: { spots: flat } }, 500)), /^Lined up on 5 .* 0\.00 m/);
  const flatQuality = (on, terrainOn) => describePlacement(placementQuality({ ...onFlat, matching: { spots: flat.map((spot) => ({ ...spot, on })) } }, 500, terrainOn));
  assert.match(flatQuality("ground", true), /^Lined up/, "both ends rise with the ground");
  assert.match(flatQuality("cloud", false), /^Lined up/);
  assert.match(flatQuality("cloud", true), /picked without terrain, so the error can only be measured with terrain off/);
  // A nudge the legend lets pass can still be put right in the panel.
  const nudged = { ...saved, zOffset: 0.015 };
  assert.match(say({ zOffset: 0.015 }), /^Lined up on 5/);
  assert.equal(matchReport(spots, nudged, true).lined, false);
  // A tilt that was solved is tested as such.
  const tipped = pairs(5, { ...TRUTH, pitch: 20 }), solved = alignCapture(tipped, OPTIONS, { keepTilt: false }).options;
  assert.match(describePlacement(placementQuality({ ...solved, matching: { spots: tipped, tilt: true } })), /0\.00 m when tested/);
});

test("spots travel in links, map JSON and projects, and unusable ones are dropped", async () => {
  const spots = pairs(5), { options } = alignCapture(spots, OPTIONS), scene3d = normalizeScene3d({ ...options, matching: { spots, tilt: true } }, "splat"), url = "https://example.org/a.spz";
  assert.equal(scene3d.matching.spots.length, 5);
  assert.deepEqual(normalizeScene3d(scene3d, "splat"), scene3d, "saving twice changes nothing");
  const { valid, issues, spec } = mapSpec.validate({ version: 1, layers: [{ url, scene3d }] });
  assert.ok(valid && !issues.length, JSON.stringify(issues));
  assert.deepEqual(spec.layers[0].scene3d, scene3d);
  const share = (list) => readShare(serializeShare({ layers: [{ url, sourceType: "splat", scene3d: normalizeScene3d({ ...options, matching: { spots: list } }, "splat") }] })).layers[0].scene3d;
  assert.deepEqual(share(spots).matching.spots, scene3d.matching.spots);
  const many = Array.from({ length: 60 }, (_, i) => ({ capture: [-1234.5678 - i, 0.123456789, -98765.4321], map: [-123.123456789, 44.123456789, 1234.56789], on: "ground", terrain: true }));
  assert.equal(share(many)?.matching.spots.length, 40, "the most a capture keeps still fits in a link, placement and all");
  const bad = [null, {}, { capture: [1, 2], map: [1, 2, 3] }, { capture: [1, 2, null], map: [1, 2, 3] }, { capture: [1, 2, 3], map: [400, 2, 3] }, { capture: [1, 2, 3], map: ["1", 2, 3] }];
  assert.equal(normalizeScene3d({ ...options, matching: { spots: bad } }, "splat").matching, undefined);
  assert.equal(normalizeScene3d({ ...options, matching: "x" }, "splat").matching, undefined);
  assert.equal(normalizeScene3d({ matching: { spots } }, "pointcloud").matching, undefined);
});
