// The Map engine menu always names the engine that is drawing, also after a
// switch is refused.
import assert from "node:assert/strict";
import test from "node:test";
import { WORLD, bindEnginePickers, engineOptionsMarkup, worldAddress } from "../js/engine-picker.js";
import fs from "node:fs";
import { distanceForZoom } from "../world-prototype/camera.js";
import { readWorldLink } from "../world-prototype/link.js";
import { getEngineDefinition } from "../js/engines/engine-registry.js";
import { ENGINE_METHODS } from "../js/engines/engine-interface.js";
import { MapController } from "../js/map-controller.js";

/** A page with engine menus that, like a real <select>, take their value from the selected option. */
function page(count, value) {
  let change;
  const selects = Array.from({ length: count }, () => {
    const select = { value, closest: (selector) => (selector === "[data-engine-picker]" ? select : null) };
    Object.defineProperty(select, "innerHTML", { set(html) { select.value = html.match(/value="([^"]+)" selected/)?.[1]; } });
    return select;
  });
  return {
    selects,
    root: { addEventListener: (type, handler) => { if (type === "change") change = handler; }, querySelectorAll: () => selects },
    pick(select, engine) { select.value = engine; return change({ target: select }); },
  };
}

async function mapWith(configs) {
  const makeEngine = (id) => Object.assign(Object.fromEntries(ENGINE_METHODS.map((name) => [name, () => undefined])), {
    id, isReady: () => true, getCapabilities: () => [], getBasemapId: () => null, getGroundId: () => null, getDrawings: () => [],
    getUndergroundView: () => ({ enabled: false }), getViewState: () => ({}), async initialize() {}, async restoreView() {},
    getLayers: () => (id === "maplibre" ? configs.map(({ uid }) => ({ uid })) : []),
    getLayerConfig: (layer) => configs.find(({ uid }) => uid === (layer?.uid ?? layer)),
  });
  const map = new MapController({ publish() {} }, null, { engineId: "maplibre", engineFactory: async (id) => makeEngine(id) });
  await map.initialize("map-host");
  return map;
}

test("a refused engine switch puts every engine menu back on the engine in use", async () => {
  const map = await mapWith([{ uid: "maplibre-1", title: "places.geojson", local: true }]);
  const { root, selects, pick } = page(2, "maplibre");
  const errors = [];
  // As ui.js does: the refusal is shown, not thrown.
  bindEnginePickers(map, (engine) => map.switchEngine(engine).catch((error) => errors.push(error.message)), root);
  await pick(selects[0], "arcgis");
  assert.match(errors[0], /places\.geojson.*cannot move between map engines/);
  assert.equal(map.getEngineId(), "maplibre");
  assert.deepEqual(selects.map(({ value }) => value), ["maplibre", "maplibre"]);
});

test("an engine switch that goes through shows the new engine in every menu", async () => {
  const map = await mapWith([]);
  const { root, selects, pick } = page(2, "maplibre");
  const asked = [];
  bindEnginePickers(map, (engine) => { asked.push(engine); return map.switchEngine(engine); }, root);
  await pick(selects[0], "arcgis");
  assert.equal(map.getEngineId(), "arcgis");
  assert.deepEqual(selects.map(({ value }) => value), ["arcgis", "arcgis"]);
  await pick(selects[1], "arcgis");
  assert.deepEqual(asked, ["arcgis"], "picking the engine in use does nothing");
});

test("World is offered in the menu but is never an engine that can be saved", async () => {
  const map = await mapWith([]);
  const names = (html) => [...html.matchAll(/<option value="(\w+)"[^>]*>([^<]+)</g)].map(([, id, name]) => [id, name]);
  assert.deepEqual(names(engineOptionsMarkup(map, { world: true })), [["arcgis", "ArcGIS 3D scenes"], ["maplibre", "MapLibre open 3D maps"], ["world", "World prototype ↗"]]);
  assert.ok(!engineOptionsMarkup(map).includes("World"), "Display settings lists real engines only");
  assert.equal(getEngineDefinition(WORLD), null);
  // The page shows the same names before the app starts.
  const html = fs.readFileSync(new URL("../index.html", import.meta.url), "utf8");
  assert.deepEqual(names(html.match(/<select data-engine-picker.*?<\/select>/)[0]), names(engineOptionsMarkup(map, { world: true })));

  const { root, selects, pick } = page(2, "maplibre");
  let opened = 0;
  bindEnginePickers(map, async (engine) => { if (engine === WORLD) opened += 1; }, root);
  await pick(selects[0], WORLD);
  assert.equal(opened, 1);
  assert.equal(map.getEngineId(), "maplibre");
  assert.deepEqual(selects.map(({ value }) => value), ["maplibre", "maplibre"], "the menu goes back to the engine in use");
});

test("World opens at the map's own place, whatever is on the map", async () => {
  const base = "https://example.com/app/world-prototype/";
  const share = async () => ({ url: "https://example.com/app/#map=zabc" });
  const never = async () => { throw new Error("no link is needed"); };
  const layers = [{ url: "https://example.com/a.geojson" }], view = { center: [-122.4036, 37.7936], zoom: 15, heading: 20, tilt: 40 };
  assert.equal(await worldAddress({ base, layers, view, share }), `${base}#map=zabc`);
  // A map without web layers cannot be shared, so only its place goes along.
  for (const none of [[], [{ local: true, url: "blob:x" }], [{ title: "drawn here" }]]) {
    const hash = new URL(await worldAddress({ base, layers: none, view, height: 930, share: never })).hash, at = readWorldLink(hash).view;
    assert.deepEqual([at.lon, at.lat, at.heading, at.tilt], [-122.4036, 37.7936, 20, 40]);
    assert.ok(Math.abs(at.distance - distanceForZoom(15, 930, 37.7936)) < 5, `${at.distance}`);
  }
  let why = "";
  assert.match(await worldAddress({ base, layers, view, share: async () => { throw new Error("credential"); }, onLeftOut: (error) => { why = error.message; } }), /#at=37\.793600,-122\.403600,/);
  assert.equal(why, "credential");
  assert.equal(await worldAddress({ base, view: { center: null }, share: never }), base);
  assert.equal(await worldAddress({ base, share: never, opening: "#map=zstillLoading" }), `${base}#map=zstillLoading`);
  assert.equal(await worldAddress({ base, layers, view, share, opening: "#tour=abc" }), `${base}#map=zabc`);
});
