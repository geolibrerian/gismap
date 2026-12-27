import assert from "node:assert/strict";
import test from "node:test";
import { classifyLink, linkTypeOptions } from "../js/data-link-detect.js";
import { captureTurn } from "../js/capture-align.js";
import { captureSpan, guardRenderer } from "../js/engines/three/splats.js";
import { splitView } from "../js/engines/three/view-camera.js";
import { mapSpec } from "../js/gismap-core.js";
import { packLayer, readShare, serializeShare } from "../js/map-share.js";
import { ProjectManager } from "../js/project.js";
import { isSplatPly, normalizeScene3d, scene3dTypeFor } from "../js/scene3d.js";
import { bindSplatControls, groundOffset, splatControlsMarkup } from "../js/splat-controls.js";

const multiply = (a, b) => Array.from({ length: 16 }, (_, i) => [0, 1, 2, 3].reduce((sum, k) => sum + a[k * 4 + (i % 4)] * b[(i >> 2) * 4 + k], 0));
const apply = (m, [x, y, z]) => { const at = (r) => m[r] * x + m[4 + r] * y + m[8 + r] * z + m[12 + r]; return [at(0) / at(3), at(1) / at(3), at(2) / at(3)]; };
/** The inverse of a matrix that only turns and moves. */
const undo = (m) => { const r = (c, i) => m[c * 4 + i], t = [m[12], m[13], m[14]]; return [r(0, 0), r(1, 0), r(2, 0), 0, r(0, 1), r(1, 1), r(2, 1), 0, r(0, 2), r(1, 2), r(2, 2), 0, ...[0, 1, 2].map((c) => -(r(c, 0) * t[0] + r(c, 1) * t[1] + r(c, 2) * t[2])), 1]; };

/** A map-like view: heading and tilt in degrees, looking at [0, 0, 0] from `distance`, the centre pushed off by padding. */
function mapMatrix({ heading, tilt, distance, aspect = 1.6, pad = [0, 0], factor = 1 }) {
  const h = heading * Math.PI / 180, t = tilt * Math.PI / 180, k = 3;
  const ahead = [Math.sin(h) * Math.sin(t), Math.cos(h) * Math.sin(t), -Math.cos(t)], up = [Math.sin(h) * Math.cos(t), Math.cos(h) * Math.cos(t), Math.sin(t)], right = [Math.cos(h), -Math.sin(h), 0];
  const view = [right[0], up[0], -ahead[0], 0, right[1], up[1], -ahead[1], 0, right[2], up[2], -ahead[2], 0, 0, 0, -distance, 1];
  const near = distance / 50, far = distance * 20;
  const projection = [k / aspect, 0, 0, 0, 0, k, 0, 0, -pad[0], -pad[1], (far + near) / (near - far), -1, 0, 0, 2 * far * near / (near - far), 0];
  return { matrix: multiply(projection, view).map((value) => value * factor), near, far, eye: ahead.map((value) => -value * distance) };
}

test("the map's matrix splits into a true camera, and the halves give the matrix back", () => {
  for (const heading of [0, 37, 180, 300]) for (const tilt of [0, 45, 85]) for (const pad of [[0, 0], [0.3, -0.2]]) for (const factor of [1, 2.5e-8, 400]) {
    const made = mapMatrix({ heading, tilt, distance: 650, pad, factor }), split = splitView(made.matrix);
    const again = multiply(split.projection, undo(split.world));
    for (const point of [[0, 0, 0], [40, -25, 12], [-120, 80, 3]]) {
      const [a, b] = [apply(made.matrix, point), apply(again, point)];
      a.forEach((value, i) => assert.ok(Math.abs(value - b[i]) < 1e-9, `${heading}/${tilt}: ${a} against ${b}`));
    }
    split.eye.forEach((value, i) => assert.ok(Math.abs(value - made.eye[i]) < 1e-6));
    assert.equal(split.projection[11], -1);
    assert.ok(split.projection[0] > 0 && split.projection[5] > 0);
    assert.ok(Math.abs(split.near / made.near - 1) < 1e-6 && Math.abs(split.far / made.far - 1) < 1e-4);
    const [r, u, b] = [0, 4, 8].map((at) => split.world.slice(at, at + 3));
    const turn = r[0] * (u[1] * b[2] - u[2] * b[1]) - r[1] * (u[0] * b[2] - u[2] * b[0]) + r[2] * (u[0] * b[1] - u[1] * b[0]);
    assert.ok(Math.abs(turn - 1) < 1e-9, "it only turns");
  }
});

test("a view that is not a perspective one gives no camera", () => {
  assert.equal(splitView([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]), null);
});

const near = (actual, expected, message) => actual.forEach((value, i) => assert.ok(Math.abs(value - expected[i]) < 1e-9, `${message}: ${actual} against ${expected}`));
const turn = (options, [x, y, z]) => { const [a, b, c, w] = captureTurn(options), t = [2 * (b * z - c * y), 2 * (c * x - a * z), 2 * (a * y - b * x)]; return [x + w * t[0] + b * t[2] - c * t[1], y + w * t[1] + c * t[0] - a * t[2], z + w * t[2] + a * t[1] - b * t[0]]; };

test("a capture stands upright whichever way its file counts up, and turns clockwise from north", () => {
  near(turn({ upAxis: "-y" }, [0, -1, 0]), [0, 0, 1], "y down");
  near(turn({ upAxis: "y" }, [0, 1, 0]), [0, 0, 1], "y up");
  near(turn({ upAxis: "z" }, [0, 0, 1]), [0, 0, 1], "z up");
  near(turn({ upAxis: "z", heading: 90 }, [0, 1, 0]), [1, 0, 0], "north turns to east");
  for (const upAxis of ["-y", "y", "z"]) near(turn({ upAxis }, [1, 0, 0]), [1, 0, 0], "east stays east, so nothing is mirrored");
  near(turn({ upAxis: "z", pitch: 90 }, [0, 1, 0]), [0, 0, 1], "tilting back lifts the front");
});

test("a capture's size leaves out its few stray splats", () => {
  const sample = [];
  for (let i = 0; i <= 100; i++) sample.push(i / 10, -i / 100, 0);
  sample.push(9000, 9000, 9000);
  const { low, high } = captureSpan(sample, { upAxis: "-y", scale: 2 });
  assert.ok(high[0] > 19 && high[0] <= 20 && low[0] >= 0 && low[0] < 1, `${low} ${high}`);
  assert.ok(high[2] <= 2 && low[2] >= 0);
});

test("work between map frames starts and ends with a clean graphics state, once", async () => {
  const log = [];
  let drawing = false;
  const guarded = guardRenderer({ resetState: () => log.push("reset"), size: 3 }, { drawing: () => drawing, after: () => log.push("after") });
  assert.equal(guarded.size + guarded.size, 6);
  assert.deepEqual(log, ["reset"]);
  await null;
  assert.deepEqual(log, ["reset", "after"]);
  drawing = true;
  assert.equal(guarded.size, 3);
  await null;
  assert.deepEqual(log, ["reset", "after"], "during a map frame the host has already done it");
});

test("a .ply is a capture or a mesh by its header alone", () => {
  const ply = (...names) => new TextEncoder().encode(`ply\nformat binary_little_endian 1.0\nelement vertex 1\n${names.map((name) => `property float ${name}`).join("\n")}\nend_header\n\0f_dc_0 scale_0 rot_0`);
  assert.equal(isSplatPly(ply("x", "y", "z", "f_dc_0", "scale_0", "rot_0")), true);
  assert.equal(isSplatPly(ply("packed_position", "packed_scale")), true);
  assert.equal(isSplatPly(ply("x", "y", "z", "nx")), false);
  assert.equal(isSplatPly(ply("x").buffer), false);
});

const PLACE = { anchor: [-123.07, 44.05, 3], heading: 30, pitch: -5, roll: 2, scale: 1.5, upAxis: "y", zOffset: 1 };

test("capture options are bounded, and travel in map-v1 and share links", () => {
  assert.deepEqual(["a.spz", "a.sog", "a.splat?x=1", "a.ksplat", "a.ply"].map(scene3dTypeFor), ["splat", "splat", "splat", "splat", "model"]);
  assert.deepEqual(normalizeScene3d({ anchor: [-123, 44], roll: 900, upAxis: "x", colorBy: "rgb" }, "splat"), { heightReference: "ground", zOffset: 0, anchor: [-123, 44, 0], heading: 0, pitch: 0, roll: 180, scale: 1, upAxis: "-y" });
  assert.throws(() => normalizeScene3d({}, "splat"), /Place the capture/);
  const { valid, issues, spec } = mapSpec.validate({ version: 1, layers: [{ url: "https://example.org/a.spz", scene3d: PLACE }, { url: "https://example.org/b.ply", type: "splat", scene3d: PLACE }] });
  assert.ok(valid && !issues.length, JSON.stringify(issues));
  for (const layer of spec.layers) assert.deepEqual(layer.scene3d, { heightReference: "ground", ...PLACE });
  const packed = packLayer({ url: "https://example.org/b.ply", sourceType: "splat", scene3d: spec.layers[1].scene3d });
  assert.deepEqual(packed.v, spec.layers[1].scene3d);
  const shared = readShare(serializeShare({ layers: [{ url: "https://example.org/b.ply", sourceType: "splat", scene3d: spec.layers[1].scene3d }] })).layers[0];
  assert.deepEqual([shared.serviceType, shared.scene3d], ["splat", spec.layers[1].scene3d]);
});

test("a saved project opens a capture as a capture, whatever its address ends in", async () => {
  const data = new Map();
  globalThis.localStorage = { getItem: (key) => data.get(key) ?? null, setItem: (key, value) => data.set(key, String(value)), removeItem: (key) => data.delete(key) };
  let layers = [];
  const map = {
    clearOperationalLayers: async () => { layers = []; }, getDefaultBasemapId: () => "topo-3d", setDefaultBasemap() {}, getBasemapId: () => "topo-3d", setBasemap() {},
    getGroundId: () => "world-elevation", setGround() {}, setVisibility() {}, setOpacity() {}, getEngineId: () => "maplibre", switchEngine: async () => {},
    getViewState: () => ({ center: [0, 0], zoom: 3 }), restoreView: async () => {}, getAllLayerConfigs: () => layers,
    addService: async (config) => { layers.push({ uid: `u${layers.length}`, ...config }); return layers.at(-1); },
  };
  const manager = new ProjectManager({ publish() {} }, map);
  await map.addService({ url: "https://example.org/capture?id=4", title: "Bridge", sourceType: "splat", scene3d: PLACE });
  const { id } = manager.save("Site");
  await manager.loadSaved(id);
  assert.equal(layers.length, 1);
  assert.deepEqual([layers[0].serviceType, layers[0].scene3d], ["splat", PLACE]);
});

test("a link to a capture can be added, and a .ply can be opened as one", () => {
  assert.deepEqual(classifyLink("https://example.org/a.ply").candidates.map(({ type }) => type), ["model", "splat"]);
  assert.ok(linkTypeOptions().some(({ type }) => type === "splat"));
});

test("the Style panel moves, turns and grounds a capture, and refuses an empty entry", async () => {
  const layer = { scene3d: { heightReference: "absolute", ...PLACE }, scene3dInfo: { splats: 1200, size: [10, 20.04, 3], lowest: -1.25 } };
  assert.match(splatControlsMarkup(layer), /value="-123.07"/);
  assert.equal(groundOffset(layer.scene3d, layer.scene3dInfo), -1.75);
  const patches = [], errors = [], heard = {}, fields = {};
  const node = (name) => fields[name] ??= { dataset: { splat: name }, value: "", tagName: ["upAxis", "heightReference"].includes(name) ? "SELECT" : "INPUT", validity: { valid: true }, addEventListener: (type, run) => { heard[name] = run; } };
  const plain = () => ({ addEventListener() {}, dataset: {} }), match = { ...plain(), offsetWidth: 0, parts: {}, querySelector: (selector) => match.parts[selector] ??= plain() };
  const root = { querySelector: (selector) => (selector === "[data-match]" ? match : node(selector.match(/data-splat="(\w+)"/)?.[1] ?? selector.slice(1, -1))), addEventListener: (type, run) => { heard.change = run; } };
  bindSplatControls(root, { uid: "u", mapController: { getLayer: () => layer, setPointMarks() {}, setScene3d: async (uid, patch) => { patches.push(patch); if (patch.scale === 0.5) throw new Error("no"); } }, center: () => [1, 2], error: (message) => errors.push(message) });
  const change = (name, value) => { node(name).value = value; heard.change({ target: node(name) }); };
  change("lon", "-120"); change("heading", "45"); change("upAxis", "z"); change("pitch", ""); change("scale", "0.5");
  heard["data-splat-center"](); heard["data-splat-ground"]();
  await new Promise((done) => setTimeout(done));
  assert.deepEqual(patches, [{ anchor: [-120, 44.05, 3] }, { heading: 45 }, { upAxis: "z" }, { scale: 0.5 }, { anchor: [1, 2, 3] }, { heightReference: "ground", zOffset: -1.75 }]);
  assert.deepEqual(errors, ["no"]);
  assert.equal(node("pitch").value, -5, "an empty entry goes back to what the capture has");
});

test("ground counts only where the map is close enough to know it", async () => {
  const { knownGround } = await import("../js/engines/three/splats.js");
  const map = ({ height = 79, loaded = true, zoom = 18, center = { lng: 1, lat: 2 } } = {}) => ({ getTerrain: () => ({ source: "dem" }), queryTerrainElevation: () => height, isSourceLoaded: () => loaded, getZoom: () => zoom, getCenter: () => center, getContainer: () => ({ clientWidth: 800, clientHeight: 600 }) });
  assert.deepEqual(knownGround([1, 2, 0], map()), { ground: 79, zoom: 18 });
  assert.deepEqual(knownGround([1, 2, 0], map({ height: 0 })), { ground: 0, zoom: 18 }, "a beach");
  assert.equal(knownGround([1, 2, 0], map({ height: 0, loaded: false })), null, "not loaded is not sea level");
  assert.equal(knownGround([1, 2, 0], map({ zoom: 12 })), null, "coarse from afar");
  assert.ok(knownGround([1, 2, 0], map({ center: { lng: 1.001, lat: 2 } })));
  assert.equal(knownGround([1, 2, 0], map({ center: { lng: 1.01, lat: 2 } })), null, "out of view");
  assert.equal(knownGround([1, 2, 0], { getTerrain: () => null }), null);
});
