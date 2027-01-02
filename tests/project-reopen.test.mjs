import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { ProjectManager } from "../js/project.js";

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

test("automatic saves keep layers that could not be loaded, in their place", async () => {
  const failing = [];
  const { visit, stored } = setup({ failing });
  const first = visit();
  for (const name of ["a", "b", "c"]) await first.map.addService({ url: `https://${name}.test/0`, title: name });
  const saved = first.manager.save("Map");
  failing.push("https://b.test/0");
  const { manager } = visit();
  await manager.loadSaved(saved.id);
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
  await manager.loadSaved(saved.id);
  failing.length = 0;
  await map.addService({ url: "https://b.test/0", title: "b" });
  await map.addService({ local: true, fileName: "c.geojson", projectPath: "data/other/c.geojson", title: "c" });
  manager.addBookmark({ name: "Here" });
  assert.deepEqual(stored(saved.id).layers.map((layer) => layer.title), ["b", "c"]);
});

test("opening or creating another project does not write over the one that was open", async () => {
  const { visit, stored } = setup();
  const { map, manager } = visit();
  // As in the app: a change of the underground view saves a saved project by itself.
  map.setUndergroundView = async () => { manager.persistCurrentIfSaved(); };
  await map.addService({ url: "https://a.test/0", title: "A" });
  const saved = manager.save("First");
  await manager.load({ ...saved, id: "other", name: "Other", layers: [] });
  assert.equal(stored(saved.id).layers.length, 1);
  await manager.loadSaved(saved.id);
  assert.equal(stored(saved.id).layers.length, 1);
  await manager.create("Blank");
  assert.equal(stored(saved.id).layers.length, 1);
  await manager.loadSaved(saved.id);
  manager.addBookmark({ name: "Here" });
  assert.equal(stored(saved.id).bookmarks.length, 1, "automatic saves go on afterwards");
  // While the engine changes, the layers are taken off and put back.
  map.switching = true;
  await map.clearOperationalLayers();
  manager.persistCurrentIfSaved();
  assert.equal(stored(saved.id).layers.length, 1);
});

test("a saved project opens only when it is chosen", async () => {
  const { data, visit } = setup();
  const first = visit();
  await first.map.addService({ url: "https://a.test/0", title: "A" });
  const saved = first.manager.save("First");
  assert.deepEqual([...data.keys()], [STORE], "saving records no project to open next time");

  const { manager } = visit();
  assert.equal(manager.current.name, "Untitled project");
  await manager.loadSaved(saved.id);
  assert.equal(manager.current.name, "First");
  assert.equal(manager.snapshot().layers.length, 1);

  // Startup never loads from the saved projects by itself.
  const app = await readFile(new URL("../js/app.js", import.meta.url), "utf8");
  // The one exception is the way back from Field Mode, which reopens the map this tab just left.
  assert.match(app, /const returned = sharedEmbed \? null : takeReturnMap\(\);/);
  assert.doesNotMatch(app.replace("autosave.reopen(returned)", ""), /reopenLast|loadSaved|autosave\.(?:open|reopen)|projectManager\.(?:list|load)\(/);
});

test("deleting saved projects removes only those, and the open one is not saved again", () => {
  const { data, visit } = setup();
  const { manager } = visit();
  const published = [];
  manager.events = { publish: (topic, detail) => published.push([topic, detail]) };
  const open = manager.save("Open");
  const others = Object.fromEntries(["a", "b", "c"].map((id) => [id, { ...open, id, name: id }]));
  data.set(STORE, JSON.stringify({ [open.id]: open, ...others }));
  published.length = 0;

  assert.deepEqual(manager.deleteSaved(["a", "c", "c", "gone", "toString"]).map((project) => project.name), ["a", "c"]);
  assert.deepEqual(manager.list().map((project) => project.name).sort(), ["Open", "b"]);
  assert.deepEqual(published, [["project:deleted", { ids: ["a", "c"] }]]);

  manager.deleteSaved([open.id]);
  assert.equal(manager.current.name, "Open", "the open project stays on the map");
  assert.equal(manager.isSaved(), false);
  manager.addBookmark({ name: "Here" });
  assert.deepEqual(manager.list().map((project) => project.name), ["b"], "an automatic save does not bring it back");
  assert.deepEqual(manager.deleteSaved(["gone"]), []);
});

test("Delete projects is in the Project menu and always asks first", async () => {
  const html = await readFile(new URL("../index.html", import.meta.url), "utf8");
  const ui = await readFile(new URL("../js/ui.js", import.meta.url), "utf8");
  assert.match(html, /data-action="project-delete">Delete projects…</);
  assert.match(ui, /BULK_DELETE_THRESHOLD = 10;/);
  assert.match(ui, /projects\.length > BULK_DELETE_THRESHOLD/);
  // The only caller is the confirmation dialog's own button.
  assert.equal(ui.match(/deleteSaved\(/g).length, 1);
  const confirmation = ui.slice(ui.indexOf("  #confirmDeleteProjects("), ui.indexOf("  #createProjectDialog("));
  assert.match(confirmation, /label: t\("projects:cancel", \{ defaultValue: "Cancel" \}\)[\s\S]*deleteSaved\(/);
});
