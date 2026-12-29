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

test("panels are solid unless a transparency was saved, and never too clear to read", () => {
  for (const value of [undefined, null, "40", NaN, -5]) assert.equal(normalizePanelTransparency(value), 0);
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

test("MapLibre adds the insets to the padding callers ask for, and reports only theirs", () => {
  const engine = new MaplibreEngine(events);
  let padding = { top: 0, right: 0, bottom: 0, left: 0 };
  let easing = false, ended = null;
  const eased = [];
  engine.map = { getPadding: () => padding, setPadding: (value) => { padding = value; }, isEasing: () => easing, once: (_name, done) => { ended = done; }, easeTo: (options) => eased.push(options) };
  engine.setViewPadding({ top: 0, right: 0, bottom: 200, left: 0 });
  engine.setViewInsets({ top: 56, left: 356 });
  assert.deepEqual(padding, { top: 56, right: 0, bottom: 200, left: 356 });
  assert.deepEqual(engine.getViewPadding(), { top: 0, right: 0, bottom: 200, left: 0 });
  // Mid-move, new insets wait: setting them would stop the move where it is.
  easing = true;
  engine.setViewInsets({ top: 56, left: 52 });
  assert.equal(padding.left, 356);
  ended();
  assert.deepEqual(eased[0].padding, { top: 56, right: 0, bottom: 200, left: 52 });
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
  const engine = { id: "fake", initialize: async () => {}, setViewInsets: (insets) => seen.push(insets.left), setView: async () => { seen.push("move"); }, getContainer: () => ({ clientWidth: 1280, clientHeight: 860 }) };
  const controller = new MapController(events, null, { engineFactory: async () => engine });
  controller.setViewInsets({ left: 356, top: 56 });
  await controller.initialize({});
  assert.deepEqual(controller.getViewFrame(), { left: 356, top: 56, width: 924, height: 804 });
  controller.syncViewInsets = () => controller.setViewInsets({ left: 52, top: 56 });
  await controller.setView({ center: [0, 0] });
  assert.deepEqual(seen, [356, 52, "move"]);
});

test("the glass is a layer behind each panel, so menus and fixed bars inside keep their place", async () => {
  const css = await read("css/fieldwork.css");
  assert.match(css, /glass-panels #app \.map-workspace > #viewDiv \{ position: fixed; inset: 0; \}/);
  assert.match(css, /:is\(\.studio-header, \.workspace-rail, #sidebar, #utility-panel, #table-dialog\)::before \{[^}]*z-index: -1[^}]*backdrop-filter: blur/);
});
