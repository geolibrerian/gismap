import test from "node:test";
import assert from "node:assert/strict";
import { isPlainWorkspaceAddress, ProjectManager } from "../js/project.js";

const CURRENT = "gismap-online:current-project:v1";
const STORE = "gismap-online:projects:v1";

function setup({ failing = [] } = {}) {
  const data = new Map();
  globalThis.localStorage = { getItem: (key) => data.get(key) ?? null, setItem: (key, value) => data.set(key, String(value)), removeItem: (key) => data.delete(key) };
  const visit = () => {
    let layers = [];
    const engines = [];
    const map = {
      engines,
      clearOperationalLayers: async () => { layers = []; },
      getDefaultBasemapId: () => "topo-3d", setDefaultBasemap() {}, getBasemapId: () => "topo-3d", setBasemap() {},
      getGroundId: () => "world-elevation", setGround() {}, setVisibility() {}, setOpacity() {},
      getEngineId: () => "maplibre", switchEngine: async (id) => { engines.push(id); },
      getViewState: () => ({ center: [0, 0], zoom: 3 }), restoreView: async () => {},
      getAllLayerConfigs: () => layers,
      addService: async (config) => {
        if (failing.includes(config.url)) throw new Error("offline");
        const layer = { uid: `u${layers.length}`, ...config };
        layers.push(layer);
        return layer;
      },
    };
    return { map, manager: new ProjectManager({ publish() {} }, map) };
  };
  const stored = (id) => JSON.parse(data.get(STORE))[id];
  return { data, visit, stored };
}

test("the last saved or selected project reopens on the next visit", async () => {
  const { visit } = setup();
  const first = visit();
  assert.equal(await first.manager.reopenLast(), null);
  await first.map.addService({ url: "https://a.test/0", title: "A" });
  const a = first.manager.save("First");

  const second = visit().manager;
  await second.reopenLast();
  assert.equal(second.current.name, "First");
  assert.equal(second.snapshot().layers.length, 1);

  await second.create("Other");
  second.save();
  await second.loadSaved(a.id);
  const third = visit().manager;
  await third.reopenLast();
  assert.equal(third.current.name, "First");
});

test("a new project, or one no longer stored, does not bring the old one back", async () => {
  const { data, visit } = setup();
  const { manager } = visit();
  manager.save("Old");
  await manager.create("New");
  assert.equal(await visit().manager.reopenLast(), null);
  data.set(CURRENT, "gone");
  assert.equal(await visit().manager.reopenLast(), null);
});

test("the engine named in the address wins over the saved one", async () => {
  const { data, visit } = setup();
  const saved = visit().manager.save("Map");
  data.set(STORE, JSON.stringify({ [saved.id]: { ...saved, engine: "arcgis" } }));
  const plain = visit();
  await plain.manager.reopenLast();
  assert.deepEqual(plain.map.engines, ["arcgis"]);
  const named = visit();
  await named.manager.reopenLast({ engine: "maplibre" });
  assert.deepEqual(named.map.engines, []);
});

test("automatic saves keep layers that could not be loaded, in their place", async () => {
  const failing = [];
  const { visit, stored } = setup({ failing });
  const first = visit();
  for (const name of ["a", "b", "c"]) await first.map.addService({ url: `https://${name}.test/0`, title: name });
  const saved = first.manager.save("Map");
  failing.push("https://b.test/0");
  const { manager } = visit();
  await manager.reopenLast();
  manager.addBookmark({ name: "Here" });
  assert.deepEqual(stored(saved.id).layers.map((layer) => layer.title), ["a", "b", "c"]);
  // Saving by hand stores the map as it is shown.
  manager.save();
  assert.deepEqual(stored(saved.id).layers.map((layer) => layer.title), ["a", "c"]);
});

test("a layer added again after it failed to load is saved once", async () => {
  const failing = ["https://b.test/0"];
  const { data, visit, stored } = setup({ failing });
  const saved = visit().manager.save("Map");
  data.set(STORE, JSON.stringify({ [saved.id]: { ...saved, layers: [{ url: "https://b.test/0", title: "b" }, { local: true, fileName: "c.geojson", projectPath: "data/c.geojson", title: "c" }] } }));
  const { manager, map } = visit();
  await manager.reopenLast();
  failing.length = 0;
  await map.addService({ url: "https://b.test/0", title: "b" });
  await map.addService({ local: true, fileName: "c.geojson", projectPath: "data/other/c.geojson", title: "c" });
  manager.addBookmark({ name: "Here" });
  assert.deepEqual(stored(saved.id).layers.map((layer) => layer.title), ["b", "c"]);
});

test("only the plain workspace address reopens a project", () => {
  for (const search of ["", "?engine=arcgis", "?lang=es&utm_source=x"]) assert.equal(isPlainWorkspaceAddress({ pathname: "/", search, hash: "" }), true, search);
  for (const search of ["?layer=https://a.test", "?example=x", "?embed=1", "?workflow=tasks", "?welcome=1"]) assert.equal(isPlainWorkspaceAddress({ search }), false, search);
  for (const hash of ["#map=z1", "#at=1,2", "#tour=x"]) assert.equal(isPlainWorkspaceAddress({ hash }), false, hash);
  assert.equal(isPlainWorkspaceAddress({ pathname: "/m/abc123" }), false);
});
