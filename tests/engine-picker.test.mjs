// The Map engine menu always names the engine that is drawing, also after a
// switch is refused.
import assert from "node:assert/strict";
import test from "node:test";
import { bindEnginePickers } from "../js/engine-picker.js";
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
