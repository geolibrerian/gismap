// Keeps the map as it is now, so that closing the tab loses nothing: a map that is not a
// project becomes one of the recent sessions, and a saved project with later changes gets a
// draft beside its saved version. Nothing opens by itself; recent-work.js offers it.
//
// A web page is never told where a file is on the disk. For each local file this keeps its
// name, size and date, a link to it where the browser gives one (Chromium), and a copy when it
// is not too large. Analysis results and converted spreadsheets have no file at all, only a copy.
import { AutosaveStore, newestFirst } from "./autosave-store.js?v=0.116.0-autosave";
import { t } from "./i18n/index.js?v=0.131.0-discover-language";

const SETTING = "gismap-online:autosave";
const TAB_NOTE = "gismap-online:autosave-tab";
const LINK_NOTE = "gismap-online:opened-from";
/** Larger files are found again through their link, or by asking for them. */
export const COPY_FILE_LIMIT = 64 * 1024 * 1024;
const WAIT_MS = 1500;
/** Layers go on settling after they load; until this passes, or a person does something, that is not a change. */
const SETTLE_MS = 5000;
const OFFER_DAYS = 14;
const CHANGE_EVENTS = [
  "layer:added", "layer:removed", "layer:changed", "layers:reset", "map:basemap-changed", "map:ground-changed", "map:underground-changed", "view:stationary",
  "draw:complete", "draw:style-changed", "labels:changed", "bookmarks:changed", "presentation:changed", "application:changed", "charts:changed", "catalog:changed",
  "notes:changed", "map-notes:changed", "note-relationships:changed", "mobile:workflow-changed", "engine:changed",
];

const newId = () => globalThis.crypto?.randomUUID?.() ?? `autosave-${Date.now()}-${Math.random().toString(36).slice(2)}`;
const storageOf = (name) => { try { return globalThis[name] ?? null; } catch { return null; } };
const readNote = (storage, key) => { try { return JSON.parse(storage?.getItem(key) ?? "null"); } catch { return null; } };
const writeNote = (storage, key, value) => { try { if (value) storage?.setItem(key, JSON.stringify(value)); else storage?.removeItem(key); } catch { /* Storage is blocked or full. */ } };

/** The parts of a project that a person changes. The view is not one: looking around is not an edit. */
export function contentOf({ id, createdAt, updatedAt, view, connections, ...project }) {
  // Service layers learn their own style as they load; only a style set here counts.
  const layers = (project.layers || []).map(({ id: _id, uid, renderer, wfsName, elevationInfo, ...layer }) => ({ ...layer, renderer: layer.styled ? renderer : null }));
  return JSON.stringify({ ...project, layers });
}

/** Which layers there are, apart from how they look. */
const sourcesOf = (project) => JSON.stringify((project.layers || []).map((layer) => [layer.url || layer.fileName || layer.title, layer.collectionKey]));

/** Whether there is work to keep. A blank map with another basemap or skin is not. */
export function hasWork(project) {
  const presentation = project.presentation || {};
  return ["layers", "drawings", "textBoxes", "notes", "mapNotes", "bookmarks", "charts", "layerStyles"].some((key) => project[key]?.length)
    || Boolean(presentation.chapters?.length || presentation.briefing?.slides?.length || presentation.cinematicClips?.length || presentation.cinematic || project.application);
}

const LAYER_SETTINGS = ["visible", "opacity", "definitionExpression", "rendererSpec", "spatialChart", "animatedEffect", "view3d", "scene3d", "subsurface", "refreshInterval"];
const same = (left, right) => JSON.stringify(left ?? null) === JSON.stringify(right ?? null);

/** How the latest version differs from the saved one, in a few words each. */
export function describeChanges(saved, latest) {
  const changes = differences(saved, latest);
  return changes.length ? changes : [t("saved:change.settings", { defaultValue: "small changes to settings" })];
}

function differences(saved, latest) {
  const changes = [];
  const names = (layers) => { const titles = layers.map((layer) => layer.title || layer.fileName || t("saved:change.aLayer", { defaultValue: "a layer" })); return titles.length > 3 ? t("saved:andMore", { defaultValue: "{{names}} and {{rest}} more", names: titles.slice(0, 2).join(", "), rest: titles.length - 2 }) : titles.join(", "); };
  const source = (layer) => [layer.url || layer.fileName, layer.collectionKey, layer.sourceLayer].filter(Boolean).join("|") || layer.title;
  const left = [...(saved.layers || [])];
  const pairs = [];
  const added = (latest.layers || []).filter((layer) => {
    const index = left.findIndex((item) => source(item) === source(layer));
    if (index < 0) return true;
    pairs.push([left.splice(index, 1)[0], layer]);
    return false;
  });
  if (saved.name !== latest.name) changes.push(t("saved:change.name", { defaultValue: "name was “{{name}}”", name: saved.name }));
  if (added.length) changes.push(t("saved:change.added", { defaultValue: "added {{names}}", names: names(added) }));
  if (left.length) changes.push(t("saved:change.removed", { defaultValue: "removed {{names}}", names: names(left) }));
  const styled = pairs.filter(([before, after]) => LAYER_SETTINGS.some((key) => !same(before[key], after[key])) || (before.title || "") !== (after.title || "") || (after.styled && !same(before.renderer, after.renderer)));
  if (styled.length) changes.push(t("saved:change.changed", { defaultValue: "changed {{names}}", names: names(styled.map(([, after]) => after)) }));
  else if (!added.length && !left.length && pairs.some(([before], index) => source(before) !== source(saved.layers[index]))) changes.push(t("saved:change.order", { defaultValue: "layer order" }));
  for (const [key, label] of [["basemap", t("saved:change.basemap", { defaultValue: "basemap" })], ["drawings", t("saved:change.drawings", { defaultValue: "drawings" })], ["textBoxes", t("saved:change.textBoxes", { defaultValue: "text boxes" })], ["bookmarks", t("saved:change.bookmarks", { defaultValue: "bookmarks" })], ["charts", t("saved:change.charts", { defaultValue: "charts" })]]) {
    if (!same(saved[key]?.length === 0 ? null : saved[key], latest[key]?.length === 0 ? null : latest[key])) changes.push(label);
  }
  if (["notes", "mapNotes"].some((key) => !same(saved[key] ?? [], latest[key] ?? []))) changes.push(t("saved:change.notes", { defaultValue: "notes" }));
  if ((saved.presentation?.skin || "") !== (latest.presentation?.skin || "")) changes.push(t("saved:change.skin", { defaultValue: "skin" }));
  if (!same(saved.presentation?.briefing, latest.presentation?.briefing)) changes.push(t("saved:change.briefing", { defaultValue: "briefing slides" }));
  if (!same(saved.presentation?.chapters, latest.presentation?.chapters)) changes.push(t("saved:change.tour", { defaultValue: "tour" }));
  return changes;
}

export class Autosave {
  constructor({ events, projects, map, store = new AutosaveStore(), local = storageOf("localStorage"), session = storageOf("sessionStorage"), busy = () => false, now = () => Date.now(), wait = WAIT_MS } = {}) {
    Object.assign(this, { events, projects, map, store, local, session, busy, now, wait });
    this.run = null; // The map that is open: which record it has, and what it looked like when that was written.
    this.opening = null;
    this.started = false;
    this.suspended = false;
    this.pending = Promise.resolve();
    this.keys = new WeakMap(); // File → its key in the store.
    this.sources = new WeakMap(); // File → { handle, original }: where it came from.
    this.lastError = null;
    projects.autosave = this;
    events.subscribe("project:loaded", () => { if (this.started || this.opening) this.#begin(this.opening || {}); });
    events.subscribe("project:saved", () => this.#saved());
    events.subscribe("project:deleted", ({ ids }) => this.#deleted(ids));
    for (const topic of CHANGE_EVENTS) events.subscribe(topic, () => this.schedule());
  }

  get enabled() { return this.local?.getItem?.(SETTING) !== "off"; }
  setEnabled(on) {
    try { if (on) this.local?.removeItem(SETTING); else this.local?.setItem(SETTING, "off"); } catch { /* For this visit only. */ }
    if (on) this.schedule();
  }

  /** Once the address's own map has loaded. From here on, changes are kept. */
  start({ page = globalThis } = {}) {
    if (this.started) return;
    this.started = true;
    if (!this.run) this.#begin({});
    if (this.link) { this.run.origin = this.link; this.schedule(); }
    // Not everything announces itself (a drawing dragged, a text box typed in), so any finished gesture has a look too.
    const touched = () => { if (this.run) this.run.touched = true; };
    for (const type of ["pointerdown", "keydown", "drop"]) page.document?.addEventListener(type, touched, true);
    for (const type of ["pointerup", "keyup", "change"]) page.document?.addEventListener(type, () => this.schedule(), true);
    page.document?.addEventListener("visibilitychange", () => { if (page.document.visibilityState === "hidden") void this.flush(); });
    page.addEventListener?.("pagehide", () => void this.flush());
  }

  /** `record`: the stored one this map was opened from. `files`: file entries of layers that may still be missing. `unsaved`: it differs from its saved version already. */
  #begin({ record = null, files = [], origin = null, unsaved = false, diverged = unsaved } = {}) {
    clearTimeout(this.timer);
    this.opening = null;
    this.suspended = false;
    const project = this.projects.peek();
    const content = contentOf(project);
    // `clean` is what needs no saving. A map opened from a session or draft has no such state: it is still unsaved.
    // `slot` is the record it writes to; a save gives it a new one, and writes under way keep the old.
    this.run = { slot: { id: record?.id ?? newId(), revision: record?.revision ?? 0 }, stored: Boolean(record), keptAt: record?.savedAt ?? null, clean: record || unsaved ? null : content, content, sources: sourcesOf(project), view: JSON.stringify(project.view), settled: this.now() + SETTLE_MS, touched: false, origin: record?.origin ?? origin, files: record?.files ?? files, filesWritten: null, diverged };
    this.#note();
    this.#announce();
  }

  /** The open map is about to be replaced: keep it, then ignore the half-loaded one. */
  async leave() {
    await this.flush();
    this.suspended = true;
  }

  /** After a load that failed halfway: what is on the map now is a map of its own. */
  settle() { if (this.suspended) this.#begin({}); }

  schedule() {
    if (!this.started || this.suspended) return;
    clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.flush(), this.wait);
  }

  /** Keeps the map as it is at this moment. Resolves when it is stored. */
  flush() {
    clearTimeout(this.timer);
    let change = null;
    try { change = this.#capture(); } catch (error) { this.#failed(error); }
    if (change) this.pending = this.pending.then(change).catch((error) => this.#failed(error));
    return this.pending;
  }

  /** The write that is due, or null. The map is read here and now; only the writing waits. */
  #capture() {
    const run = this.run;
    if (!this.started || !run || this.suspended || !this.enabled || this.map.switching || this.busy()) return null;
    const project = this.projects.peek();
    const content = contentOf(project);
    const view = JSON.stringify(project.view);
    // Work that is unsaved already is written whatever changed it.
    if (run.clean !== null && !run.stored && !run.touched && this.now() < run.settled && sourcesOf(project) === run.sources) {
      Object.assign(run, { clean: content, content, view });
      if (!run.origin) { this.schedule(); return null; }
    }
    const saved = this.projects.isSaved();
    if (!saved && !hasWork(project)) return null;
    if (content === run.clean) {
      if (saved && run.stored) { run.stored = false; const { slot } = run; this.#note(); this.#announce(); return () => this.store.remove((item) => item.id === slot.id); } // Changed back.
      if (saved || (!run.stored && !run.origin)) return null;
    }
    if (run.stored && content === run.content && view === run.view) return null;
    Object.assign(run, { stored: true, content, view });
    const { files, payloads } = this.#files(run);
    const { slot } = run;
    const record = { kind: saved ? "draft" : "session", projectId: project.id, name: project.name, savedAt: new Date(this.now()).toISOString(), project, origin: run.origin, files };
    this.#note();
    this.#announce();
    return async () => {
      try {
        const { id, revision } = await this.#write({ ...record, ...slot }, payloads);
        Object.assign(slot, { id, revision });
        this.lastError = null;
        if (run === this.run && slot === run.slot) { run.keptAt = record.savedAt; this.#note(); this.#announce(); }
      } catch (error) { run.content = null; throw error; }
      this.events.publish("autosave:written", { kind: record.kind });
    };
  }

  /** Without room for the copies, the map itself is still kept. */
  async #write(record, payloads) {
    try { return await this.store.write(record, payloads); } catch (error) {
      if (!record.files.some((file) => file.copied)) throw error;
      const files = record.files.map((file) => ({ ...file, copied: false }));
      return this.store.write({ ...record, files }, new Map([...payloads].map(([key, { handle }]) => [key, { handle }])));
    }
  }

  /** The local files of the layers on the map, and those of layers that are still missing theirs. */
  #files(run) {
    const files = new Map();
    const payloads = new Map();
    for (const layer of this.map.getAllLayerConfigs()) {
      const file = layer.projectPath && this.map.getLocalAsset(layer.uid);
      if (!file || files.has(layer.projectPath)) continue;
      if (!this.keys.has(file)) this.keys.set(file, newId());
      const { handle = null, original = null } = this.sources.get(file) || {};
      const copied = file.size <= COPY_FILE_LIMIT;
      const key = this.keys.get(file);
      files.set(layer.projectPath, { path: layer.projectPath, key, name: layer.fileName || file.name, size: file.size, modified: file.lastModified || null, copied, linked: Boolean(handle), original });
      payloads.set(key, { blob: copied ? file : null, handle });
    }
    const missing = new Set((this.projects.unrestoredLayers || []).map(({ layer }) => layer.projectPath));
    for (const file of run.files) if (missing.has(file.path) && !files.has(file.path)) files.set(file.path, file);
    return { files: [...files.values()], payloads };
  }

  /** Remembers where a file came from: a handle that can open it again, or the original it was converted from. */
  rememberSource(file, source) { if (file) this.sources.set(file, { ...this.sources.get(file), ...source }); }

  /** The open map came from this file: { kind: "project" | "package" | "smart-image", name }. */
  openedFrom(origin) {
    if (!this.run) return;
    this.run.origin = { ...origin, at: new Date(this.now()).toISOString() };
    if (this.projects.isSaved() && this.run.clean !== null && !this.run.stored) { this.#saved(); return; }
    if (this.run.stored) this.run.content = null; // Nothing on the map changed, but its record should say this.
    this.schedule();
  }

  /** A QR code's link is about to open in this tab, as a new page. */
  openingLink(origin) { writeNote(this.session, LINK_NOTE, { ...origin, kind: "qr", at: new Date(this.now()).toISOString() }); }

  /** The saved version now holds everything, so the unsaved copy of this map is done with. */
  #saved() {
    const run = this.run;
    if (!run || this.suspended) return;
    clearTimeout(this.timer);
    const project = this.projects.peek();
    const { slot, stored } = run;
    const { files, payloads } = this.#files(run);
    const fileRecord = { id: `files:${project.id}`, kind: "files", projectId: project.id, savedAt: new Date(this.now()).toISOString(), origin: run.origin, files };
    const signature = JSON.stringify([project.id, files, run.origin]);
    const filesChanged = run.filesWritten !== signature && this.enabled;
    Object.assign(run, { slot: { id: newId(), revision: 0 }, stored: false, keptAt: null, diverged: false, clean: contentOf(project), content: contentOf(project), view: JSON.stringify(project.view), filesWritten: signature });
    this.#note();
    this.#announce();
    if (!stored && !filesChanged) return;
    this.pending = this.pending.then(async () => {
      if (filesChanged && (files.length || run.origin)) await this.#write(fileRecord, payloads);
      else if (filesChanged) await this.store.remove((item) => item.id === fileRecord.id);
      if (stored) await this.store.remove((item) => item.id === slot.id);
    }).catch((error) => { run.filesWritten = null; this.#failed(error); });
  }

  #deleted(ids) {
    this.pending = this.pending.then(() => this.store.remove((item) => item.kind !== "session" && ids.includes(item.projectId))).catch((error) => this.#failed(error));
    // Deleting the open project must not bring it back as a session; a later change makes one.
    if (this.run && ids.includes(this.projects.current.id)) this.#begin({});
  }

  #failed(error) {
    this.lastError = error;
    console.warn("[GISMap Online] The map could not be autosaved.", error);
    this.#announce();
  }

  /** Which record this tab's map has, for the page that follows (a reload, or the way back from Field Mode). */
  #note() { writeNote(this.session, TAB_NOTE, this.run?.stored ? { id: this.run.slot.id, projectId: this.projects.current.id } : null); }

  /** "saved", "changed" (a saved project with later changes), "kept" (a session) or "local". */
  get state() {
    const stored = Boolean(this.run?.stored);
    if (this.projects.isSaved()) return stored || this.run?.diverged ? "changed" : "saved";
    return stored && this.run.keptAt && !this.lastError ? "kept" : "local";
  }
  /** When the map was last written, as an ISO time: the saved version, or the autosaved one when that is later. Null when it was not. */
  get savedAt() {
    const { state } = this;
    if (state === "saved") return this.projects.list().find(({ id }) => id === this.projects.current.id)?.updatedAt ?? null;
    return state === "local" ? null : this.run?.keptAt ?? null;
  }
  /** The record of the open map, when it has one. */
  get openRecordId() { return this.run?.stored ? this.run.slot.id : null; }
  #announce() { this.events.publish("autosave:changed", { state: this.state, savedAt: this.savedAt }); }

  // --- Opening again ---

  /** { sessions, drafts }, newest first. */
  async recent() {
    await this.flush();
    const records = await this.store.list();
    return { sessions: records.filter(({ kind }) => kind === "session"), drafts: records.filter(({ kind }) => kind === "draft"), files: records.filter(({ kind }) => kind === "files") };
  }

  /** Work to offer when the app starts: what this tab had before a reload, or on an empty map the newest. */
  async offer() {
    if (!this.enabled || !this.started) return null;
    const records = (await this.store.list()).filter((item) => item.kind !== "files" && item.id !== this.run?.slot.id);
    const before = records.find((item) => item.id === this.previous?.id);
    if (before) return before;
    if (hasWork(this.projects.peek())) return null;
    return records.sort(newestFirst).find((item) => this.now() - Date.parse(item.savedAt) < OFFER_DAYS * 86_400_000) ?? null;
  }

  /** Call before anything opens in this tab: reads what the page before this one left. */
  arrive({ page = globalThis } = {}) {
    this.previous = readNote(this.session, TAB_NOTE);
    const link = readNote(this.session, LINK_NOTE);
    writeNote(this.session, LINK_NOTE, null);
    this.link = link?.link && link.link === page.location?.href ? link : null; // A QR code in a picture opened this page.
    return this;
  }

  async open(id) {
    await this.flush();
    const record = await this.store.get(id);
    if (!record?.project) throw new Error("That autosaved map is no longer in this browser.");
    return this.#load(record.project, { record }, { holdSaves: record.kind === "draft" });
  }

  /** The map this tab left for Field Mode, with the files its layers need. */
  async reopen(project) {
    const record = this.previous ? await this.store.get(this.previous.id).catch(() => null) : null;
    if (record?.projectId === project.id) return this.#load(project, { record }, { holdSaves: record.kind === "draft" });
    return this.openSaved(project);
  }

  /** A saved project, with the local files that were on it when it was saved. */
  async openSaved(project) {
    let record = null;
    try { record = await this.store.get(`files:${project.id}`); } catch (error) { this.#failed(error); }
    return this.#load(project, { files: record?.files, origin: record?.origin });
  }

  /**
   * A project from a file. When it is one this browser has (an export opened again), its local files are
   * here too, and a file that differs from the saved version is unsaved work: it never replaces that version by itself.
   */
  async openImported(project, packageFiles = new Map()) {
    const saved = this.projects.list().find((item) => item.id === project.id);
    const unsaved = Boolean(saved) && differences(saved, project).length > 0;
    const files = new Map();
    try {
      for (const record of await this.store.list()) {
        if (record.projectId === project.id) for (const file of record.files || []) if (!files.has(file.path)) files.set(file.path, file);
      }
    } catch (error) { this.#failed(error); }
    return this.#load(project, { files: [...files.values()].filter((file) => !packageFiles.has(file.path)), unsaved }, { holdSaves: unsaved }, packageFiles);
  }

  async #load(project, opening, options, packageFiles = new Map()) {
    let files = new Map();
    try { files = await this.#openFiles(opening.record?.files || opening.files || []); } catch (error) { this.#failed(error); }
    this.opening = opening;
    try { return await this.projects.load(project, new Map([...files, ...packageFiles]), options); } finally { this.opening = null; }
  }

  async #openFiles(entries) {
    const opened = new Map();
    if (!entries.length) return opened;
    const payloads = await this.store.payloads(entries.map((entry) => entry.key));
    for (const entry of entries) {
      const { blob, handle } = payloads.get(entry.key) || {};
      const file = blob ? new File([blob], entry.name, { type: blob.type, lastModified: entry.modified ?? undefined }) : await openHandle(handle);
      if (!file) continue;
      // A copy is the stored file; one read from the disk may have changed since, so it is kept anew.
      if (blob) this.keys.set(file, entry.key);
      this.sources.set(file, { handle: handle ?? null, original: entry.original ?? null });
      opened.set(entry.path, file);
    }
    return opened;
  }

  /** Gives layers their missing files back. That is no change to a saved project, so it makes no draft. */
  async reattach(files) {
    await this.flush();
    const clean = this.projects.isSaved() && !this.run?.stored;
    const found = await this.projects.reattach(files);
    if (!found.length || !this.run) return found;
    if (clean) this.#saved();
    else { this.run.content = null; this.schedule(); } // The map looks the same, but its record needs the files.
    return found;
  }

  async forget(id) {
    if (this.openRecordId === id) this.#begin({ diverged: true });
    await this.pending;
    await this.store.remove((item) => item.id === id);
  }

  /** Removes every session and draft. Saved projects keep their files. */
  async forgetAll() {
    if (this.run?.stored) this.#begin({ diverged: true }); // The map stays open, still unsaved.
    await this.pending;
    await this.store.remove((item) => item.kind !== "files");
  }
}

/** Reads a linked file. The browser may ask first; no, or a file that has moved, gives null. */
async function openHandle(handle) {
  if (!handle) return null;
  try {
    const allowed = await handle.queryPermission?.({ mode: "read" }) ?? "granted";
    if (allowed !== "granted" && await handle.requestPermission({ mode: "read" }) !== "granted") return null;
    return await handle.getFile();
  } catch { return null; }
}
