import assert from "node:assert/strict";
import { access, readFile } from "node:fs/promises";
import test from "node:test";
import { fieldMapPoints, mainMapSetup, openingView, pointAt } from "../field/field-map.js";
import { FIELD_MODE_URL, rememberMap, rememberedMap, takeReturnMap, wayBack } from "../js/return-map.js";

const FIELD = new URL("../field/", import.meta.url);
const APP = new URL("../", import.meta.url).href;
const memory = () => {
  const items = new Map();
  return { getItem: (key) => items.get(key) ?? null, setItem: (key, value) => items.set(key, String(value)), removeItem: (key) => items.delete(key) };
};

test("Field Mode keeps every module it needs for opening offline", async () => {
  const worker = await readFile(new URL("service-worker.js", FIELD), "utf8");
  const shell = new Set([...worker.match(/const SHELL = \[(.*?)\];/s)[1].matchAll(/"([^"]+)"/g)].map(([, path]) => new URL(path, FIELD).href));
  for (const href of shell) await access(new URL(href.split("?")[0].replace(/\/$/, "/index.html")));
  const queue = [new URL("field-mode.js", FIELD).href];
  const seen = new Set();
  while (queue.length) {
    const href = queue.pop();
    if (seen.has(href)) continue;
    seen.add(href);
    assert.ok(shell.has(href), `${href.slice(APP.length)} is not in the service worker's list`);
    const source = await readFile(new URL(href.split("?")[0]), "utf8");
    for (const [, path] of source.matchAll(/^\s*(?:import|export)\b[^;]*?\bfrom\s*["']([^"']+)["']/gm)) queue.push(new URL(path, href).href);
  }
  assert.ok(seen.size > 10);
});

test("Field Mode has a way back to the map and offers a map of its own", async () => {
  const [html, js] = await Promise.all(["index.html", "field-mode.js"].map((path) => readFile(new URL(path, FIELD), "utf8")));
  assert.match(html, /href="\.\.\/" class="field-header__back" data-back-to-map aria-label="Back to the map">.*?Map<\/a>/s);
  assert.match(html, /data-map-frame hidden/);
  assert.match(html, /OpenFreeMap/);
  // The map library is fetched only when the map is opened.
  assert.doesNotMatch(js, /maplibre/i);
});

test("The field map is drawn by the app's own engines, never by a map library of its own", async () => {
  const source = await readFile(new URL("field-map.js", FIELD), "utf8");
  assert.match(source, /import\("\.\.\/js\/engines\/engine-registry\.js/);
  assert.doesNotMatch(source, /maplibregl|\$arcgis|openfreemap\.org|new \w*\.?(?:Map|SceneView|MapView)\(/);
  // The same module address as the app's, so an engine update reaches both.
  const address = (text) => text.match(/engine-registry\.js\?v=[^"]+/)[0];
  assert.equal(address(source), address(await readFile(new URL("../js/app.js", FIELD), "utf8")));
});

test("The field map uses the engine and basemap of the map the person came from", () => {
  const storage = memory();
  assert.deepEqual(mainMapSetup({ storage }), { engine: "maplibre", basemap: "topo-3d", ground: null, theme: null, view: null, providers: "OpenFreeMap and Mapterhorn" });

  // Opened directly: the choices saved in this browser.
  storage.setItem("gismap-online:map-engine:v1", "arcgis");
  storage.setItem("gismap-online:display:v1", JSON.stringify({ defaultBasemap: "satellite", appearance: "system", darkBasemapEnabled: true }));
  assert.deepEqual(mainMapSetup({ storage, prefersDark: false }), { engine: "arcgis", basemap: "satellite", ground: null, theme: null, view: null, providers: "Esri" });
  assert.equal(mainMapSetup({ storage, prefersDark: true }).basemap, "navigation-dark-3d");

  // From a map: that map wins over saved choices.
  const view = { center: [1, 2], zoom: 5 };
  const kept = { project: { engine: "maplibre", basemap: "skin", ground: "flat", view }, theme: { dark: true } };
  assert.deepEqual(mainMapSetup({ kept, storage }), { engine: "maplibre", basemap: "skin", ground: "flat", theme: { dark: true }, view, providers: "OpenFreeMap and Mapterhorn" });
  assert.equal(mainMapSetup({ kept: { project: { engine: "gone", basemap: "gone" } }, storage: null }).engine, "maplibre");
});

test("A tap finds the nearest marker within a finger's reach, on this side of the globe", () => {
  const points = fieldMapPoints([[0, 0], [10, 0], [180, 0]].map((coordinates, index) => ({ id: `n${index}`, geometry: { type: "Point", coordinates }, properties: {} })));
  const toScreen = ([longitude]) => ({ x: longitude === 180 ? 100 : 100 + longitude, y: 50 });
  const tap = (x, longitude) => pointAt({ x, y: 50, mapPoint: { longitude, latitude: 0 } }, points, toScreen)?.properties.id ?? null;
  assert.equal(tap(101, 1), "n0");
  assert.equal(tap(108, 8), "n1");
  assert.equal(tap(140, 40), null);
  assert.equal(tap(100, 179), "n2");
});

test("The map left for Field Mode comes back once, and only on the way back", () => {
  const project = { layers: [{ title: "Quakes" }], view: { center: [1, 2], zoom: 5 } };
  const href = `${APP}?layer=a#map=b`;
  const kept = () => { const storage = memory(); assert.equal(rememberMap(project, { href, storage }), true); return storage; };

  let storage = kept();
  assert.deepEqual(rememberedMap({ storage }).project, project);
  assert.deepEqual(takeReturnMap({ href, navigation: "back_forward", referrer: "", storage }), project);
  assert.equal(takeReturnMap({ href, navigation: "back_forward", referrer: "", storage }), null);

  assert.deepEqual(takeReturnMap({ href, navigation: "navigate", referrer: FIELD_MODE_URL, storage: kept() }), project);
  assert.equal(takeReturnMap({ href, navigation: "navigate", referrer: "", storage: kept() }), null);
  assert.equal(takeReturnMap({ href, navigation: "reload", referrer: FIELD_MODE_URL, storage: kept() }), null);
  // Another map's address is never replaced by the kept one.
  storage = kept();
  assert.equal(takeReturnMap({ href: `${APP}?layer=other`, navigation: "back_forward", referrer: "", storage }), null);
  assert.equal(rememberedMap({ storage }), null);
});

test("Going back uses the browser's history only when the map is the page before", () => {
  const storage = memory();
  assert.deepEqual(wayBack({ referrer: "", entries: 1, storage }), { history: false, href: APP });
  rememberMap({ layers: [] }, { href: `${APP}#map=b`, storage });
  assert.deepEqual(wayBack({ referrer: APP, entries: 3, storage }), { history: true, href: `${APP}#map=b` });
  assert.equal(wayBack({ referrer: "https://example.com/", entries: 3, storage }).history, false);
  assert.equal(wayBack({ referrer: APP, entries: 1, storage }).history, false);
});

test("Without storage, leaving for Field Mode still works", () => {
  const full = { getItem: () => null, setItem() { throw new Error("quota"); }, removeItem() {} };
  assert.equal(rememberMap({}, { href: APP, storage: full }), false);
  assert.equal(takeReturnMap({ href: APP, navigation: "back_forward", referrer: "", storage: null }), null);
});

test("The field map shows notes and tasks that have a place, and opens where the work is", () => {
  const points = fieldMapPoints(
    [
      { id: "n1", geometry: { type: "Point", coordinates: [-122, 38, 12] }, properties: { title: "Nest" } },
      { id: "n2", geometry: null, properties: { title: "No place" } },
      { id: "n3", geometry: { type: "Point", coordinates: [-200, 10] }, properties: {} },
    ],
    [{ id: "t1", title: "Check gate", longitude: -121, latitude: 37 }, { id: "t2", title: "Anywhere" }],
  );
  assert.deepEqual(points.features.map(({ properties }) => [properties.kind, properties.id]), [["note", "n1"], ["task", "t1"]]);

  const view = { center: [10, 50], zoom: 9 };
  assert.deepEqual(openingView({ draft: [1, 2], view, points }), { center: [1, 2], zoom: 16 });
  assert.deepEqual(openingView({ view, points }), { center: [10, 50], zoom: 9 });
  assert.deepEqual(openingView({ points }).places, [{ longitude: -122, latitude: 38 }, { longitude: -121, latitude: 37 }]);
  assert.deepEqual(openingView(), { center: [-98.5, 39.5], zoom: 3.5 });
});
