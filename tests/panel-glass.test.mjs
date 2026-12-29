// See-through panels: the map fills the window behind them, and still centres on,
// zooms to and captures the part they leave uncovered.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { MAX_PANEL_TRANSPARENCY, mapInsets, normalizePanelTransparency } from "../js/panel-glass.js";
import { MapController } from "../js/map-controller.js";
import { MaplibreEngine } from "../js/engines/maplibre/maplibre-engine.js";
import { ArcGISEngine } from "../js/engines/arcgis/arcgis-engine.js";

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), "utf8");
const box = (left, top, right, bottom) => ({ left, top, right, bottom });
const events = { publish() {}, subscribe: () => ({ remove() {} }) };
const screen = box(0, 0, 1280, 860);

test("panels are half see-through until a transparency is saved, and never too clear to read", () => {
  for (const value of [undefined, null, "40", NaN]) {
    assert.equal(normalizePanelTransparency(value, { reduced: false }), 50);
    assert.equal(normalizePanelTransparency(value, { reduced: true }), 0, "solid for someone who asked their device for less transparency");
  }
  for (const value of [0, -5]) assert.equal(normalizePanelTransparency(value), 0);
  assert.equal(normalizePanelTransparency(35), 35);
  assert.equal(normalizePanelTransparency(100), MAX_PANEL_TRANSPARENCY);
});

test("the insets are what the header, side panels and docks cover", () => {
  assert.deepEqual(mapInsets(screen, box(356, 56, 920, 860)), { top: 56, right: 360, bottom: 0, left: 356 });
  const area = box(356, 56, 1280, 860);
  assert.equal(mapInsets(screen, area, [box(356, 610, 1280, 860)]).bottom, 250, "a dock along the bottom");
  assert.equal(mapInsets(screen, area, [box(860, 56, 1280, 860)]).right, 420, "Map Insight docked on the right");
  assert.deepEqual(mapInsets(screen, area, [box(374, 74, 764, 400), box(0, 0, 0, 0)]), { top: 56, right: 0, bottom: 0, left: 356 }, "a floating card and a hidden dock take no side");
  assert.deepEqual(mapInsets(screen, box(0, 0, 0, 0)), { top: 0, right: 0, bottom: 0, left: 0 }, "a hidden workspace covers nothing");
});

/** A flat map 100 px a degree, with its centre in the middle of its padding. */
function flatMap({ pitch = 0 } = {}) {
  const map = {
    padding: { top: 0, right: 0, bottom: 0, left: 0 }, center: { lng: 0, lat: 0 }, pitch, easing: false, eased: [], waiting: [],
    getPadding: () => map.padding, setPadding: (value) => { map.padding = value; }, getPitch: () => map.pitch, isEasing: () => map.easing,
    getContainer: () => ({ clientWidth: 1280, clientHeight: 860 }),
    middle: () => [(map.padding.left + 1280 - map.padding.right) / 2, (map.padding.top + 860 - map.padding.bottom) / 2],
    unproject: ([x, y]) => ({ lng: map.center.lng + (x - map.middle()[0]) / 100, lat: map.center.lat - (y - map.middle()[1]) / 100 }),
    jumpTo: ({ center, padding }) => { map.center = center; map.padding = padding; },
    once: (_name, done) => map.waiting.push(done), end: () => { map.easing = false; map.waiting.splice(0).forEach((done) => done()); },
    easeTo: (options) => map.eased.push(options),
  };
  return map;
}

test("MapLibre adds the insets to the padding callers ask for, and reports only theirs", () => {
  const engine = new MaplibreEngine(events);
  const map = engine.map = flatMap();
  engine.setViewPadding({ top: 0, right: 0, bottom: 200, left: 0 });
  engine.setViewInsets({ top: 56, left: 356 });
  assert.deepEqual(map.padding, { top: 56, right: 0, bottom: 200, left: 356 });
  assert.deepEqual(engine.getViewPadding(), { top: 0, right: 0, bottom: 200, left: 0 });
  // Mid-move, new insets wait: setting them would stop the move where it is.
  map.easing = true;
  engine.setViewInsets({ top: 56, left: 52 });
  assert.equal(map.padding.left, 356);
  map.end();
  assert.deepEqual(map.eased[0].padding, { top: 56, right: 0, bottom: 200, left: 52 });
});

test("a panel that opens or closes leaves the MapLibre map where it is on the screen", () => {
  const engine = new MaplibreEngine(events);
  const map = engine.map = flatMap();
  engine.setViewInsets({ top: 56, left: 356 });
  const corner = map.unproject([700, 300]);
  const same = () => { const now = map.unproject([700, 300]); assert.ok(Math.abs(now.lng - corner.lng) < 1e-9 && Math.abs(now.lat - corner.lat) < 1e-9); };
  engine.setViewInsets({ top: 56, left: 52 }, { still: true });
  assert.equal(map.padding.left, 52);
  same();
  map.easing = true;
  engine.setViewInsets({ top: 56, left: 356 }, { still: true });
  assert.equal(map.padding.left, 52, "a move under way is not stopped");
  map.end();
  assert.equal(map.padding.left, 356);
  same();
  assert.equal(map.eased.length, 0);
});

test("a tilted map keeps its padding until it is flat again or moves to a place", () => {
  const engine = new MaplibreEngine(events);
  const map = engine.map = flatMap({ pitch: 60 });
  engine.setViewInsets({ top: 56, left: 356 });
  engine.setViewInsets({ top: 56, left: 52 }, { still: true });
  map.end(); // Still tilted.
  assert.equal(map.padding.left, 356);
  engine.settleViewInsets();
  assert.equal(map.padding.left, 52);
  engine.setViewInsets({ top: 56, left: 356 }, { still: true });
  map.pitch = 0;
  map.end();
  assert.equal(map.padding.left, 356);
});

test("ArcGIS keeps its padding, and so its picture, until the next move to a place", () => {
  const engine = new ArcGISEngine(events);
  const container = { style: {} };
  engine.view = { width: 1280, height: 860, padding: null, center: "before", ui: { container }, toMap: ({ x, y }) => `at ${x},${y}` };
  engine.setViewInsets({ top: 56, left: 356 });
  engine.setViewInsets({ top: 56, left: 52 }, { still: true });
  assert.equal(engine.view.padding.left, 356);
  assert.equal(container.style.inset, "56px 0px 0px 52px", "the credit still clears the panels");
  engine.settleViewInsets();
  assert.equal(engine.view.padding.left, 52);
  assert.equal(engine.view.center, "at 666,458");
});

test("ArcGIS captures the uncovered part, in the view's own pixels", async () => {
  const engine = new ArcGISEngine(events);
  let options = null;
  engine.view = { width: 1280, height: 860, padding: { top: 0, right: 0, bottom: 0, left: 0 }, takeScreenshot: async (value) => { options = value; return null; } };
  engine.setViewInsets({ top: 56, left: 356 });
  assert.deepEqual(engine.view.padding, { top: 56, right: 0, bottom: 0, left: 356 });
  await engine.captureImage({ aspect: 1 });
  assert.equal(options.ignorePadding, true);
  assert.deepEqual(options.area, { x: 416, y: 56, width: 804, height: 804 });
});

test("the controller hands its insets to the engine, and counts a panel that has just opened", async () => {
  const seen = [];
  const engine = { id: "fake", initialize: async () => {}, setViewInsets: (insets) => seen.push(insets.left), settleViewInsets: () => seen.push("settle"), setView: async () => { seen.push("move"); }, getContainer: () => ({ clientWidth: 1280, clientHeight: 860 }) };
  const controller = new MapController(events, null, { engineFactory: async () => engine });
  controller.setViewInsets({ left: 356, top: 56 });
  await controller.initialize({});
  assert.deepEqual(controller.getViewFrame(), { left: 356, top: 56, width: 924, height: 804 });
  controller.syncViewInsets = () => controller.setViewInsets({ left: 52, top: 56 });
  await controller.setView({ center: [0, 0] });
  assert.deepEqual(seen, [356, 52, "settle", "move"]);
});

test("the glass is a layer behind each panel, so menus and fixed bars inside keep their place", async () => {
  const css = await read("css/fieldwork.css");
  assert.match(css, /glass-panels #app \.map-workspace > #viewDiv \{ position: fixed; inset: 0; \}/);
  assert.match(css, /:is\(\.studio-header, \.workspace-rail, #sidebar, #utility-panel, #table-dialog\)::before \{[^}]*z-index: -1[^}]*backdrop-filter: blur/);
});
