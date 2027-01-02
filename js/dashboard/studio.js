// Dashboard Studio: the editing workspace (spec §5). Loaded on demand from
// GISMap Online's Project and Modes menus. Everything the toolbar, panels and
// canvas do goes through the DashboardSession command dispatcher, so the
// editor, templates and agents share one validated path.
import { DashboardSession, DASHBOARD_COMMANDS, resolveLayer, widgetNeedsSetup, widgetWaitsForData } from "./commands.js?v=0.131.0-discover-language";
import { DashboardData } from "./data.js?v=0.131.0-discover-language";
import { DashboardRenderer, escapeHtml } from "./renderer.js?v=0.131.0-discover-language";
import { DASHBOARD_FILE_EXTENSION, parseDashboard, THEMES } from "./schema.js?v=0.131.0-discover-language";
import { DashboardLibrary } from "./storage.js?v=0.4.0-styles";
import { BUILT_IN_TEMPLATES } from "./templates.js?v=0.4.0-styles";
import { packDashboard, unpackDashboard } from "./share.js?v=0.131.0-discover-language";
import { hasIcon, icon } from "./icons.js?v=0.4.0-styles";
import { createWidgetRegistry } from "./widgets.js?v=0.4.0-styles";
import { widgetFilterLabel } from "./filters.js?v=0.131.0-discover-language";
import { COLOR_ROLES, COLOR_VAR, EFFECTS, FONT_ROLES, FONTS, fontsHref, LOOKS, styleWarnings } from "./theme.js?v=0.4.0-styles";
import { createFilterBuilder } from "../filter-builder.js?v=0.131.0-discover-language";
import { brandName } from "../brand.js";
import { BASEMAPS } from "../basemap-catalog.js?v=0.121.0-skin-name";
import { STORY_TYPES, bookmarkFromView, findStoryLayer, goToStop, mapSnapshot, projectStories, restoreMapSnapshot } from "./story.js?v=0.4.0-styles";

const BASEMAP_IDS = new Set(BASEMAPS.map(({ id }) => id));
/** Project events after which story widgets re-read bookmarks, the tour and the briefing. */
const STORY_EVENTS = ["bookmarks:changed", "presentation:changed", "project:loaded"];

/** Changes to the map's layers that the Data tab and widgets follow. */
const LAYER_EVENTS = ["layer:added", "layer:changed", "layer:removed", "layers:reset"];
/** The map's own add-data menus, as in its Layers panel: [GISMap menu action, label]. */
const ADD_DATA = [["data-arcgis", "ArcGIS service"], ["data-geojson", "Geo URL"], ["data-file", "Local file"], ["data-popular", "Try an example"]];

/**
 * Commands the open studio adds to the session's: they act on the live map and
 * project rather than the dashboard document, so they have no undo step.
 */
const s = (description, properties = {}, required = []) => ({ description, input: { type: "object", properties, required, additionalProperties: false } });
export const STUDIO_COMMANDS = Object.freeze({
  "dashboard.goToStop": s("Show one place from a Bookmarks, Tour or Briefing widget: the map moves there (and a briefing slide selects its feature). Give stopId or index (0-based).", { widgetId: { type: "string" }, stopId: { type: "string" }, index: { type: "integer" } }, ["widgetId"]),
  "dashboard.saveBookmark": s("Save the map's current view as a bookmark of the GISMap project. Bookmarks widgets show it.", { name: { type: "string" } }),
});

const THEME_LABELS = { gismap: "GISMap", light: "Light", dark: "Dark", "high-contrast": "High contrast" };
let open = null;

/** A widget type's icon; a type from elsewhere falls back to its registered symbol. */
const typeIcon = (entry, type) => hasIcon(type) ? icon(type) : `<span class="dash-icon" aria-hidden="true">${escapeHtml(entry?.icon || "?")}</span>`;

/**
 * A template's layout as a small picture, drawn from its own grid cells. Its map
 * cell shows `shot`, a picture of the current map, once there is one.
 */
function templateThumb(template, shot = null) {
  const rows = Math.max(8, ...template.widgets.map(({ cell }) => cell.y + cell.h));
  const cells = template.widgets.map(({ type, cell }) => {
    const box = `x="${cell.x * 10 + 1}" y="${(cell.y * 64 / rows + 1).toFixed(1)}" width="${cell.w * 10 - 2}" height="${(cell.h * 64 / rows - 2).toFixed(1)}"`;
    const kind = type === "map" ? "is-map" : /chart/.test(type) ? "is-chart" : "";
    return `<rect class="${kind}" ${box} rx="1.5"/>${type === "map" ? `<image data-map-shot ${box} preserveAspectRatio="xMidYMid slice"${shot ? ` href="${shot}"` : ""}/>` : ""}`;
  }).join("");
  return `<svg class="dash-thumb" viewBox="0 0 120 64" aria-hidden="true" focusable="false">${cells || '<rect class="is-blank" x="1" y="1" width="118" height="62" rx="2"/>'}</svg>`;
}

/** The live map's layers as plain data for the session and data manager. */
function mapLayers(mapController) {
  if (!mapController?.isReady?.()) return [];
  return mapController.getLayers().map((handle) => {
    const config = mapController.getLayerConfig(handle) || {};
    return { uid: handle.uid, title: handle.title || config.title || "Layer", url: config.url || null, fileName: config.fileName || null, serviceLayerId: config.layerId ?? null, queryable: Boolean(handle.queryable), fields: (handle.fields || []).map(({ name, alias, type }) => ({ name, alias, type })), objectIdField: handle.objectIdField || null, filterable: Boolean(handle.filterable), where: handle.where || null };
  });
}

/** Moves the live map into a dashboard widget, and back. */
export function createMapHost(documentRef, mapController) {
  let home = null;
  const resize = () => requestAnimationFrame(() => mapController.resize?.());
  return {
    attach(element) {
      const map = home?.map || documentRef.querySelector("#viewDiv");
      if (!map) throw new Error("The map isn't available.");
      if (!home) home = { map, parent: map.parentElement, next: map.nextSibling };
      element.append(map);
      resize();
    },
    detach() {
      // Held, not looked up: behind "Your dashboards" the editor, map and all, is out of the document.
      if (home) home.parent.insertBefore(home.map, home.next);
      home = null;
      resize();
    },
  };
}

/**
 * Opens Dashboard Studio. `intent`: "start" (choose how to begin), "from-map",
 * "templates", "library", "import" or "shared" (a dashboard link: `shared` is its packed
 * dashboard and layers). `share(parts)` shows the link and QR code. `addData(action)` opens one of GISMap Online's add-data
 * menus. `editLayerFilter(uid)` opens the map's filter dialog for a layer.
 * Returns the studio, or the one already open.
 */
export async function openDashboardStudio({ mapController, projectManager, events, documentRef = document, intent = "start", addData = null, share = null, shared = null, editLayerFilter = null } = {}) {
  if (open) { open.focus(intent); return open; }
  open = new DashboardStudio({ mapController, projectManager, events, documentRef, addData, share, editLayerFilter });
  await open.start(intent, shared);
  return open;
}

export function dashboardStudioOpen() { return open; }

class DashboardStudio {
  #autosave = null;
  #toastTimer = null;
  #unsubscribe = null;
  #keydown = null;
  #storySubscriptions = [];
  #storySync = null;
  #layerSubscriptions = [];
  #layerSync = null;
  #layerState = "";
  #newLayers = new Set();
  #narrow = null;
  #single = null;
  #onNarrow = null;
  #phone = null;
  #onPhone = null;
  #shot = null;
  #shotTaken = false;

  constructor({ mapController, projectManager, events, documentRef, addData, share, editLayerFilter }) {
    Object.assign(this, { mapController, projectManager, events, document: documentRef, addData, share, editLayerFilter });
    this.registry = createWidgetRegistry();
    this.layers = () => mapLayers(mapController);
    this.session = new DashboardSession({ registry: this.registry, layers: this.layers, stories: () => this.#stories(), mapState: () => ({ view: mapController.getViewState?.() || null, basemap: mapController.getBasemapId?.() || null, projectName: projectManager?.current?.name || null }) });
    this.data = new DashboardData({ mapController, layers: this.layers, documentRef });
    this.library = new DashboardLibrary();
    this.mapHost = createMapHost(documentRef, mapController);
    this.savedView = mapController.getViewState?.() || null;
    // Story widgets change the basemap and which layers show; leaving puts them back.
    this.savedMap = mapSnapshot(mapController);
    this.#storySubscriptions = STORY_EVENTS.map((type) => events?.subscribe?.(type, () => this.#queueStorySync())).filter(Boolean);
    this.#layerState = this.#describeLayers();
    this.#layerSubscriptions = LAYER_EVENTS.map((type) => events?.subscribe?.(type, (payload) => this.#queueLayerSync(type, payload))).filter(Boolean);
    // Opened while the map was still loading: its picture comes when it can.
    this.#layerSubscriptions.push(events?.subscribe?.("map:ready", () => { if (this.root?.classList.contains("is-starting")) this.#showMapShot(); }));
    this.mode = "edit";
    this.device = "desktop";
    this.started = false;
    this.leftTab = "widgets";
    this.#build();
  }

  // --- shell ------------------------------------------------------------------

  #build() {
    if (!this.document.querySelector("link[data-dashboard-css]")) {
      const link = this.document.createElement("link");
      link.rel = "stylesheet";
      link.href = new URL("../../css/dashboard.css?v=0.5.0-start", import.meta.url).href;
      link.dataset.dashboardCss = "";
      this.document.head.append(link);
    }
    const root = this.document.createElement("div");
    root.className = "dash-studio";
    root.setAttribute("role", "dialog");
    root.setAttribute("aria-modal", "true");
    root.setAttribute("aria-label", "Dashboard Studio");
    // The logo the application itself is showing, so a renamed installation keeps its own.
    const logo = this.document.querySelector("img[data-brand-logo]")?.src || "";
    root.innerHTML = `
      <header class="dash-top">
        <div class="dash-top__zone">
          <button type="button" class="dash-icon-button" data-collapse="left" data-editing aria-expanded="true" title="Tools panel" aria-label="Tools panel">${icon("panel-left")}</button>
          <button type="button" class="dash-top__brand" data-exit title="Back to the map" aria-label="Back to the map">${logo ? `<img src="${escapeHtml(logo)}" alt="" />` : icon("dashboard")}<strong>${escapeHtml(brandName())}</strong></button>
          <label class="dash-top__title" data-started><span class="dash-sr-only">Dashboard title</span><input type="text" maxlength="160" data-title /></label>
          <strong class="dash-top__name">Dashboard Studio</strong>
          <span class="dash-top__saved" data-saved data-started aria-live="polite"></span>
        </div>
        <div class="dash-top__zone dash-top__zone--center" data-editing>
          <span class="dash-segmented" role="group" aria-label="Device preview">
            <button type="button" data-device="desktop" aria-pressed="true">${icon("desktop")}Desktop</button>
            <button type="button" data-device="mobile" aria-pressed="false">${icon("mobile")}Mobile</button>
          </span>
          <button type="button" class="dash-icon-button" data-undo title="Undo (Ctrl+Z)" aria-label="Undo">${icon("undo")}</button>
          <button type="button" class="dash-icon-button" data-redo title="Redo (Ctrl+Shift+Z)" aria-label="Redo">${icon("redo")}</button>
        </div>
        <div class="dash-top__zone dash-top__zone--end">
          <label class="dash-top__theme" data-editing><span>Theme</span><select data-theme>${THEMES.map((theme) => `<option value="${theme}">${THEME_LABELS[theme]}</option>`).join("")}</select></label>
          <span class="dash-top__files">
            <button type="button" class="dash-button dash-button--quiet" data-library title="Your dashboards" aria-label="Dashboards">${icon("library")}<span>Dashboards</span></button>
            <button type="button" class="dash-button dash-button--quiet" data-import title="Import a .gisdashboard file" aria-label="Import">${icon("import")}<span>Import</span></button>
            <button type="button" class="dash-button dash-button--quiet" data-export data-editing title="Export a .gisdashboard file" aria-label="Export">${icon("export")}<span>Export</span></button>
          </span>
          <button type="button" class="dash-button dash-top__share" data-share data-started title="Link and QR code for this dashboard" aria-label="Share"${this.share ? "" : " hidden"}>${icon("share")}<span>Share</span></button>
          <button type="button" class="dash-button" data-mode-toggle data-started>${icon("preview")}<span>Preview</span></button>
          <button type="button" class="dash-button dash-button--primary" data-exit>Exit to map</button>
          <button type="button" class="dash-icon-button" data-collapse="right" data-editing aria-expanded="true" title="Settings panel" aria-label="Settings panel">${icon("panel-right")}</button>
        </div>
      </header>
      <div class="dash-body">
        <aside class="dash-side dash-side--left" aria-label="Dashboard tools">
          <nav class="dash-tabs" role="tablist">
            <button type="button" role="tab" data-tab="widgets">Widgets</button>
            <button type="button" role="tab" data-tab="data">Data</button>
            <button type="button" role="tab" data-tab="templates">Templates</button>
            <button type="button" role="tab" data-tab="filters">Filters <span data-filter-count></span></button>
            <button type="button" role="tab" data-tab="design">Style</button>
          </nav>
          <div class="dash-side__content" data-left role="tabpanel"></div>
        </aside>
        <main class="dash-canvas"><div class="dash-filterbar" data-filterbar hidden></div><div class="dash-canvas__page" data-canvas></div></main>
        <aside class="dash-side dash-side--right" aria-label="Widget settings">
          <div class="dash-side__content" data-right></div>
        </aside>
      </div>
      <div class="dash-toast" role="status" aria-live="polite" hidden></div>
      <input type="file" accept="${DASHBOARD_FILE_EXTENSION},application/json" data-file hidden />`;
    this.root = root;
    this.$ = (selector) => root.querySelector(selector);
    this.document.body.append(root);
    this.document.body.classList.add("dashboard-studio-open");

    this.renderer = new DashboardRenderer({ host: this.$("[data-canvas]"), session: this.session, registry: this.registry, data: this.data, mapController: this.mapController, mapHost: this.mapHost, appEvents: this.events, story: this.#storyApi(), mode: "edit", device: "desktop", onSelect: (id) => this.#renderRight(id) });
    this.#unsubscribe = this.session.subscribe(({ reason, command }) => this.#changed(reason, command));
    this.#wire();
  }

  #wire() {
    const { $ } = this;
    $("[data-title]").addEventListener("change", (event) => this.#run("dashboard.updateMetadata", { title: event.target.value }));
    $("[data-theme]").addEventListener("change", (event) => this.#run("dashboard.updateMetadata", { theme: event.target.value }));
    $("[data-undo]").addEventListener("click", () => this.session.undo());
    $("[data-redo]").addEventListener("click", () => this.session.redo());
    this.root.querySelectorAll("[data-device]").forEach((button) => button.addEventListener("click", () => this.#setDevice(button.dataset.device)));
    $("[data-mode-toggle]").addEventListener("click", () => this.#setMode(this.mode === "edit" ? "preview" : "edit"));
    $("[data-share]").addEventListener("click", () => this.#share());
    $("[data-export]").addEventListener("click", () => this.#export());
    $("[data-import]").addEventListener("click", () => $("[data-file]").click());
    $("[data-file]").addEventListener("change", (event) => { const [file] = event.target.files; event.target.value = ""; if (file) this.#import(file); });
    $("[data-library]").addEventListener("click", () => this.#showStart("library"));
    this.root.querySelectorAll("[data-exit]").forEach((button) => button.addEventListener("click", () => this.close()));
    this.root.querySelectorAll("[data-tab]").forEach((button) => button.addEventListener("click", () => { this.leftTab = button.dataset.tab; this.#renderLeft(); }));
    this.root.querySelectorAll("[data-collapse]").forEach((button) => button.addEventListener("click", () => {
      this.#setPanel(button.dataset.collapse, this.$(`.dash-side--${button.dataset.collapse}`).classList.contains("is-collapsed"));
    }));
    // Below 1200px there is room for one panel beside the canvas. On a narrow
    // screen the panels lie over the canvas: start with them closed.
    this.#narrow = this.document.defaultView.matchMedia?.("(max-width: 900px)") || null;
    this.#single = this.document.defaultView.matchMedia?.("(max-width: 1200px)") || null;
    this.#onNarrow = () => {
      this.#setPanel("right", !this.#single.matches);
      this.#setPanel("left", !this.#narrow.matches);
    };
    if (this.#single?.matches) this.#onNarrow();
    [this.#narrow, this.#single].forEach((query) => query?.addEventListener?.("change", this.#onNarrow));
    // On a phone a finished dashboard uses its phone layout.
    this.#phone = this.document.defaultView.matchMedia?.("(max-width: 640px)") || null;
    this.#onPhone = () => { if (this.mode === "preview") this.#setDevice(this.#phone?.matches ? "mobile" : "desktop"); };
    this.#phone?.addEventListener?.("change", this.#onPhone);
    this.#wireCanvas();
    this.#keydown = (event) => {
      if (!this.root.isConnected) return;
      const typing = event.target.closest?.("input, textarea, select, [contenteditable]");
      const mod = event.metaKey || event.ctrlKey;
      if (mod && event.key.toLowerCase() === "z" && !typing) { event.preventDefault(); event.shiftKey ? this.session.redo() : this.session.undo(); return; }
      if (mod && event.key.toLowerCase() === "y" && !typing) { event.preventDefault(); this.session.redo(); return; }
      const selected = this.renderer.selectedId;
      if (!selected || typing || this.mode !== "edit" || !event.target.closest?.(".dash-canvas")) return;
      // Keys on a widget's own controls (a slide's Next button) belong to the widget.
      if (event.target.closest?.(".dash-widget__body")) return;
      if (event.key === "Delete" || event.key === "Backspace") { event.preventDefault(); this.#removeWidget(selected); return; }
      const arrows = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
      if (!arrows[event.key] || this.device !== "desktop" || this.renderer.stacked) return;
      event.preventDefault();
      const [dx, dy] = arrows[event.key];
      const cell = this.session.dashboard.pages[0].layouts.desktop[selected];
      const next = event.shiftKey ? { w: cell.w + dx, h: cell.h + dy } : { x: cell.x + dx, y: Math.max(0, cell.y + dy) };
      this.#run("dashboard.setLayout", { widgetId: selected, cell: next });
      requestAnimationFrame(() => this.root.querySelector(`[data-widget-id="${selected}"]`)?.focus());
    };
    this.document.addEventListener("keydown", this.#keydown);
  }

  #setPanel(side, open) {
    if (open && this.#single?.matches) this.#setPanel(side === "left" ? "right" : "left", false);
    this.$(`.dash-side--${side}`).classList.toggle("is-collapsed", !open);
    this.$(`[data-collapse="${side}"]`).setAttribute("aria-expanded", String(open));
    requestAnimationFrame(() => this.mapController.resize?.());
  }

  /** Drag a widget by its header; resize it from the corner. One undo step per gesture. */
  #wireCanvas() {
    const canvas = this.$("[data-canvas]");
    canvas.addEventListener("click", (event) => {
      const action = event.target.closest("[data-widget-action]")?.dataset.widgetAction;
      const id = action && event.target.closest("[data-widget-id]")?.dataset.widgetId;
      if (action === "remove") this.#removeWidget(id);
      if (action === "duplicate") this.#duplicateWidget(id);
      if (event.target.closest("[data-widget-select]")) this.#setPanel("right", true);
    });
    canvas.addEventListener("pointerdown", (event) => {
      if (this.mode !== "edit" || this.device !== "desktop" || event.button !== 0) return;
      const frame = event.target.closest("[data-widget-id]");
      const resizing = Boolean(event.target.closest("[data-resize]"));
      if (!frame || (!resizing && (!event.target.closest(".dash-widget__head") || event.target.closest("button, a, input, select")))) return;
      if (this.renderer.stacked) return;
      event.preventDefault();
      const id = frame.dataset.widgetId;
      this.renderer.select(id);
      const start = this.session.dashboard.pages[0].layouts.desktop[id];
      const { column, row, gap } = this.renderer.metrics();
      const origin = { x: event.clientX, y: event.clientY };
      let next = { ...start };
      frame.classList.add(resizing ? "is-resizing" : "is-dragging");
      frame.setPointerCapture(event.pointerId);
      const move = (moveEvent) => {
        const dx = Math.round((moveEvent.clientX - origin.x) / (column + gap));
        const dy = Math.round((moveEvent.clientY - origin.y) / (row + gap));
        next = resizing
          ? { ...start, w: Math.max(1, Math.min(12 - start.x, start.w + dx)), h: Math.max(1, start.h + dy) }
          : { ...start, x: Math.max(0, Math.min(12 - start.w, start.x + dx)), y: Math.max(0, start.y + dy) };
        frame.style.gridColumn = `${next.x + 1} / span ${next.w}`;
        frame.style.gridRow = `${next.y + 1} / span ${next.h}`;
      };
      const end = () => {
        frame.removeEventListener("pointermove", move);
        frame.classList.remove("is-resizing", "is-dragging");
        if (next.x !== start.x || next.y !== start.y || next.w !== start.w || next.h !== start.h) this.#run("dashboard.setLayout", { widgetId: id, cell: next });
        else this.renderer.render("layout");
        if (resizing) requestAnimationFrame(() => this.mapController.resize?.());
      };
      frame.addEventListener("pointermove", move);
      frame.addEventListener("pointerup", end, { once: true });
      frame.addEventListener("pointercancel", end, { once: true });
    });
  }

  focus(intent) {
    if (intent === "library" || intent === "templates" || intent === "import") this.start(intent);
    this.root.querySelector("[data-title]")?.focus();
  }

  async start(intent = "start", shared = null) {
    if (intent === "shared") return this.#openShared(shared);
    if (intent === "from-map") return this.#begin(() => this.#run("dashboard.create", { fromMap: true }));
    if (intent === "import") { this.#showStart("start"); this.$("[data-file]").click(); return; }
    if (intent === "templates") return this.#showStart("templates");
    this.#showStart(intent === "library" ? "library" : "start");
  }

  /** A dashboard from a link opens finished, not in the editor, and is saved here only once someone edits it. */
  #openShared({ dashboard, layers }) {
    this.viewing = true;
    this.#begin(() => this.#run("dashboard.open", { dashboard: unpackDashboard(dashboard, layers) }));
    if (!this.started) { this.viewing = false; return this.#showStart("start"); }
    this.#setMode("preview");
  }

  async #share() {
    try {
      const doc = this.session.dashboard;
      const unfinished = doc.widgets.filter((widget) => widgetNeedsSetup(widget, this.registry)).length;
      await this.share({ title: doc.title, unfinished, ...packDashboard(doc, this.mapController.getAllLayerConfigs(), this.registry) });
    } catch (error) { this.#toast(`This dashboard couldn't be shared: ${error.message}`, 9000); }
  }

  // --- start screen and library (spec §3) -----------------------------------

  async #showStart(view = "start") {
    this.startView = view;
    this.root.classList.add("is-starting");
    const canvas = this.$("[data-canvas]");
    const layers = this.layers().filter((layer) => layer.queryable);
    let recent = [];
    let storageNote = "";
    try { recent = await this.library.list(); } catch (error) { storageNote = error.message; }
    const templates = BUILT_IN_TEMPLATES.filter((template) => template.id !== "blank").map((template) => `<button type="button" class="dash-start__template" data-template="${template.id}">${templateThumb(template, this.#shot)}<strong>${escapeHtml(template.title)}</strong><small>${escapeHtml(template.description)}</small></button>`).join("");
    const shown = view === "start" ? recent.slice(0, 4) : recent;
    const list = shown.length
      ? `<ul class="dash-library">${shown.map((item) => `<li><button type="button" class="dash-library__open" data-open="${escapeHtml(item.id)}"><strong>${escapeHtml(item.title)}</strong><small>${item.widgets} widget${item.widgets === 1 ? "" : "s"} · ${escapeHtml(new Date(item.updatedAt).toLocaleString())}</small></button><button type="button" class="dash-link" data-duplicate="${escapeHtml(item.id)}">Duplicate</button><button type="button" class="dash-link dash-link--danger" data-delete="${escapeHtml(item.id)}">Delete</button></li>`).join("")}</ul>${shown.length < recent.length ? `<p><button type="button" class="dash-link" data-start="library">Show all ${recent.length} dashboards</button></p>` : ""}`
      : `<p class="dash-muted">No saved dashboards yet.</p>`;
    const saved = storageNote ? `<p class="dash-muted">${escapeHtml(storageNote)}</p>` : `${list}<p class="dash-muted dash-small">Clearing this browser's site data removes saved dashboards. Export one to keep a copy.</p>`;
    const count = this.layers().length;
    const name = this.projectManager?.current?.name || "Untitled project";
    const heading = { library: ["Your dashboards", "Saved in this browser as you work."], templates: ["Start from a template", layers.length ? `Widgets start with “${escapeHtml(layers[0].title)}”; change the data per widget afterwards.` : "There's no data layer on the map yet, so data widgets will ask you to choose their data."] }[view] || ["Create a dashboard", "No account needed. Your work is saved in this browser."];
    canvas.replaceChildren();
    canvas.insertAdjacentHTML("beforeend", `<section class="dash-start" aria-labelledby="dash-start-title">
      ${this.started ? `<p><button type="button" class="dash-link" data-start="back">← Back to the current dashboard</button></p>` : ""}
      <h2 id="dash-start-title">${heading[0]}</h2>
      <p class="dash-muted">${heading[1]}</p>
      ${view === "start" ? `<div class="dash-start__hero">
        <figure class="dash-start__map">${icon("map")}<img data-map-shot alt=""${this.#shot ? ` src="${this.#shot}"` : " hidden"} /><figcaption><strong>${escapeHtml(name)}</strong><span>${count ? `${count} layer${count === 1 ? "" : "s"}` : "No layers yet"}</span></figcaption></figure>
        <div class="dash-start__lead">
          <h3>Start with your map</h3>
          <p>${layers.length ? `Get the map, key numbers, charts and a table for “${escapeHtml(layers[0].title)}”, ready to rearrange.` : "Your map becomes the first widget. Add a data layer to fill charts, numbers and tables."}</p>
          <div class="dash-start__actions"><button type="button" class="dash-button dash-button--primary" data-start="from-map">Use this map</button><button type="button" class="dash-button" data-start="blank">Blank dashboard</button></div>
          ${layers.length ? "" : this.#addDataMarkup("Add data")}
        </div>
      </div>
      <h3>Start from a template</h3>` : ""}
      ${view === "templates" && !layers.length ? this.#addDataMarkup("Add data to the map first, so widgets have something to show") : ""}
      ${view !== "library" ? `<div class="dash-start__templates">${templates}</div>` : ""}
      ${view === "start" ? `<p class="dash-muted dash-small">Coming soon: describe a dashboard in words and have AI build it. Agents can already use the dashboard commands.</p>` : ""}
      ${view === "library" ? saved : view === "start" && (recent.length || storageNote) ? `<h3>Recent dashboards</h3>${saved}` : ""}
    </section>`);
    this.#showMapShot();
    canvas.onclick = async (event) => {
      if (this.#openAddData(event)) return;
      const start = event.target.closest("[data-start]")?.dataset.start;
      const template = event.target.closest("[data-template]")?.dataset.template;
      const openId = event.target.closest("[data-open]")?.dataset.open;
      const duplicateId = event.target.closest("[data-duplicate]")?.dataset.duplicate;
      const deleteId = event.target.closest("[data-delete]")?.dataset.delete;
      if (start === "from-map") this.#begin(() => this.#run("dashboard.create", { fromMap: true }));
      else if (start === "blank") this.#begin(() => this.#run("dashboard.create", {}));
      else if (start === "library") this.#showStart("library");
      else if (start === "back") this.#leaveStart();
      else if (template) this.#begin(() => this.#run("dashboard.create", { templateId: template, ...(layers[0] ? { layer: layers[0].uid } : {}) }));
      else if (openId) this.#openSaved(openId);
      else if (duplicateId) this.#duplicate(duplicateId);
      else if (deleteId) {
        const item = recent.find((entry) => entry.id === deleteId);
        if (this.document.defaultView.confirm(`Delete “${item?.title || "this dashboard"}” from this browser? This can't be undone. Export it first if you may want it later.`)) {
          await this.library.remove(deleteId);
          this.#toast("Dashboard deleted from this browser.");
          this.#showStart(view);
        }
      }
    };
  }

  /** Puts a picture of the current map on the start screen: beside its first choice, and in each template's map. */
  async #showMapShot() {
    // The map is only worth a picture where the application drew it, not inside a dashboard's widget.
    if (this.#shotTaken || this.started || !this.mapController.isReady?.()) return;
    this.#shotTaken = true;
    let shot = null;
    try { shot = (await this.mapController.captureImage({ format: "jpg", quality: 82, width: 960, aspect: 1.6 }))?.dataUrl || null; } catch { /* The drawn map symbol stays. */ }
    if (!shot || !this.root.isConnected) return;
    this.#shot = shot;
    this.root.querySelectorAll("img[data-map-shot]").forEach((image) => { image.src = shot; image.hidden = false; });
    this.root.querySelectorAll("image[data-map-shot]").forEach((image) => image.setAttribute("href", shot));
  }

  #leaveStart() {
    this.root.classList.remove("is-starting");
    const canvas = this.$("[data-canvas]");
    canvas.onclick = null;
    canvas.replaceChildren(this.renderer.grid);
    this.renderer.render("open");
    this.#refreshChrome();
    requestAnimationFrame(() => this.mapController.resize?.());
  }

  #begin(create) {
    const result = create();
    if (result?.ok === false) return;
    this.started = true;
    this.#leaveStart();
    // A saved or imported dashboard picks up bookmarks, tour chapters and slides added since.
    this.#queueStorySync();
    const unresolved = result?.result?.unresolved || [];
    if (unresolved.length) this.#toast(`${unresolved.length} widget setting${unresolved.length === 1 ? "" : "s"} had no matching field and need${unresolved.length === 1 ? "s" : ""} setup.`);
    this.#saveSoon();
  }

  async #openSaved(id) {
    const stored = await this.library.get(id);
    if (!stored) return this.#toast("That dashboard is no longer in this browser.");
    this.#begin(() => this.#run("dashboard.open", { dashboard: stored }));
    this.#restoreMapView();
    this.#reportDisconnected();
  }

  async #duplicate(id) {
    const stored = await this.library.get(id);
    if (!stored) return;
    const copy = { ...stored, id: `dash_${crypto.randomUUID().replaceAll("-", "").slice(0, 10)}`, title: `${stored.title} (copy)`.slice(0, 160), createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() };
    await this.library.put(copy);
    this.#toast(`Made “${copy.title}”.`);
    this.#showStart("library");
  }

  #restoreMapView() {
    const view = this.session.dashboard.map?.view;
    if (view) Promise.resolve(this.mapController.restoreView?.(view)).catch(() => {});
  }

  #reportDisconnected() {
    const missing = this.session.dispatch("dashboard.validate", {}).result.disconnected;
    if (missing.length) this.#toast(`Not on the map: ${missing.map((item) => `“${item.title}”`).join(", ")}. Add ${missing.length === 1 ? "that layer" : "those layers"} in GISMap Online to see ${missing.length === 1 ? "its" : "their"} data.`, 9000);
  }

  // --- commands, saving, files ------------------------------------------------

  #run(name, args) {
    const result = this.session.dispatch(name, args);
    if (!result.ok) this.#toast(`${result.error}${result.hint ? ` ${result.hint}` : ""}`, 8000);
    else if (result.warnings?.length && ["dashboard.open"].includes(name)) this.#toast(result.warnings.join(" "), 8000);
    return result;
  }

  #changed(reason, command) {
    this.#refreshChrome();
    if (this.renderer.selectedId && !this.session.dashboard.widgets.some((widget) => widget.id === this.renderer.selectedId)) this.renderer.select(null);
    else this.#renderRight(this.renderer.selectedId);
    // The Filters tab lists filters that commands add and remove.
    if (this.leftTab === "filters") this.#renderLeft();
    if (this.leftTab === "design" && (["undo", "redo", "open"].includes(reason) || ["dashboard.setStyle", "dashboard.updateMetadata"].includes(command))) this.#renderLeft();
    if (this.started && reason !== "open") this.#saveSoon();
    if (reason === "open") this.#saveSoon();
    // Undo and redo bring back an older copy of the places; read the project again.
    if (reason === "undo" || reason === "redo") this.#queueStorySync();
  }

  #saveSoon() {
    if (this.viewing) return;
    clearTimeout(this.#autosave);
    this.$("[data-saved]").textContent = "Saving…";
    this.#autosave = setTimeout(async () => {
      try {
        await this.library.put(this.session.dashboard);
        this.$("[data-saved]").textContent = `Saved ${new Date().toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}`;
        this.$("[data-saved]").title = "Saved in this browser. Use Export to keep a copy elsewhere.";
      } catch (error) {
        this.$("[data-saved]").textContent = "Not saved";
        this.#toast(`Couldn't save in this browser: ${error.message}`, 9000);
      }
    }, 500);
  }

  #export() {
    const { result } = this.session.dispatch("dashboard.export", {});
    const link = this.document.createElement("a");
    link.href = URL.createObjectURL(new Blob([result.text], { type: result.mimeType }));
    link.download = result.fileName;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 5000);
    this.#toast(`Downloaded ${result.fileName}. It holds the layout and settings and refers to the data by address; local files must be added to the map again on another device. Credentials are never included.`, 9000);
  }

  async #import(file) {
    const parsed = parseDashboard(await file.text(), { registry: this.registry });
    if (!parsed.ok) return this.#toast(`Couldn't open ${file.name}: ${parsed.errors.slice(0, 3).map((error) => error.message).join(" ")}`, 10000);
    this.#begin(() => this.#run("dashboard.open", { dashboard: parsed.dashboard }));
    this.#restoreMapView();
    this.#reportDisconnected();
  }

  #toast(message, ms = 5000) {
    const toast = this.$(".dash-toast");
    toast.textContent = message;
    toast.hidden = false;
    clearTimeout(this.#toastTimer);
    this.#toastTimer = setTimeout(() => { toast.hidden = true; }, ms);
  }

  #setMode(mode) {
    this.mode = mode;
    if (mode === "edit" && this.viewing) { this.viewing = false; this.#saveSoon(); }
    if (this.#phone?.matches) this.#setDevice(mode === "preview" ? "mobile" : "desktop");
    this.root.dataset.mode = mode;
    const button = this.$("[data-mode-toggle]");
    button.innerHTML = mode === "edit" ? `${icon("preview")}<span>Preview</span>` : `${icon("edit")}<span>Edit</span>`;
    button.setAttribute("aria-label", mode === "edit" ? "Preview" : "Edit");
    if (mode !== "edit") this.renderer.select(null);
    this.renderer.setMode(mode === "edit" ? "edit" : "view");
    requestAnimationFrame(() => this.mapController.resize?.());
  }

  #setDevice(device) {
    this.device = device;
    this.root.dataset.device = device;
    this.root.querySelectorAll("[data-device]").forEach((button) => button.setAttribute("aria-pressed", String(button.dataset.device === device)));
    this.renderer.setDevice(device);
    this.#renderRight(this.renderer.selectedId);
    requestAnimationFrame(() => this.mapController.resize?.());
  }

  #refreshChrome() {
    const doc = this.session.dashboard;
    const title = this.$("[data-title]");
    if (this.document.activeElement !== title) title.value = doc.title;
    this.$("[data-theme]").value = doc.theme.mode;
    this.$("[data-undo]").disabled = !this.session.canUndo;
    this.$("[data-redo]").disabled = !this.session.canRedo;
    this.$("[data-filter-count]").textContent = doc.filters.length ? String(doc.filters.length) : "";
    const bar = this.$("[data-filterbar]");
    bar.hidden = !doc.filters.length;
    bar.innerHTML = doc.filters.length ? `<span>Filtered:</span>${doc.filters.map((filter) => `<button type="button" class="dash-chip" data-clear-filter="${escapeHtml(filter.id)}" title="Remove this filter">${escapeHtml(filter.field)} = ${escapeHtml(filter.label)} <span aria-hidden="true">×</span><span class="dash-sr-only">Remove</span></button>`).join("")}<button type="button" class="dash-link" data-clear-all>Clear filters</button>` : "";
    bar.onclick = (event) => {
      const id = event.target.closest("[data-clear-filter]")?.dataset.clearFilter;
      if (id) this.#run("dashboard.clearFilters", { id });
      if (event.target.closest("[data-clear-all]")) this.#run("dashboard.clearFilters", {});
    };
    this.#renderLeft();
  }

  // --- the map's data -----------------------------------------------------------

  #addDataMarkup(heading) {
    return this.addData ? `<h4>${heading}</h4><div class="dash-add-data">${ADD_DATA.map(([action, label]) => `<button type="button" class="dash-button" data-add-data="${action}">${label}</button>`).join("")}</div>` : "";
  }

  #openAddData(event) {
    const action = event.target.closest("[data-add-data]")?.dataset.addData;
    if (action) Promise.resolve(this.addData(action)).catch((error) => this.#toast(error.message, 8000));
    return Boolean(action);
  }

  #basemapMarkup() {
    const { selected, options = [] } = this.mapController.getBasemapOptions?.() || {};
    if (!options.length) return "";
    const current = this.mapController.getBasemapId?.();
    const shown = options.some(({ id }) => id === current) ? current : selected;
    const groups = [...new Set(options.map(({ group }) => group))];
    return `<h4>Basemap</h4><label class="dash-field"><span class="dash-sr-only">Basemap</span><select data-basemap-choice>${groups.map((group) => `<optgroup label="${escapeHtml(group)}">${options.filter((item) => item.group === group).map(({ id, label }) => `<option value="${escapeHtml(id)}"${id === shown ? " selected" : ""}>${escapeHtml(label)}</option>`).join("")}</optgroup>`).join("")}</select></label>`;
  }

  async #setBasemap(id) {
    try {
      await this.mapController.setBasemap(id);
      this.renderer.restyle(); // A tinted map follows the basemap's light or dark.
      // Chosen here on purpose, so leaving the studio keeps it.
      this.savedMap.basemapId = id;
    } catch (error) { this.#toast(`The basemap couldn't change: ${error.message}`, 8000); }
  }

  /** Clears a map layer's filter; the layer:changed it publishes redraws the widgets. */
  async #clearLayerFilter(uid) {
    try {
      this.mapController.setDefinitionExpression(uid, null);
      const loaded = await this.mapController.loadLayer(uid, { allowTruncated: true });
      this.#toast(loaded?.truncated ? "Filter cleared. The layer exceeds the feature limit, so only the first features are shown." : "Layer filter cleared.");
    } catch (error) { this.#toast(`The filter couldn't be cleared: ${error.message}`, 8000); }
  }

  #describeLayers() {
    return JSON.stringify(this.layers().map(({ uid, title, queryable, fields, where }) => [uid, title, queryable, fields.length, where]));
  }

  #queueLayerSync(type, payload) {
    if (type === "layer:added" && payload?.layer?.uid) {
      this.#newLayers.add(payload.layer.uid);
      // The map has moved to the new data; leaving shouldn't move it away again.
      this.savedView = null;
    }
    clearTimeout(this.#layerSync);
    this.#layerSync = setTimeout(() => this.#syncLayers(), 250);
  }

  /** Layers came, went or finished loading: redraw what depends on them. */
  #syncLayers() {
    const state = this.#describeLayers();
    if (state === this.#layerState) return;
    this.#layerState = state;
    if (this.root.classList.contains("is-starting")) { this.#shotTaken = false; this.#showStart(this.startView); return; }
    const added = this.layers().find((layer) => this.#newLayers.has(layer.uid) && layer.queryable && layer.fields.length);
    this.#newLayers = new Set([...this.#newLayers].filter((uid) => this.layers().some((layer) => layer.uid === uid && !(layer.queryable && layer.fields.length))));
    // The dashboard's first data goes straight to the widgets waiting for some.
    if (added && !this.session.dashboard.dataSources.length && this.#connectWaiting(added.uid, { quiet: true })) return;
    this.#renderLeft();
    this.#renderRight(this.renderer.selectedId);
    this.renderer.render("layers");
  }

  #connectWaiting(layerUid, { quiet = false } = {}) {
    if (quiet && !this.session.dashboard.widgets.some((widget) => widgetWaitsForData(widget, this.registry))) return false;
    const result = this.#run("dashboard.connectWaiting", { layer: layerUid });
    if (!result.ok) return false;
    const { connected, needsSetup } = result.result;
    const title = this.layers().find((layer) => layer.uid === layerUid)?.title || "the new layer";
    this.#toast(`Connected ${connected} widget${connected === 1 ? "" : "s"} to “${title}”.${needsSetup ? ` ${needsSetup} still need${needsSetup === 1 ? "s" : ""} a field.` : ""} Undo disconnects ${connected === 1 ? "it" : "them"}.`, 7000);
    return true;
  }

  // --- left panel ---------------------------------------------------------------

  /** The canvas's current value of a color custom property, as #rrggbb. */
  #currentColor(name) {
    const canvas = this.$(".dash-canvas");
    const probe = this.document.createElement("span");
    probe.style.color = `var(${name})`;
    canvas.append(probe);
    const [r, g, b] = (getComputedStyle(probe).color.match(/[\d.]+/g) || [0, 0, 0]).map(Number);
    probe.remove();
    return `#${[r, g, b].map((value) => Math.round(value).toString(16).padStart(2, "0")).join("")}`;
  }

  /** Style tab: ready-made looks, then each font, color and effect on its own. */
  #renderDesign(panel, doc) {
    const { style } = doc.theme;
    const COLOR_VARS = COLOR_VAR;
    // Samples show each look in its own type, so its fonts load with the tab.
    const sampleFonts = fontsHref(Object.values(LOOKS).flatMap((look) => Object.values(look.fonts)).map((key) => FONTS[key].google).filter(Boolean));
    if (sampleFonts && !this.document.getElementById("dash-look-samples")) this.document.head.insertAdjacentHTML("beforeend", `<link id="dash-look-samples" rel="stylesheet" href="${escapeHtml(sampleFonts)}">`);
    const sample = (look) => `<span class="dash-look__sample" style="background:${look.colors.background};color:${look.colors.text};border:1px ${look.effects.frame === "dashed" ? "dashed" : "solid"} ${look.colors.line}"><b style="font-family:${escapeHtml(FONTS[look.fonts.title].stack)}">Total acres</b><i style="font-family:${escapeHtml(FONTS[look.fonts.numbers].stack)};${look.effects.glow === "on" ? `text-shadow:0 0 6px ${look.colors.accent}` : ""}">904,176</i><span style="width:72%;background:${look.colors.accent}"></span></span>`;
    const fontOptions = (selected) => `<option value="">Theme default</option>${["Sans", "Serif", "Mono", "Display"].map((group) => `<optgroup label="${group}">${Object.entries(FONTS).filter(([, font]) => font.group === group).map(([key, font]) => `<option value="${key}"${key === selected ? " selected" : ""}>${escapeHtml(font.label)}</option>`).join("")}</optgroup>`).join("")}`;
    const current = Object.fromEntries(Object.entries(COLOR_VARS).map(([role, name]) => [role, style.colors[role] || this.#currentColor(name)]));
    const warnings = styleWarnings(style, current);
    panel.innerHTML = `<h4>Looks</h4>
      <div class="dash-looks">${Object.entries(LOOKS).map(([id, look]) => `<button type="button" class="dash-look" data-look="${id}" aria-pressed="${style.look === id}" title="${escapeHtml(look.description)}">${sample(look)}<span>${escapeHtml(look.label)}</span></button>`).join("")}</div>
      <p class="dash-muted dash-small">A look sets the theme, fonts, colors and effects together. Change any of them below.</p>
      <h4>Fonts</h4>
      ${Object.entries(FONT_ROLES).map(([role, label]) => `<label class="dash-field"><span>${label}</span><select data-font="${role}">${fontOptions(style.fonts[role])}</select>${style.fonts[role] ? `<p class="dash-font-sample" style="font-family:${escapeHtml(FONTS[style.fonts[role]].stack)}">${role === "numbers" ? "1,276 · 904,176 acres" : role === "title" ? "Fires by decade" : "Records by county and year"}</p>` : ""}</label>`).join("")}
      <h4>Colors</h4>
      <div class="dash-colors">${Object.entries(COLOR_ROLES).map(([role, label]) => `<label class="dash-color${style.colors[role] ? "" : " is-default"}"><input type="color" data-color="${role}" value="${current[role]}" /><span>${escapeHtml(label)}</span>${style.colors[role] ? `<button type="button" class="dash-link" data-color-reset="${role}" title="Use the theme's color">Reset</button>` : "<small>Theme</small>"}</label>`).join("")}</div>
      ${warnings.length ? `<p class="dash-callout dash-small" role="status">${warnings.map(escapeHtml).join(" ")}</p>` : ""}
      <h4>Effects</h4>
      ${Object.entries(EFFECTS).map(([name, effect]) => `<label class="dash-field"><span>${escapeHtml(effect.label)}</span><select data-effect="${name}">${Object.entries(effect.values).map(([value, label]) => `<option value="${value}"${(style.effects[name] || effect.fallback) === value ? " selected" : ""}>${escapeHtml(label)}</option>`).join("")}</select></label>`).join("")}
      ${style.effects.mapTint ? `<p class="dash-muted dash-small">The map turns grey, then takes the accent color, and your data's colors become shades of it too. For a dark look a light basemap is darkened; for a light look a dark one is lightened.</p>` : ""}
      ${this.#basemapMarkup()}
      <hr /><button type="button" class="dash-button" data-style-reset>Use the theme's own look</button>
      <p class="dash-muted dash-small">Looks travel with the dashboard: in saved files, share links and QR codes.</p>`;
    const canvas = this.$(".dash-canvas");
    panel.onclick = (event) => {
      const look = event.target.closest("[data-look]")?.dataset.look;
      if (look) this.#run("dashboard.setStyle", { look });
      const reset = event.target.closest("[data-color-reset]")?.dataset.colorReset;
      if (reset) { event.preventDefault(); this.#run("dashboard.setStyle", { colors: { [reset]: "" } }); }
      if (event.target.closest("[data-style-reset]")) this.#run("dashboard.setStyle", { reset: true });
    };
    // Dragging through colors previews on the canvas; letting go is one undo step.
    panel.oninput = (event) => {
      const role = event.target.dataset.color;
      if (role) canvas.style.setProperty(COLOR_VARS[role], event.target.value);
    };
    panel.onchange = (event) => {
      if (event.target.matches("[data-basemap-choice]")) return void this.#setBasemap(event.target.value);
      const { color, font, effect } = event.target.dataset;
      if (color) this.#run("dashboard.setStyle", { colors: { [color]: event.target.value } });
      if (font) this.#run("dashboard.setStyle", { fonts: { [font]: event.target.value } });
      if (effect) this.#run("dashboard.setStyle", { effects: { [effect]: event.target.value } });
    };
  }

  #renderLeft() {
    this.root.querySelectorAll("[data-tab]").forEach((button) => button.setAttribute("aria-selected", String(button.dataset.tab === this.leftTab)));
    const panel = this.$("[data-left]");
    const doc = this.session.dashboard;
    const layers = this.layers();
    if (this.leftTab === "widgets") {
      const groups = Map.groupBy ? Map.groupBy(this.registry.list(), (entry) => entry.category) : this.registry.list().reduce((map, entry) => map.set(entry.category, [...(map.get(entry.category) || []), entry]), new Map());
      panel.innerHTML = `${[...groups].map(([category, entries]) => `<h4>${escapeHtml(category)}</h4><div class="dash-palette">${entries.map((entry) => `<button type="button" class="dash-palette__item" data-add="${entry.type}" title="${escapeHtml(entry.description)}">${typeIcon(entry, entry.type)}<span>${escapeHtml(entry.displayName)}</span></button>`).join("")}</div>`).join("")}<p class="dash-hint">Click a widget to add it. Drag its title bar to move it and its corner to resize it, or use the arrow keys (Shift to resize).</p>`;
      panel.onclick = (event) => {
        const type = event.target.closest("[data-add]")?.dataset.add;
        if (!type) return;
        const result = this.#run("dashboard.addWidget", { type });
        if (result.ok) this.#reveal(result.result.widgetId);
      };
    } else if (this.leftTab === "data") {
      const waiting = doc.widgets.filter((widget) => widgetWaitsForData(widget, this.registry)).length;
      const used = new Set(doc.dataSources.map((source) => resolveLayer(source, layers)?.uid).filter(Boolean));
      panel.innerHTML = `<h4>In this dashboard</h4>${doc.dataSources.length ? `<ul class="dash-list">${doc.dataSources.map((source) => { const layer = resolveLayer(source, layers); return `<li><strong>${escapeHtml(source.title)}</strong><small>${layer ? `On the map · ${layer.fields.length} fields` : "Not on the map: add this layer again below"}</small><button type="button" class="dash-link" data-refresh="${escapeHtml(source.id)}"${layer ? "" : " disabled"}>Refresh</button></li>`; }).join("")}</ul>` : `<p class="dash-muted">No data yet.</p>`}
        <h4>Layers on the map</h4>${layers.length ? `<ul class="dash-list">${layers.map((layer) => `<li><strong>${escapeHtml(layer.title)}</strong><small>${layer.queryable ? `${layer.fields.length} fields` : "Display only: its records can't be queried"}</small>${layer.queryable && !used.has(layer.uid) ? `<button type="button" class="dash-link" data-use-layer="${escapeHtml(layer.uid)}">Add a table</button>` : ""}${layer.queryable && waiting ? `<button type="button" class="dash-link" data-connect-layer="${escapeHtml(layer.uid)}">Use for ${waiting === 1 ? "the widget" : `the ${waiting} widgets`} without data</button>` : ""}</li>`).join("")}</ul>` : `<p class="dash-muted">No layers yet. Add data to start.</p>`}
        ${this.#addDataMarkup("Add data")}${this.#basemapMarkup()}`;
      const basemap = panel.querySelector("[data-basemap-choice]");
      if (basemap) basemap.onchange = () => this.#setBasemap(basemap.value);
      panel.onclick = (event) => {
        if (this.#openAddData(event)) return;
        const connect = event.target.closest("[data-connect-layer]")?.dataset.connectLayer;
        if (connect) this.#connectWaiting(connect);
        const refresh = event.target.closest("[data-refresh]")?.dataset.refresh;
        const use = event.target.closest("[data-use-layer]")?.dataset.useLayer;
        if (refresh) { this.data.invalidate(doc.dataSources.find((source) => source.id === refresh)); this.renderer.render("refresh"); this.#toast("Refreshing…", 1500); }
        if (use) this.#run("dashboard.addWidget", { type: "table", layer: use, config: { title: layers.find((layer) => layer.uid === use)?.title || "Records" } });
      };
    } else if (this.leftTab === "design") {
      this.#renderDesign(panel, doc);
    } else if (this.leftTab === "templates") {
      panel.innerHTML = `<p class="dash-muted dash-small">Applying a template replaces this page's widgets (Undo brings them back).</p>${BUILT_IN_TEMPLATES.map((template) => `<button type="button" class="dash-start__template" data-apply="${template.id}">${templateThumb(template)}<strong>${escapeHtml(template.title)}</strong><small>${escapeHtml(template.description)}</small></button>`).join("")}`;
      panel.onclick = (event) => {
        const id = event.target.closest("[data-apply]")?.dataset.apply;
        if (!id) return;
        const result = this.#run("dashboard.applyTemplate", { templateId: id, ...(doc.dataSources.length ? {} : layers.find((layer) => layer.queryable) ? { layer: layers.find((layer) => layer.queryable).uid } : {}) });
        if (result.ok && result.result.unresolved.length) this.#toast(`${result.result.unresolved.length} setting${result.result.unresolved.length === 1 ? "" : "s"} had no matching field; those widgets say what they need.`);
      };
    } else {
      const crossfilter = doc.interactions.find((item) => item.id === "crossfilter");
      // A map layer's own filter (set on the map) limits the map and every widget on that layer.
      const filterable = layers.filter((layer) => layer.filterable);
      const layerFilters = filterable.length ? `<ul class="dash-list">${filterable.map((layer) => `<li><strong>${escapeHtml(layer.title)}</strong><small>${layer.where ? `<code class="dash-where">${escapeHtml(layer.where)}</code>` : "No filter: all records"}</small><span class="dash-actions">${this.editLayerFilter ? `<button type="button" class="dash-link" data-edit-layer-filter="${escapeHtml(layer.uid)}">${layer.where ? "Edit" : "Add a filter"}</button>` : ""}${layer.where ? `<button type="button" class="dash-link" data-clear-layer-filter="${escapeHtml(layer.uid)}">Clear</button>` : ""}</span></li>`).join("")}</ul>` : `<p class="dash-muted">No layers on the map can be filtered.</p>`;
      const filtered = doc.widgets.filter((widget) => widget.filter);
      const widgetFilters = filtered.length ? `<ul class="dash-list">${filtered.map((widget) => {
        const source = doc.dataSources.find((item) => item.id === widget.dataSourceId);
        const entry = this.registry.get(widget.type);
        return `<li><strong>${escapeHtml(widget.config?.title || entry?.displayName || widget.type)}</strong><small>${escapeHtml(widgetFilterLabel(widget.filter, resolveLayer(source, layers)?.fields || []))}</small><span class="dash-actions"><button type="button" class="dash-link" data-edit-widget-filter="${escapeHtml(widget.id)}">Edit</button><button type="button" class="dash-link" data-clear-widget-filter="${escapeHtml(widget.id)}">Clear</button></span></li>`;
      }).join("")}</ul>` : `<p class="dash-muted">None. Select a widget to filter it on its own.</p>`;
      panel.innerHTML = `<h4>Map layer filters</h4><p class="dash-muted dash-small">Set on the map. Each one limits the map and every widget that uses that layer.</p>${layerFilters}
        <h4>Widget filters</h4>${widgetFilters}
        <h4>Dashboard filters</h4>${doc.filters.length ? `<ul class="dash-list">${doc.filters.map((filter) => `<li><strong>${escapeHtml(filter.field)} = ${escapeHtml(filter.label)}</strong><small>${escapeHtml(doc.dataSources.find((source) => source.id === filter.sourceId)?.title || "")}${filter.owner ? " · set by a widget" : ""}</small><button type="button" class="dash-link" data-clear-filter="${escapeHtml(filter.id)}">Remove</button></li>`).join("")}</ul><button type="button" class="dash-button" data-clear-all>Clear filters</button>` : `<p class="dash-muted">None. Click a bar or choose a value in a filter widget.</p>`}
        <h4>Interactions</h4><label class="dash-check"><input type="checkbox" data-crossfilter${crossfilter?.enabled !== false ? " checked" : ""} /> Clicking a chart filters the map and other widgets</label>
        <p class="dash-muted dash-small">Selecting a table row always finds the record on the map; clicking a map feature selects its table row.</p>`;
      panel.onclick = (event) => {
        const id = event.target.closest("[data-clear-filter]")?.dataset.clearFilter;
        if (id) this.#run("dashboard.clearFilters", { id });
        if (event.target.closest("[data-clear-all]")) this.#run("dashboard.clearFilters", {});
        const edit = event.target.closest("[data-edit-layer-filter]")?.dataset.editLayerFilter;
        if (edit) this.editLayerFilter?.(edit);
        const clear = event.target.closest("[data-clear-layer-filter]")?.dataset.clearLayerFilter;
        if (clear) this.#clearLayerFilter(clear);
        const editWidget = event.target.closest("[data-edit-widget-filter]")?.dataset.editWidgetFilter;
        if (editWidget) { this.#reveal(editWidget); this.#setPanel("right", true); requestAnimationFrame(() => requestAnimationFrame(() => this.$("[data-widget-filter]")?.scrollIntoView({ block: "nearest", behavior: "smooth" }))); }
        const clearWidget = event.target.closest("[data-clear-widget-filter]")?.dataset.clearWidgetFilter;
        if (clearWidget) this.#run("dashboard.setWidgetFilter", { widgetId: clearWidget, conditions: [] });
      };
      panel.querySelector("[data-crossfilter]")?.addEventListener("change", (event) => this.#run("dashboard.setInteraction", { id: "crossfilter", enabled: event.target.checked }));
    }
  }

  // --- right panel: the selected widget's settings ------------------------------

  #renderRight(widgetId) {
    const panel = this.$("[data-right]");
    const doc = this.session.dashboard;
    const widget = doc.widgets.find((item) => item.id === widgetId);
    if (!widget) {
      const outline = doc.widgets.map((item) => {
        const entry = this.registry.get(item.type);
        const problem = widgetNeedsSetup(item, this.registry);
        return `<li><button type="button" class="dash-outline__item" data-pick="${escapeHtml(item.id)}"${problem ? ` title="${escapeHtml(problem)}"` : ""}>${typeIcon(entry, item.type)}<span>${escapeHtml(item.config?.title || entry?.displayName || item.type)}</span>${problem ? '<em>Needs setup</em>' : ""}</button></li>`;
      }).join("");
      panel.innerHTML = `<h3>Dashboard</h3><h4>Details</h4><label class="dash-field"><span>Description</span><textarea rows="3" maxlength="2000" data-meta="description" placeholder="What this dashboard shows">${escapeHtml(doc.description)}</textarea></label><label class="dash-field"><span>Source attribution</span><input type="text" maxlength="500" data-meta="attribution" placeholder="Who the data comes from" value="${escapeHtml(doc.attribution)}" /></label><h4>Widgets</h4>${outline ? `<ul class="dash-outline">${outline}</ul><p class="dash-hint">Select a widget, here or on the canvas, to change its data and settings.</p>` : '<p class="dash-hint">Widgets you add are listed here.</p>'}`;
      panel.querySelectorAll("[data-meta]").forEach((input) => input.addEventListener("change", () => this.#run("dashboard.updateMetadata", { [input.dataset.meta]: input.value })));
      panel.onclick = (event) => { const id = event.target.closest("[data-pick]")?.dataset.pick; if (id) this.renderer.select(id); };
      return;
    }
    const entry = this.registry.get(widget.type);
    const layers = this.layers();
    const source = doc.dataSources.find((item) => item.id === widget.dataSourceId);
    const fields = resolveLayer(source, layers)?.fields || [];
    const mobile = doc.pages[0].layouts.mobile[widget.id] || {};
    const control = (key, schema) => {
      const value = widget.config?.[key] ?? "";
      const id = `dash-cfg-${key}`;
      if (schema.format === "field") return `<label class="dash-field" for="${id}"><span>${escapeHtml(schema.title)}</span><select id="${id}" data-config="${key}"><option value="">Choose…</option>${fields.map((field) => `<option value="${escapeHtml(field.name)}"${field.name === value ? " selected" : ""}>${escapeHtml(field.alias && field.alias !== field.name ? `${field.alias} (${field.name})` : field.name)}</option>`).join("")}${value && !fields.some((field) => field.name === value) ? `<option value="${escapeHtml(value)}" selected>${escapeHtml(value)} (not found)</option>` : ""}</select></label>`;
      if (schema.enum) return `<label class="dash-field" for="${id}"><span>${escapeHtml(schema.title)}</span><select id="${id}" data-config="${key}">${schema.enum.map((option) => `<option${option === value ? " selected" : ""}>${option}</option>`).join("")}</select></label>`;
      if (schema.type === "boolean") return `<label class="dash-check"><input type="checkbox" data-config="${key}" data-kind="boolean"${value !== false ? " checked" : ""} /> ${escapeHtml(schema.title)}</label>`;
      if (schema.type === "integer" || schema.type === "number") return `<label class="dash-field" for="${id}"><span>${escapeHtml(schema.title)}</span><input id="${id}" type="number" data-config="${key}" data-kind="number" value="${escapeHtml(value)}"${schema.minimum != null ? ` min="${schema.minimum}"` : ""}${schema.maximum != null ? ` max="${schema.maximum}"` : ""} /></label>`;
      if (schema.maxLength > 500) return `<label class="dash-field" for="${id}"><span>${escapeHtml(schema.title)}</span><textarea id="${id}" rows="${key === "markdown" ? 8 : 3}" data-config="${key}" maxlength="${schema.maxLength}">${escapeHtml(value)}</textarea></label>`;
      return `<label class="dash-field" for="${id}"><span>${escapeHtml(schema.title)}</span><input id="${id}" type="${schema.format === "uri" ? "url" : "text"}" data-config="${key}" maxlength="${schema.maxLength || 160}" value="${escapeHtml(value)}" /></label>`;
    };
    const dataPicker = entry?.needsData ? `<label class="dash-field" for="dash-cfg-source"><span>Data</span><select id="dash-cfg-source" data-source><option value="">Choose…</option>${doc.dataSources.map((item) => `<option value="src:${escapeHtml(item.id)}"${item.id === widget.dataSourceId ? " selected" : ""}>${escapeHtml(item.title)}</option>`).join("")}${layers.filter((layer) => layer.queryable && !doc.dataSources.some((item) => resolveLayer(item, [layer]))).map((layer) => `<option value="layer:${escapeHtml(layer.uid)}">${escapeHtml(layer.title)} (map layer)</option>`).join("")}</select></label>${source && !resolveLayer(source, layers) ? `<p class="dash-muted dash-small">“${escapeHtml(source.title)}” isn't on the map, so its fields can't be listed.</p>` : ""}` : "";
    const problem = widgetNeedsSetup(widget, this.registry);
    panel.innerHTML = `<h3>${typeIcon(entry, widget.type)}${escapeHtml(entry?.displayName || widget.type)}<button type="button" class="dash-icon-button" data-done title="Back to the dashboard's settings" aria-label="Back to the dashboard's settings">×</button></h3>
      ${widget.unsupported ? `<p class="dash-muted">This widget came from a newer version of GISMap Online. Its settings are kept and saved unchanged.</p>` : `${problem ? `<p class="dash-callout">${escapeHtml(problem)}</p>` : ""}${dataPicker}${Object.entries(entry.configSchema.properties).filter(([, schema]) => !schema.hidden).map(([key, schema]) => control(key, schema)).join("")}${STORY_TYPES.includes(widget.type) ? this.#storySettings(widget) : ""}${this.#widgetFilterSettings(widget, entry, source, fields)}`}
      <h4>On phones</h4>
      <label class="dash-check"><input type="checkbox" data-mobile-hidden${mobile.hidden ? " checked" : ""} /> Hide on phones</label>
      <label class="dash-field"><span>Position on phones</span><input type="number" min="1" max="${doc.widgets.length}" data-mobile-order value="${(mobile.order ?? 0) + 1}" /></label>
      <p class="dash-muted dash-small">${this.device === "mobile" ? "You're previewing the phone layout." : "Switch the device preview to Mobile to see the phone layout."}</p>
      <hr /><button type="button" class="dash-button dash-button--danger" data-remove>${icon("remove")}Remove widget</button>`;
    panel.onclick = (event) => {
      if (event.target.closest("[data-remove]")) this.#removeWidget(widget.id);
      if (event.target.closest("[data-done]")) this.renderer.select(null);
      if (event.target.closest("[data-story-sync]")) {
        const result = this.#run("dashboard.syncStory", { widgetId: widget.id });
        if (result.ok) this.#toast(result.result.changed.length ? "Updated from the map." : "Already up to date.");
      }
    };
    panel.querySelector("[data-source]")?.addEventListener("change", (event) => {
      const [kind, id] = event.target.value.split(/:(.*)/s);
      if (!id) return;
      this.#run("dashboard.bindData", kind === "layer" ? { widgetId: widget.id, layer: id } : { widgetId: widget.id, dataSourceId: id });
    });
    panel.querySelectorAll("[data-config]").forEach((input) => input.addEventListener("change", () => {
      const key = input.dataset.config;
      let value = input.dataset.kind === "boolean" ? input.checked : input.dataset.kind === "number" ? (input.value === "" ? null : Number(input.value)) : input.value;
      if (value === "" && input.tagName === "SELECT") value = null;
      const result = this.#run("dashboard.updateWidget", { widgetId: widget.id, config: { [key]: value } });
      if (result.ok && key === "follow" && value === true) this.session.dispatch("dashboard.syncStory", { widgetId: widget.id });
    }));
    this.#mountWidgetFilter(panel, widget, source, fields);
    panel.querySelector("[data-mobile-hidden]")?.addEventListener("change", (event) => this.#run("dashboard.setLayout", { widgetId: widget.id, device: "mobile", hidden: event.target.checked }));
    panel.querySelector("[data-mobile-order]")?.addEventListener("change", (event) => this.#run("dashboard.setLayout", { widgetId: widget.id, device: "mobile", order: Math.max(0, Number(event.target.value) - 1) }));
  }

  /** The widget's own filter: the map's condition builder, applied with a button. */
  #widgetFilterSettings(widget, entry, source, fields) {
    if (!entry?.needsData || STORY_TYPES.includes(widget.type)) return "";
    const intro = '<h4>Widget filter</h4><p class="dash-muted dash-small">Narrows only this widget, on top of the map layer\'s filter and the dashboard filters.</p>';
    if (!source || !fields.length) return `${intro}<p class="dash-muted dash-small">Connect this widget to a layer on the map to filter it.</p>`;
    return `${intro}<div class="dash-widget-filter" data-widget-filter></div><div class="dash-widget-filter__actions"><button type="button" class="dash-button" data-widget-filter-apply>Apply filter</button>${widget.filter ? '<button type="button" class="dash-link" data-widget-filter-clear>Clear</button>' : ""}</div>`;
  }

  #mountWidgetFilter(panel, widget, source, fields) {
    const host = panel.querySelector("[data-widget-filter]");
    if (!host) return;
    const usable = fields.filter((field) => field.name && !/geometry|blob|raster/i.test(field.type || ""));
    const handle = this.mapController.getLayer?.(resolveLayer(source, this.layers())?.uid);
    const builder = createFilterBuilder({
      host, fields: usable,
      conditions: widget.filter?.conditions || [],
      logic: widget.filter?.logic || "and",
      addLabel: widget.filter ? "Add condition" : "Add a condition",
      valuesFor: async (name) => handle ? (await this.mapController.distinctValues(handle, name).catch(() => ({ values: [] }))).values || [] : [],
    });
    panel.querySelector("[data-widget-filter-apply]")?.addEventListener("click", () => {
      if (!builder.conditions.length && !widget.filter) { builder.addCondition(); return; }
      const result = this.#run("dashboard.setWidgetFilter", { widgetId: widget.id, conditions: builder.conditions, logic: builder.logic });
      if (result.ok) this.#toast(builder.conditions.length ? "Widget filter applied." : "Widget filter removed.", 2500);
    });
    panel.querySelector("[data-widget-filter-clear]")?.addEventListener("click", () => {
      if (this.#run("dashboard.setWidgetFilter", { widgetId: widget.id, conditions: [] }).ok) this.#toast("Widget filter removed. Undo brings it back.", 3000);
    });
  }

  /** Where a story widget's places come from, and a button to re-read them. */
  #storySettings(widget) {
    const what = { bookmarks: "bookmarks (the Bookmarks panel)", tour: "tour (Modes › Tours mode)", briefing: "briefing (Modes › Briefing mode)" }[widget.type];
    const count = widget.config.stops?.length || 0;
    const layer = widget.type === "briefing" ? this.session.dashboard.dataSources.find((item) => item.id === widget.dataSourceId) : null;
    return `<h4>Places</h4><p class="dash-muted dash-small">${count} from this map's ${what}. ${widget.config.follow !== false ? "Changes there show here while the dashboard is open." : "Following is off: the list stays as it is."} Exported dashboards keep a copy.</p>${widget.type === "briefing" ? `<p class="dash-muted dash-small">${layer ? `Facts and figures read “${escapeHtml(layer.title)}”.` : "Its layer isn't on the map, so facts and figures can't be shown."}</p>` : ""}<button type="button" class="dash-button" data-story-sync>Update from the map</button>`;
  }

  #duplicateWidget(widgetId) {
    const widget = this.session.dashboard.widgets.find((item) => item.id === widgetId);
    if (!widget) return;
    const { x, y, w, h } = this.session.dashboard.pages[0].layouts.desktop[widgetId] || {};
    const result = this.#run("dashboard.addWidget", { type: widget.type, config: structuredClone(widget.config || {}), ...(widget.dataSourceId ? { dataSourceId: widget.dataSourceId } : {}), ...(w ? { cell: { x, y: y + h, w, h } } : {}) });
    if (result.ok && widget.filter) this.session.dispatch("dashboard.setWidgetFilter", { widgetId: result.result.widgetId, ...structuredClone(widget.filter) });
    if (result.ok) this.#reveal(result.result.widgetId);
  }

  #reveal(widgetId) {
    requestAnimationFrame(() => { this.renderer.select(widgetId); this.root.querySelector(`[data-widget-id="${widgetId}"]`)?.scrollIntoView({ block: "nearest", behavior: "smooth" }); });
  }

  #removeWidget(widgetId) {
    const result = this.#run("dashboard.removeWidget", { widgetId });
    if (result.ok) this.#toast("Widget removed. Undo brings it back.");
  }

  /** The command dispatcher, for agents driving the open studio. */
  dispatch(name, args = {}) {
    if (name in STUDIO_COMMANDS) return this.#studioCommand(name, args);
    const result = this.session.dispatch(name, args);
    if (name === "dashboard.describe" && result.ok) result.result.commands = { ...result.result.commands, ...Object.fromEntries(Object.entries(STUDIO_COMMANDS).map(([key, spec]) => [key, spec.description])) };
    return result;
  }
  get commands() { return { ...DASHBOARD_COMMANDS, ...STUDIO_COMMANDS }; }

  // --- bookmarks, tour and briefing ------------------------------------------------

  /** The project's stories, with the briefing's layer resolved to a map layer uid. */
  #stories() {
    if (!this.projectManager?.current) return null;
    const stories = projectStories(this.projectManager.current);
    const layer = stories.briefing.length && this.mapController.isReady?.() ? findStoryLayer(this.mapController, stories.briefingLayer) : null;
    return { ...stories, briefingLayerUid: layer?.uid || null };
  }

  #queueStorySync() {
    clearTimeout(this.#storySync);
    this.#storySync = setTimeout(() => {
      if (!this.started || !this.session.dashboard.widgets.some((widget) => STORY_TYPES.includes(widget.type))) return;
      this.session.dispatch("dashboard.syncStory", {});
    }, 150);
  }

  /** What story widgets use to move the map, read a slide's layer and save bookmarks. */
  #storyApi() {
    return {
      showStop: async (widget, stop, { reducedMotion = false } = {}) => {
        let layer = null;
        if (stop.featureId && widget.dataSourceId) {
          const source = this.session.dashboard.dataSources.find((item) => item.id === widget.dataSourceId);
          const dataset = source ? await this.data.records(source, null).catch(() => null) : null;
          if (dataset?.layer) layer = { ...dataset.layer, objectIdField: dataset.objectIdField || dataset.layer.objectIdField };
        }
        return goToStop({ mapController: this.mapController, stop, layer, basemapIds: BASEMAP_IDS, reducedMotion });
      },
      saveBookmark: async (name) => { const result = this.#studioCommand("dashboard.saveBookmark", { name }); return result.ok ? { ok: true, ...result.result } : result; },
    };
  }

  #studioCommand(name, args) {
    const spec = STUDIO_COMMANDS[name];
    if (args == null || typeof args !== "object" || Array.isArray(args)) return { ok: false, error: `${name} takes an object of arguments.` };
    const unknown = Object.keys(args).filter((key) => !(key in spec.input.properties));
    if (unknown.length) return { ok: false, error: `${name} doesn't take: ${unknown.join(", ")}.`, hint: `It takes: ${Object.keys(spec.input.properties).join(", ")}.` };
    if (name === "dashboard.saveBookmark") {
      if (typeof this.projectManager?.addBookmark !== "function") return { ok: false, error: "There's no GISMap project to save the bookmark in." };
      const bookmark = this.projectManager.addBookmark(bookmarkFromView(this.mapController, typeof args.name === "string" ? args.name : ""));
      this.#queueStorySync();
      return { ok: true, result: { id: bookmark?.id || null, name: bookmark?.name || "" } };
    }
    const widget = this.session.dashboard.widgets.find((item) => item.id === args.widgetId);
    if (!widget || !STORY_TYPES.includes(widget.type)) return { ok: false, error: `There is no Bookmarks, Tour or Briefing widget “${args.widgetId}”.`, hint: "Call dashboard.describe for the widget ids." };
    const stops = widget.config.stops || [];
    const index = args.stopId != null ? stops.findIndex((stop) => stop.id === args.stopId) : Number.isInteger(args.index) ? args.index : -1;
    if (index < 0 || index >= stops.length) return { ok: false, error: `That widget has no place ${args.stopId != null ? `“${args.stopId}”` : `at index ${args.index}`}.`, hint: `It has ${stops.length}: ${stops.slice(0, 20).map((stop) => stop.id).join(", ")}.` };
    // The widget shows it (its current place, linked selection); without the widget on screen, the map still moves.
    const body = this.root.querySelector(`[data-widget-id="${CSS.escape(widget.id)}"] .dash-widget__body`);
    // dispatchEvent returns false when the widget took it (preventDefault).
    const handled = body ? !body.dispatchEvent(new CustomEvent("dash-story-show", { detail: { index }, cancelable: true })) : false;
    if (!handled) this.#storyApi().showStop(widget, stops[index]).catch(() => {});
    return { ok: true, result: { stopId: stops[index].id, index } };
  }

  close() {
    clearTimeout(this.#autosave);
    if (this.started && !this.viewing) this.library.put(this.session.dashboard).catch(() => {});
    this.#unsubscribe?.();
    this.document.removeEventListener("keydown", this.#keydown);
    [this.#narrow, this.#single].forEach((query) => query?.removeEventListener?.("change", this.#onNarrow));
    this.#phone?.removeEventListener?.("change", this.#onPhone);
    clearTimeout(this.#storySync);
    clearTimeout(this.#layerSync);
    this.#layerSubscriptions.forEach((subscription) => subscription?.remove?.());
    this.#storySubscriptions.forEach((subscription) => subscription?.remove?.());
    this.renderer.destroy();
    this.mapHost.detach();
    this.data.destroy();
    this.root.remove();
    this.document.body.classList.remove("dashboard-studio-open");
    restoreMapSnapshot(this.mapController, this.savedMap);
    if (this.savedView) Promise.resolve(this.mapController.restoreView?.(this.savedView)).catch(() => {});
    open = null;
    this.events?.publish?.("dashboard:closed", {});
  }
}
