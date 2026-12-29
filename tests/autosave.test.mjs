// Unsaved work is kept in the browser: the last five sessions, a draft beside a saved
// project's own version, and the local files both need.
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { Autosave, COPY_FILE_LIMIT, contentOf, describeChanges, hasWork } from "../js/autosave.js";
import { planAutosave, newestFirst } from "../js/autosave-store.js";
import { EventBus } from "../js/events.js";
import { ProjectManager } from "../js/project.js";
import { filesText, originText, projectMarkup, sessionTitle } from "../js/recent-work.js";

/** The store's rules without IndexedDB. */
class MemoryStore {
  constructor() { this.records = new Map(); this.files = new Map(); this.failCopies = false; }
  async write(record, payloads = new Map()) {
    if (this.failCopies && [...payloads.values()].some(({ blob }) => blob)) throw new Error("QuotaExceededError");
    const plan = planAutosave([...this.records.values()].map((item) => structuredClone(item)), structuredClone(record));
    plan.remove.forEach((id) => this.records.delete(id));
    [...plan.changed, plan.record].forEach((item) => this.records.set(item.id, item));
    for (const key of [...this.files.keys()]) if (!plan.fileKeys.has(key)) this.files.delete(key);
    for (const [key, payload] of payloads) if (!this.files.has(key)) this.files.set(key, { key, blob: null, handle: null, ...payload });
    for (const key of plan.dropCopies) this.files.get(key).blob = null;
    return plan.record;
  }
  async remove(match) {
    for (const item of [...this.records.values()].filter(match)) this.records.delete(item.id);
    const used = new Set([...this.records.values()].flatMap((item) => (item.files || []).map((file) => file.key)));
    for (const key of [...this.files.keys()]) if (!used.has(key)) this.files.delete(key);
  }
  async list() { return [...this.records.values()].map((item) => structuredClone(item)).sort(newestFirst); }
  async get(id) { return structuredClone(this.records.get(id) ?? null); }
  async payloads(keys) { return new Map(keys.filter((key) => this.files.has(key)).map((key) => [key, this.files.get(key)])); }
  kinds(kind) { return [...this.records.values()].filter((item) => item.kind === kind).sort(newestFirst); }
}

const storage = () => { const data = new Map(); return { data, getItem: (key) => data.get(key) ?? null, setItem: (key, value) => data.set(key, String(value)), removeItem: (key) => data.delete(key) }; };

/** One browser: visits share its storage. `visit()` is a page load in the same tab. */
function browser() {
  const store = new MemoryStore();
  const local = storage();
  const session = storage();
  globalThis.localStorage = local;
  let time = Date.parse("2026-12-27T10:00:00Z");
  const visit = ({ href = "https://gismap.online/", tab = session } = {}) => {
    const events = new EventBus();
    let layers = [];
    let view = { center: [0, 0], zoom: 3 };
    let next = 0;
    const add = (layer) => { layers.push({ uid: `u${next}`, id: `i${next}`, visible: true, opacity: 1, ...layer }); next += 1; events.publish("layer:added", { layer: layers.at(-1) }); return layers.at(-1); };
    const assets = new Map();
    const map = {
      switching: false,
      clearOperationalLayers: async () => { layers = []; events.publish("layers:reset"); await null; },
      getDefaultBasemapId: () => "topo-3d", setDefaultBasemap() {}, getBasemapId: () => "topo-3d", setBasemap() {}, getGroundId: () => "world-elevation", setGround() {},
      setVisibility: (uid, on) => { layers.find((layer) => layer.uid === uid).visible = on; }, setOpacity: (uid, value) => { layers.find((layer) => layer.uid === uid).opacity = value; },
      setTitle: (uid, title) => { layers.find((layer) => layer.uid === uid).title = title; },
      getEngineId: () => "maplibre", getViewState: () => view, restoreView: async (value) => { view = value; }, move: (value) => { view = value; },
      getAllLayerConfigs: () => layers.map((layer) => ({ ...layer })), getLocalAsset: (uid) => assets.get(uid) ?? null,
      addService: async (config) => { await null; return add({ url: config.url, title: config.title, sourceType: "geojson" }); },
      addLocalFile: async (file, projectPath) => { await null; const layer = add({ title: file.name, fileName: file.name, projectPath: projectPath || `data/${file.name}`, local: true, url: null }); assets.set(layer.uid, file); return layer; },
    };
    const projects = new ProjectManager(events, map);
    const autosave = new Autosave({ events, projects, map, store, local, session: tab, now: () => time }).arrive({ page: { location: { href } } });
    autosave.schedule = () => {}; // The tests say when.
    autosave.start({ page: {} });
    // Past the first seconds, in which layers may still settle.
    time += 10_000;
    return { events, map, projects, autosave, save: async () => { time += 1000; await autosave.flush(); } };
  };
  return { store, local, session, visit, later: (ms) => { time += ms; } };
}
const service = (name) => ({ url: `https://${name}.test/0`, title: name });
const text = (file) => file.text();

test("a map that is no project is kept as a session, and opens again in a later visit", async () => {
  const { store, local, visit } = browser();
  const first = visit();
  await first.save();
  assert.equal(store.records.size, 0, "a blank map is not kept");
  await first.map.addService(service("Roads"));
  await first.save();
  await first.map.addService(service("Rivers"));
  await first.save();
  assert.equal(store.kinds("session").length, 1, "one map is one session, however often it is kept");
  assert.equal(first.autosave.state, "kept");
  assert.equal(local.data.size, 0, "saved projects are not touched");

  const second = visit();
  const offered = await second.autosave.offer();
  assert.equal(offered.project.layers.length, 2);
  assert.equal(second.map.getAllLayerConfigs().length, 0, "nothing opens until it is asked for");
  await second.autosave.open(offered.id);
  assert.deepEqual(second.map.getAllLayerConfigs().map((layer) => layer.title), ["Roads", "Rivers"]);
  await second.map.addService(service("Lakes"));
  await second.save();
  assert.equal(store.kinds("session").length, 1, "going on with a session updates it");
  assert.equal(store.kinds("session")[0].project.layers.length, 3);
});

test("each finished save gives its time, and one that failed gives none", async () => {
  const { store, visit } = browser();
  const { events, map, projects, autosave, save } = visit();
  const shown = [];
  events.subscribe("autosave:changed", ({ state, savedAt }) => shown.push([state, savedAt]));
  assert.equal(autosave.savedAt, null);
  await map.addService(service("Roads"));
  await save();
  const [first] = store.kinds("session");
  assert.deepEqual(shown.at(-1), ["kept", first.savedAt]);
  assert.ok(shown.slice(0, -1).every(([state, savedAt]) => state === "local" && !savedAt), "not autosaved until it is written");

  await map.addService(service("Rivers"));
  await save();
  const [second] = store.kinds("session");
  assert.ok(second.savedAt > first.savedAt);
  assert.deepEqual(shown.at(-1), ["kept", second.savedAt]);

  const again = visit();
  await again.autosave.open(second.id);
  assert.equal(again.autosave.savedAt, second.savedAt, "a session that was opened has the time it was kept");

  const { write } = store;
  store.write = async () => { throw new Error("QuotaExceededError"); };
  await map.addService(service("Lakes"));
  await save();
  assert.deepEqual(shown.at(-1), ["local", null]);
  store.write = write;
  await save();
  assert.equal(shown.at(-1)[0], "kept", "and it says so when saving works again");

  const project = projects.save("City");
  await autosave.flush();
  assert.deepEqual(shown.at(-1), ["saved", project.updatedAt]);
  await map.addService(service("Parks"));
  await save();
  assert.deepEqual(shown.at(-1), ["changed", store.kinds("draft")[0].savedAt]);
});

test("only the last five sessions stay", async () => {
  const { store, visit } = browser();
  for (const name of ["1", "2", "3", "4", "5", "6", "7"]) {
    const page = visit();
    await page.map.addService(service(name));
    await page.save();
  }
  assert.deepEqual(store.kinds("session").map((item) => item.project.layers[0].title), ["7", "6", "5", "4", "3"]);
});

test("changes to a saved project go into a draft beside it, and saving ends the draft", async () => {
  const { store, visit } = browser();
  const { map, projects, autosave, save } = visit();
  await map.addService(service("Roads"));
  await save();
  const saved = projects.save("City");
  await autosave.flush();
  assert.equal(store.kinds("session").length, 0, "a session that became a project is not listed twice");
  assert.equal(autosave.state, "saved");

  map.move({ center: [9, 9], zoom: 8 });
  await save();
  assert.equal(store.kinds("draft").length, 0, "looking around is not a change");

  await map.addService(service("Rivers"));
  await save();
  assert.equal(autosave.state, "changed");
  const [draft] = store.kinds("draft");
  assert.equal(draft.projectId, saved.id);
  assert.equal(draft.project.layers.length, 2);
  assert.deepEqual(draft.project.view, { center: [9, 9], zoom: 8 }, "the draft has the view too");
  assert.equal(projects.list()[0].layers.length, 1, "the saved version is as it was saved");
  assert.deepEqual(describeChanges(projects.list()[0], draft.project), ["added Rivers"]);

  projects.save();
  await autosave.flush();
  assert.equal(store.kinds("draft").length, 0);
  assert.equal(autosave.state, "saved");
});

test("opening the latest version leaves the saved one alone until the person saves", async () => {
  const { store, visit } = browser();
  const first = visit();
  await first.map.addService(service("Roads"));
  const saved = first.projects.save("City");
  await first.map.addService(service("Rivers"));
  await first.save();

  const second = visit();
  await second.autosave.open(store.kinds("draft")[0].id);
  assert.equal(second.autosave.state, "changed");
  second.projects.addBookmark({ name: "Here" }); // Saves by itself on a project opened from its saved version.
  await second.save();
  assert.equal(second.projects.list()[0].layers.length, 1);
  assert.equal(second.projects.list()[0].bookmarks.length, 0);
  assert.equal(store.kinds("draft").length, 1);
  assert.equal(store.kinds("draft")[0].project.bookmarks.length, 1);

  // Opening the saved version instead, and changing that, keeps the earlier draft.
  const third = visit();
  await third.projects.loadSaved(saved.id);
  await third.map.addService(service("Lakes"));
  await third.save();
  assert.deepEqual(store.kinds("draft").map((item) => item.project.layers.at(-1).title), ["Lakes", "Rivers"]);

  await second.autosave.open(store.kinds("draft")[1].id);
  second.projects.save();
  await second.autosave.flush();
  assert.equal(second.projects.list()[0].layers.length, 2);
  assert.deepEqual(store.kinds("draft").map((item) => item.project.layers.at(-1).title), ["Lakes"]);
});

test("deleting unsaved work leaves the open map as it is, and never calls it saved", async () => {
  const { store, visit } = browser();
  const { map, projects, autosave, save } = visit();
  await map.addService(service("Roads"));
  projects.save("City");
  await map.addService(service("Rivers"));
  await save();
  await autosave.forgetAll();
  await save();
  assert.deepEqual([store.kinds("draft").length, autosave.state, map.getAllLayerConfigs().length], [0, "changed", 2]);
  projects.save();
  assert.equal(autosave.state, "saved");
});

test("changing back removes the draft, and deleting a project removes its drafts and files", async () => {
  const { store, visit } = browser();
  const { map, projects, autosave, save } = visit();
  await map.addLocalFile(new File(["{}"], "a.geojson"));
  const { id } = projects.save("City");
  await autosave.flush();
  assert.equal(store.kinds("files").length, 1);
  const [layer] = map.getAllLayerConfigs();
  map.setOpacity(layer.uid, 0.5);
  await save();
  assert.equal(store.kinds("draft").length, 1);
  map.setOpacity(layer.uid, 1);
  await save();
  assert.equal(store.kinds("draft").length, 0);
  assert.equal(autosave.state, "saved");
  map.setOpacity(layer.uid, 0.5);
  await save();
  projects.deleteSaved([id]);
  await save();
  assert.deepEqual([store.records.size, store.files.size], [0, 0], "deleting is not undone by an autosave");
  await map.addService(service("Roads"));
  await save();
  assert.equal(store.kinds("session").length, 1, "later work on the map is kept again");
});

test("replacing the map keeps the one before it, whole", async () => {
  const { store, visit, later } = browser();
  const { map, projects, autosave } = visit();
  await map.addService(service("Roads"));
  const other = { ...projects.peek(), id: "other", name: "Other", layers: [service("X"), service("Y")] };
  await projects.load(other);
  const [kept] = store.kinds("session");
  assert.deepEqual(kept.project.layers.map((layer) => layer.title), ["Roads"]);
  await autosave.flush();
  assert.equal(store.kinds("session").length, 1, "the map that was only opened is not work");
  await map.addService(service("Z"));
  later(1000);
  await projects.create("Blank");
  assert.deepEqual(store.kinds("session").map((item) => item.project.layers.length), [3, 1]);
});

test("local files come back from their copy, and a spreadsheet keeps the original's name", async () => {
  const { store, visit } = browser();
  const first = visit();
  const file = new File(['{"a":1}'], "sites.geojson", { lastModified: 5 });
  first.autosave.rememberSource(file, { original: "sites.xlsx" });
  await first.map.addLocalFile(file);
  await first.save();
  const [entry] = store.kinds("session")[0].files;
  assert.deepEqual({ ...entry, key: "" }, { path: "data/sites.geojson", key: "", name: "sites.geojson", size: 7, modified: 5, copied: true, linked: false, original: "sites.xlsx" });
  assert.doesNotMatch(JSON.stringify(store.kinds("session")[0].project), /xlsx/, "the project, which can be shared, says nothing of where files came from");

  const second = visit();
  const opened = await second.autosave.open(store.kinds("session")[0].id);
  assert.deepEqual(opened.missingFiles, []);
  const [layer] = second.map.getAllLayerConfigs();
  assert.equal(await text(second.map.getLocalAsset(layer.uid)), '{"a":1}');
  await second.map.addService(service("Roads"));
  await second.save();
  assert.equal(store.files.size, 1, "the copy is not stored twice");
  assert.equal(store.kinds("session")[0].files[0].original, "sites.xlsx");
});

test("a saved project opens with its local files", async () => {
  const { visit } = browser();
  const first = visit();
  await first.map.addLocalFile(new File(["{}"], "a.geojson"));
  const { id } = first.projects.save("City");
  await first.autosave.flush();
  const second = visit();
  const { missingFiles } = await second.projects.loadSaved(id);
  assert.deepEqual(missingFiles, []);
  assert.equal(second.map.getAllLayerConfigs().length, 1);
});

test("a file too large to copy opens through its link, or is asked for by name", async () => {
  const { store, visit } = browser();
  const large = (name) => { const file = new File(["{}"], name); Object.defineProperty(file, "size", { value: COPY_FILE_LIMIT + 1 }); return file; };
  const first = visit();
  const linked = large("linked.geojson");
  let answer = "granted";
  first.autosave.rememberSource(linked, { handle: { queryPermission: async () => "prompt", requestPermission: async () => answer, getFile: async () => large("linked.geojson") } });
  await first.map.addLocalFile(linked);
  await first.map.addLocalFile(large("plain.geojson"));
  const { id } = first.projects.save("City");
  await first.autosave.flush();
  assert.ok([...store.files.values()].every(({ blob }) => blob === null));

  const second = visit();
  assert.deepEqual((await second.projects.loadSaved(id)).missingFiles, ["plain.geojson"]);
  assert.deepEqual(await second.autosave.reattach([new File(["{}"], "other.geojson")]), []);
  assert.deepEqual(await second.autosave.reattach([large("Plain.geojson")]), ["plain.geojson"]);
  assert.deepEqual(second.projects.missingFiles(), []);
  await second.save();
  assert.equal(store.kinds("draft").length, 0, "finding a file is not a change");

  answer = "denied";
  assert.deepEqual((await visit().projects.loadSaved(id)).missingFiles, ["linked.geojson", "plain.geojson"]);
});

test("a saved project's own export opens with its files, and never replaces the saved version by itself", async () => {
  const { store, visit } = browser();
  const first = visit();
  await first.map.addLocalFile(new File(["{}"], "a.geojson"));
  const { id } = first.projects.save("City");
  await first.autosave.flush();
  const file = first.projects.createFile();
  const again = () => new File([file.blob], file.fileName);

  const second = visit();
  const { missingFiles } = await second.projects.importFile(again());
  assert.deepEqual(missingFiles, []);
  second.autosave.openedFrom({ kind: "project", name: "city.gis" });
  await second.save();
  assert.equal(second.autosave.state, "saved", "the same as the saved version");
  assert.equal(store.kinds("files")[0].files.length, 1);
  assert.equal(store.files.size, 1);

  await second.map.addService(service("Roads"));
  second.projects.save();
  await second.autosave.flush();
  const third = visit();
  await third.projects.importFile(again()); // Now an older version than the saved one.
  third.autosave.openedFrom({ kind: "project", name: "city.gis" });
  assert.equal(third.autosave.state, "changed");
  third.projects.addBookmark({ name: "Here" });
  await third.save();
  assert.equal(third.projects.list()[0].layers.length, 2, "the saved version keeps its later layer");
  assert.equal(store.kinds("draft")[0].project.layers.length, 1);
  assert.equal(store.kinds("draft")[0].origin.name, "city.gis");
  assert.equal(store.kinds("files")[0].files.length, 1);
  assert.equal(third.projects.current.id, id);
});

test("a file found again for a session is kept with it", async () => {
  const { store, visit } = browser();
  const { projects, autosave, save, map } = visit();
  await projects.load({ ...projects.peek(), id: "shared", name: "Harbor", layers: [{ title: "a.geojson", fileName: "a.geojson", projectPath: "data/a.geojson", local: true }] });
  autosave.openedFrom({ kind: "project", name: "harbor.gis" });
  await save();
  assert.deepEqual(store.kinds("session")[0].files, []);
  await autosave.reattach([new File(["{}"], "a.geojson")]);
  await save();
  assert.equal(map.getAllLayerConfigs().length, 1);
  assert.equal(store.kinds("session")[0].files[0].copied, true);
});

test("without room for copies the map itself is still kept", async () => {
  const { store, visit } = browser();
  store.failCopies = true;
  const { map, autosave, save } = visit();
  await map.addLocalFile(new File(["{}"], "a.geojson"));
  await save();
  assert.equal(autosave.state, "kept");
  assert.equal(store.kinds("session")[0].files[0].copied, false);
});

test("a map opened from a Smart image or a QR card is kept with where it came from", async () => {
  const { store, session, visit } = browser();
  const first = visit();
  await first.projects.load({ ...first.projects.peek(), id: "shared", name: "Harbor", layers: [service("Piers")] });
  first.autosave.openedFrom({ kind: "smart-image", name: "harbor.png" });
  await first.save();
  assert.equal(originText(store.kinds("session")[0].origin), "Opened from the Smart image harbor.png");

  const link = "https://gismap.online/#map=abc";
  first.autosave.openingLink({ name: "card.jpg", link });
  const second = visit({ href: link });
  await second.map.addService(service("Docks"));
  await second.save();
  assert.equal(originText(store.kinds("session")[0].origin), "Opened from the QR code in card.jpg");
  assert.equal(store.kinds("session")[0].origin.link, link);
  assert.equal(session.getItem("gismap-online:opened-from"), null, "used once");
});

test("after a reload the tab's own map is offered, also when the address opened another", async () => {
  const { visit } = browser();
  const first = visit();
  await first.map.addService(service("Mine"));
  await first.save();
  const other = visit({ tab: storage() });
  await other.map.addService(service("Other tab"));
  await other.save();
  const reloaded = visit();
  await reloaded.map.addService(service("From the address"));
  assert.equal((await reloaded.autosave.offer()).project.layers[0].title, "Mine");
  const fresh = visit({ tab: storage() });
  await fresh.map.addService(service("From an address"));
  assert.equal(await fresh.autosave.offer(), null, "a new tab with a map of its own is left in peace");
});

test("two tabs with the same session do not overwrite each other", async () => {
  const { store, visit } = browser();
  const first = visit();
  await first.map.addService(service("Roads"));
  await first.save();
  const { id } = store.kinds("session")[0];
  const second = visit({ tab: storage() });
  await second.autosave.open(id);
  await second.map.addService(service("A"));
  await second.save();
  await first.map.addService(service("B"));
  await first.save();
  assert.deepEqual(store.kinds("session").map((item) => item.project.layers.at(-1).title).sort(), ["A", "B"]);
});

test("a save while an autosave is being written leaves no draft behind", async () => {
  const { store, visit } = browser();
  const { map, projects, autosave } = visit();
  await map.addService(service("Roads"));
  projects.save("City");
  await map.addService(service("Rivers"));
  void autosave.flush();
  projects.save();
  await autosave.flush();
  assert.equal(store.kinds("draft").length, 0);
});

test("nothing is kept when it is turned off, while an engine changes, or during a presentation", async () => {
  const { store, visit } = browser();
  const { map, autosave, save } = visit();
  await map.addService(service("Roads"));
  autosave.setEnabled(false);
  await save();
  autosave.setEnabled(true);
  map.switching = true;
  await save();
  map.switching = false;
  autosave.busy = () => true;
  await save();
  assert.equal(store.records.size, 0);
  autosave.busy = () => false;
  await save();
  assert.equal(store.records.size, 1);
});

test("looking at the map for an autosave does not replace the open project", () => {
  const { projects } = browser().visit();
  const { current } = projects;
  projects.peek();
  assert.equal(projects.current, current);
});

test("copies past the limit go from the oldest records first", () => {
  const record = (id, savedAt, size) => ({ id, kind: "files", projectId: id, savedAt, revision: 1, files: [{ key: `k${id}`, size, copied: true, linked: false }] });
  const plan = planAutosave([record("old", "2026-01-01", 60), record("mid", "2026-01-02", 60)], record("new", "2026-01-03", 60), { copyBytes: 130 });
  assert.deepEqual([...plan.dropCopies], ["kold"]);
  assert.deepEqual(plan.changed.map((item) => [item.id, item.files[0].copied]), [["old", false]]);
  assert.equal(plan.fileKeys.size, 3);
});

test("a service's own style and the view are not changes", () => {
  const project = { id: "a", updatedAt: "1", view: { zoom: 1 }, layers: [{ uid: "u1", title: "A", styled: false, renderer: null }] };
  assert.equal(contentOf(project), contentOf({ ...project, updatedAt: "2", view: { zoom: 9 }, layers: [{ uid: "u7", title: "A", styled: false, renderer: { type: "simple" } }] }));
  assert.notEqual(contentOf(project), contentOf({ ...project, layers: [{ ...project.layers[0], styled: true, renderer: { type: "simple" } }] }));
  assert.equal(hasWork({ layers: [], presentation: { skin: "dark" } }), false);
  assert.equal(hasWork({ layers: [], drawings: [{}] }), true);
});

test("the list says which version is saved, how the other differs, and what its files need", () => {
  const saved = { id: "p", name: "City <b>", updatedAt: "2026-12-27T10:00:00Z", basemap: "topo", layers: [{ url: "a", title: "Roads", opacity: 1 }] };
  const draft = { id: "d", kind: "draft", savedAt: "2026-12-27T11:00:00Z", project: { ...saved, basemap: "dark", layers: [{ url: "a", title: "Roads", opacity: 0.5 }] } };
  const markup = projectMarkup(saved, { drafts: [draft] });
  assert.match(markup, /Latest version <em>Not saved<\/em>[\s\S]*Different from the saved version: changed Roads; basemap[\s\S]*Saved version/);
  assert.doesNotMatch(markup, /<b>/);
  assert.match(projectMarkup(saved, { drafts: [{ ...draft, savedAt: "2026-12-27T09:00:00Z" }] }), /Older version/);
  assert.doesNotMatch(projectMarkup(saved), /Not saved/);
  assert.equal(filesText([{ name: "a", copied: true }, { name: "b", linked: true }, { name: "c" }]), "Local files kept in this browser: a; opened from your disk: b; you will be asked to choose: c");
  assert.equal(sessionTitle({ name: "Untitled project", project: { layers: [{ title: "A" }, { title: "B" }, { title: "C" }] } }), "A, B and 1 more");
});

test("the app keeps nothing for embedded maps and opens nothing by itself", async () => {
  const app = await readFile(new URL("../js/app.js", import.meta.url), "utf8");
  assert.match(app, /const autosave = sharedEmbed \? null : new Autosave\(/);
  assert.doesNotMatch(app, /autosave\.open\(/);
});
