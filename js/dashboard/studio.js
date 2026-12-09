// Dashboard Studio: the editing workspace (spec §5). Loaded on demand from
// GISMap Online's Project and Modes menus. Everything the toolbar, panels and
// canvas do goes through the DashboardSession command dispatcher, so the
// editor, templates and agents share one validated path.
import { DashboardSession, DASHBOARD_COMMANDS, resolveLayer, widgetNeedsSetup } from "./commands.js?v=0.1.0-dashboard3";
import { DashboardData } from "./data.js?v=0.1.0-dashboard3";
import { DashboardRenderer, escapeHtml } from "./renderer.js?v=0.1.0-dashboard3";
import { DASHBOARD_FILE_EXTENSION, parseDashboard, THEMES } from "./schema.js?v=0.1.0-dashboard3";
import { DashboardLibrary } from "./storage.js?v=0.1.0-dashboard3";
import { BUILT_IN_TEMPLATES } from "./templates.js?v=0.1.0-dashboard3";
import { createWidgetRegistry } from "./widgets.js?v=0.1.0-dashboard3";

const THEME_LABELS = { gismap: "GISMap", light: "Light", dark: "Dark", "high-contrast": "High contrast" };
let open = null;

/** The live map's layers as plain data for the session and data manager. */
function mapLayers(mapController) {
  if (!mapController?.isReady?.()) return [];
  return mapController.getLayers().map((handle) => {
    const config = mapController.getLayerConfig(handle) || {};
    return { uid: handle.uid, title: handle.title || config.title || "Layer", url: config.url || null, fileName: config.fileName || null, serviceLayerId: config.layerId ?? null, queryable: Boolean(handle.queryable), fields: (handle.fields || []).map(({ name, alias, type }) => ({ name, alias, type })), objectIdField: handle.objectIdField || null };
  });
}

/** Moves the live map into a dashboard widget, and back. */
function createMapHost(documentRef, mapController) {
  let home = null;
  const resize = () => requestAnimationFrame(() => mapController.resize?.());
  return {
    attach(element) {
      const map = documentRef.querySelector("#viewDiv");
      if (!map) throw new Error("The map isn't available.");
      if (!home) home = { parent: map.parentElement, next: map.nextSibling };
      element.append(map);
      resize();
    },
    detach() {
      const map = documentRef.querySelector("#viewDiv");
      if (map && home) home.parent.insertBefore(map, home.next);
      home = null;
      resize();
    },
  };
}

/**
 * Opens Dashboard Studio. `intent`: "start" (choose how to begin), "from-map",
 * "templates", "library" or "import". Returns the studio, or the one already open.
 */
export async function openDashboardStudio({ mapController, projectManager, events, documentRef = document, intent = "start" } = {}) {
  if (open) { open.focus(intent); return open; }
  open = new DashboardStudio({ mapController, projectManager, events, documentRef });
  await open.start(intent);
  return open;
}

export function dashboardStudioOpen() { return open; }

class DashboardStudio {
  #autosave = null;
  #toastTimer = null;
  #unsubscribe = null;
  #keydown = null;

  constructor({ mapController, projectManager, events, documentRef }) {
    Object.assign(this, { mapController, projectManager, events, document: documentRef });
    this.registry = createWidgetRegistry();
    this.layers = () => mapLayers(mapController);
    this.session = new DashboardSession({ registry: this.registry, layers: this.layers, mapState: () => ({ view: mapController.getViewState?.() || null, basemap: mapController.getBasemapId?.() || null, projectName: projectManager?.current?.name || null }) });
    this.data = new DashboardData({ mapController, layers: this.layers, documentRef });
    this.library = new DashboardLibrary();
    this.mapHost = createMapHost(documentRef, mapController);
    this.savedView = mapController.getViewState?.() || null;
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
      link.href = new URL("../../css/dashboard.css?v=0.1.0-dashboard3", import.meta.url).href;
      link.dataset.dashboardCss = "";
      this.document.head.append(link);
    }
    const root = this.document.createElement("div");
    root.className = "dash-studio";
    root.setAttribute("role", "dialog");
    root.setAttribute("aria-modal", "true");
    root.setAttribute("aria-label", "Dashboard Studio");
    root.innerHTML = `
      <header class="dash-bar">
        <span class="dash-bar__brand" aria-hidden="true">▦</span>
        <label class="dash-bar__title"><span class="dash-sr-only">Dashboard title</span><input type="text" maxlength="160" data-title /></label>
        <span class="dash-bar__saved" data-saved aria-live="polite"></span>
        <span class="dash-bar__group">
          <button type="button" class="dash-icon-button" data-undo title="Undo (Ctrl+Z)" aria-label="Undo">↶</button>
          <button type="button" class="dash-icon-button" data-redo title="Redo (Ctrl+Shift+Z)" aria-label="Redo">↷</button>
        </span>
        <span class="dash-segmented" role="group" aria-label="Device preview">
          <button type="button" data-device="desktop" aria-pressed="true">Desktop</button>
          <button type="button" data-device="mobile" aria-pressed="false">Mobile</button>
        </span>
        <button type="button" class="dash-button" data-mode-toggle aria-pressed="false">Preview</button>
        <label class="dash-bar__theme"><span>Theme</span><select data-theme>${THEMES.map((theme) => `<option value="${theme}">${THEME_LABELS[theme]}</option>`).join("")}</select></label>
        <span class="dash-bar__group">
          <button type="button" class="dash-button" data-library>Dashboards</button>
          <button type="button" class="dash-button" data-import>Import</button>
          <button type="button" class="dash-button" data-export>Export</button>
        </span>
        <button type="button" class="dash-button dash-button--primary" data-exit>Exit to map</button>
      </header>
      <div class="dash-body">
        <aside class="dash-side dash-side--left" aria-label="Dashboard tools">
          <nav class="dash-tabs" role="tablist">
            <button type="button" role="tab" data-tab="widgets">Widgets</button>
            <button type="button" role="tab" data-tab="data">Data</button>
            <button type="button" role="tab" data-tab="templates">Templates</button>
            <button type="button" role="tab" data-tab="filters">Filters <span data-filter-count></span></button>
          </nav>
          <div class="dash-side__content" data-left role="tabpanel"></div>
          <button type="button" class="dash-side__collapse" data-collapse="left" aria-label="Collapse the tools panel" title="Collapse">‹</button>
        </aside>
        <main class="dash-canvas"><div class="dash-filterbar" data-filterbar hidden></div><div class="dash-canvas__page" data-canvas></div></main>
        <aside class="dash-side dash-side--right" aria-label="Widget settings">
          <div class="dash-side__content" data-right></div>
          <button type="button" class="dash-side__collapse" data-collapse="right" aria-label="Collapse the settings panel" title="Collapse">›</button>
        </aside>
      </div>
      <div class="dash-toast" role="status" aria-live="polite" hidden></div>
      <input type="file" accept="${DASHBOARD_FILE_EXTENSION},application/json" data-file hidden />`;
    this.root = root;
    this.$ = (selector) => root.querySelector(selector);
    this.document.body.append(root);
    this.document.body.classList.add("dashboard-studio-open");

    this.renderer = new DashboardRenderer({ host: this.$("[data-canvas]"), session: this.session, registry: this.registry, data: this.data, mapController: this.mapController, mapHost: this.mapHost, appEvents: this.events, mode: "edit", device: "desktop", onSelect: (id) => this.#renderRight(id) });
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
    $("[data-export]").addEventListener("click", () => this.#export());
    $("[data-import]").addEventListener("click", () => $("[data-file]").click());
    $("[data-file]").addEventListener("change", (event) => { const [file] = event.target.files; event.target.value = ""; if (file) this.#import(file); });
    $("[data-library]").addEventListener("click", () => this.#showStart("library"));
    $("[data-exit]").addEventListener("click", () => this.close());
    this.root.querySelectorAll("[data-tab]").forEach((button) => button.addEventListener("click", () => { this.leftTab = button.dataset.tab; this.#renderLeft(); }));
    this.root.querySelectorAll("[data-collapse]").forEach((button) => button.addEventListener("click", () => {
      const side = button.closest(".dash-side");
      const collapsed = side.classList.toggle("is-collapsed");
      button.textContent = (button.dataset.collapse === "left") === collapsed ? "›" : "‹";
      requestAnimationFrame(() => this.mapController.resize?.());
    }));
    this.#wireCanvas();
    this.#keydown = (event) => {
      if (!this.root.isConnected) return;
      const typing = event.target.closest?.("input, textarea, select, [contenteditable]");
      const mod = event.metaKey || event.ctrlKey;
      if (mod && event.key.toLowerCase() === "z" && !typing) { event.preventDefault(); event.shiftKey ? this.session.redo() : this.session.undo(); return; }
      if (mod && event.key.toLowerCase() === "y" && !typing) { event.preventDefault(); this.session.redo(); return; }
      const selected = this.renderer.selectedId;
      if (!selected || typing || this.mode !== "edit" || !event.target.closest?.(".dash-canvas")) return;
      if (event.key === "Delete" || event.key === "Backspace") { event.preventDefault(); this.#removeWidget(selected); return; }
      const arrows = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
      if (!arrows[event.key] || this.device !== "desktop") return;
      event.preventDefault();
      const [dx, dy] = arrows[event.key];
      const cell = this.session.dashboard.pages[0].layouts.desktop[selected];
      const next = event.shiftKey ? { w: cell.w + dx, h: cell.h + dy } : { x: cell.x + dx, y: Math.max(0, cell.y + dy) };
      this.#run("dashboard.setLayout", { widgetId: selected, cell: next });
      requestAnimationFrame(() => this.root.querySelector(`[data-widget-id="${selected}"]`)?.focus());
    };
    this.document.addEventListener("keydown", this.#keydown);
  }

  /** Drag a widget by its header; resize it from the corner. One undo step per gesture. */
  #wireCanvas() {
    const canvas = this.$("[data-canvas]");
    canvas.addEventListener("pointerdown", (event) => {
      if (this.mode !== "edit" || this.device !== "desktop" || event.button !== 0) return;
      const frame = event.target.closest("[data-widget-id]");
      const resizing = Boolean(event.target.closest("[data-resize]"));
      if (!frame || (!resizing && (!event.target.closest(".dash-widget__head") || event.target.closest("button, a, input, select")))) return;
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

  async start(intent = "start") {
    if (intent === "from-map") return this.#begin(() => this.#run("dashboard.create", { fromMap: true }));
    if (intent === "import") { this.#showStart("start"); this.$("[data-file]").click(); return; }
    if (intent === "templates") return this.#showStart("templates");
    this.#showStart(intent === "library" ? "library" : "start");
  }

  // --- start screen and library (spec §3) -----------------------------------

  async #showStart(view = "start") {
    this.root.classList.add("is-starting");
    const canvas = this.$("[data-canvas]");
    const layers = this.layers().filter((layer) => layer.queryable);
    let recent = [];
    let storageNote = "";
    try { recent = await this.library.list(); } catch (error) { storageNote = error.message; }
    const card = (action, icon, title, text, disabled = false) => `<button type="button" class="dash-start__card" data-start="${action}"${disabled ? " disabled" : ""}><span aria-hidden="true">${icon}</span><strong>${title}</strong><small>${text}</small></button>`;
    const templates = BUILT_IN_TEMPLATES.filter((template) => template.id !== "blank").map((template) => `<button type="button" class="dash-start__template" data-template="${template.id}"><strong>${escapeHtml(template.title)}</strong><small>${escapeHtml(template.description)}</small></button>`).join("");
    const list = recent.length
      ? `<ul class="dash-library">${recent.map((item) => `<li><button type="button" class="dash-library__open" data-open="${escapeHtml(item.id)}"><strong>${escapeHtml(item.title)}</strong><small>${item.widgets} widget${item.widgets === 1 ? "" : "s"} · ${escapeHtml(new Date(item.updatedAt).toLocaleString())}</small></button><button type="button" class="dash-link" data-duplicate="${escapeHtml(item.id)}">Duplicate</button><button type="button" class="dash-link dash-link--danger" data-delete="${escapeHtml(item.id)}">Delete</button></li>`).join("")}</ul>`
      : `<p class="dash-muted">No saved dashboards yet.</p>`;
    canvas.replaceChildren();
    canvas.insertAdjacentHTML("beforeend", `<section class="dash-start" aria-labelledby="dash-start-title">
      <h2 id="dash-start-title">${view === "library" ? "Your dashboards" : view === "templates" ? "Start from a template" : "Create a dashboard"}</h2>
      ${view === "start" ? `<p class="dash-muted">No account needed. Dashboards are saved in this browser as you work; use Export to keep a copy.</p>
      <div class="dash-start__cards">
        ${card("from-map", "🗺", "From current map", layers.length ? `Map, numbers, charts and a table for “${escapeHtml(layers[0].title)}”.` : "Brings in the map. Add a data layer first for charts and numbers.")}
        ${card("blank", "▢", "Blank dashboard", "An empty canvas and the full widget library.")}
        ${card("templates", "▦", "From template", "Spatial Explorer, Spatial Analytics or Executive layouts.")}
        ${card("ai", "✦", "Create with AI", "Coming soon: describe a dashboard in words. Agents can already use the dashboard commands.", true)}
      </div>` : ""}
      ${view === "templates" ? `<div class="dash-start__templates">${templates}</div>${layers.length ? `<p class="dash-muted">Widgets are bound to “${escapeHtml(layers[0].title)}”; change the data per widget afterwards.</p>` : `<p class="dash-muted">There's no data layer on the map yet, so data widgets will ask you to choose their data.</p>`}` : ""}
      ${view !== "templates" ? `<h3>${view === "library" ? "Saved in this browser" : "Recent dashboards"}</h3>${storageNote ? `<p class="dash-muted">${escapeHtml(storageNote)}</p>` : list}<p class="dash-muted dash-small">Saved dashboards live in this browser's storage. Clearing site data removes them.</p>` : ""}
      ${this.started ? `<p><button type="button" class="dash-link" data-start="back">← Back to the current dashboard</button></p>` : ""}
    </section>`);
    canvas.onclick = async (event) => {
      const start = event.target.closest("[data-start]")?.dataset.start;
      const template = event.target.closest("[data-template]")?.dataset.template;
      const openId = event.target.closest("[data-open]")?.dataset.open;
      const duplicateId = event.target.closest("[data-duplicate]")?.dataset.duplicate;
      const deleteId = event.target.closest("[data-delete]")?.dataset.delete;
      if (start === "from-map") this.#begin(() => this.#run("dashboard.create", { fromMap: true }));
      else if (start === "blank") this.#begin(() => this.#run("dashboard.create", {}));
      else if (start === "templates") this.#showStart("templates");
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

  #changed(reason) {
    this.#refreshChrome();
    if (this.renderer.selectedId && !this.session.dashboard.widgets.some((widget) => widget.id === this.renderer.selectedId)) this.renderer.select(null);
    else this.#renderRight(this.renderer.selectedId);
    if (this.started && reason !== "open") this.#saveSoon();
    if (reason === "open") this.#saveSoon();
  }

  #saveSoon() {
    clearTimeout(this.#autosave);
    this.$("[data-saved]").textContent = "Saving…";
    this.#autosave = setTimeout(async () => {
      try {
        await this.library.put(this.session.dashboard);
        this.$("[data-saved]").textContent = `Saved in this browser · ${new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`;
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
    this.root.dataset.mode = mode;
    const button = this.$("[data-mode-toggle]");
    button.textContent = mode === "edit" ? "Preview" : "Edit";
    button.setAttribute("aria-pressed", String(mode !== "edit"));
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
    this.$("[data-filter-count]").textContent = doc.filters.length ? `(${doc.filters.length})` : "";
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

  // --- left panel ---------------------------------------------------------------

  #renderLeft() {
    this.root.querySelectorAll("[data-tab]").forEach((button) => button.setAttribute("aria-selected", String(button.dataset.tab === this.leftTab)));
    const panel = this.$("[data-left]");
    const doc = this.session.dashboard;
    const layers = this.layers();
    if (this.leftTab === "widgets") {
      const groups = Map.groupBy ? Map.groupBy(this.registry.list(), (entry) => entry.category) : this.registry.list().reduce((map, entry) => map.set(entry.category, [...(map.get(entry.category) || []), entry]), new Map());
      panel.innerHTML = `<p class="dash-muted dash-small">Click to add. Drag a widget by its title bar; resize from its corner. Arrow keys move the selected widget; Shift + arrows resize.</p>${[...groups].map(([category, entries]) => `<h4>${escapeHtml(category)}</h4><div class="dash-palette">${entries.map((entry) => `<button type="button" class="dash-palette__item" data-add="${entry.type}" title="${escapeHtml(entry.description)}"><span aria-hidden="true">${entry.icon}</span>${escapeHtml(entry.displayName)}</button>`).join("")}</div>`).join("")}`;
      panel.onclick = (event) => {
        const type = event.target.closest("[data-add]")?.dataset.add;
        if (!type) return;
        const result = this.#run("dashboard.addWidget", { type });
        if (result.ok) requestAnimationFrame(() => { this.renderer.select(result.result.widgetId); this.root.querySelector(`[data-widget-id="${result.result.widgetId}"]`)?.scrollIntoView({ block: "nearest", behavior: "smooth" }); });
      };
    } else if (this.leftTab === "data") {
      const used = new Set(doc.dataSources.map((source) => resolveLayer(source, layers)?.uid).filter(Boolean));
      panel.innerHTML = `<h4>In this dashboard</h4>${doc.dataSources.length ? `<ul class="dash-list">${doc.dataSources.map((source) => { const layer = resolveLayer(source, layers); return `<li><strong>${escapeHtml(source.title)}</strong><small>${layer ? `On the map · ${layer.fields.length} fields` : "Not on the map: add this layer in GISMap Online"}</small><button type="button" class="dash-link" data-refresh="${escapeHtml(source.id)}"${layer ? "" : " disabled"}>Refresh</button></li>`; }).join("")}</ul>` : `<p class="dash-muted">No data yet.</p>`}
        <h4>Layers on the map</h4>${layers.length ? `<ul class="dash-list">${layers.map((layer) => `<li><strong>${escapeHtml(layer.title)}</strong><small>${layer.queryable ? `${layer.fields.length} fields` : "Display only: its records can't be queried"}</small>${layer.queryable && !used.has(layer.uid) ? `<button type="button" class="dash-link" data-use-layer="${escapeHtml(layer.uid)}">Add a table</button>` : ""}</li>`).join("")}</ul>` : `<p class="dash-muted">The map has no layers. Exit to the map and use the Data menu to add a file or service.</p>`}`;
      panel.onclick = (event) => {
        const refresh = event.target.closest("[data-refresh]")?.dataset.refresh;
        const use = event.target.closest("[data-use-layer]")?.dataset.useLayer;
        if (refresh) { this.data.invalidate(doc.dataSources.find((source) => source.id === refresh)); this.renderer.render("refresh"); this.#toast("Refreshing…", 1500); }
        if (use) this.#run("dashboard.addWidget", { type: "table", layer: use, config: { title: layers.find((layer) => layer.uid === use)?.title || "Records" } });
      };
    } else if (this.leftTab === "templates") {
      panel.innerHTML = `<p class="dash-muted dash-small">Applying a template replaces this page's widgets (Undo brings them back).</p>${BUILT_IN_TEMPLATES.map((template) => `<button type="button" class="dash-start__template" data-apply="${template.id}"><strong>${escapeHtml(template.title)}</strong><small>${escapeHtml(template.description)}</small></button>`).join("")}`;
      panel.onclick = (event) => {
        const id = event.target.closest("[data-apply]")?.dataset.apply;
        if (!id) return;
        const result = this.#run("dashboard.applyTemplate", { templateId: id, ...(doc.dataSources.length ? {} : layers.find((layer) => layer.queryable) ? { layer: layers.find((layer) => layer.queryable).uid } : {}) });
        if (result.ok && result.result.unresolved.length) this.#toast(`${result.result.unresolved.length} setting${result.result.unresolved.length === 1 ? "" : "s"} had no matching field; those widgets say what they need.`);
      };
    } else {
      const crossfilter = doc.interactions.find((item) => item.id === "crossfilter");
      panel.innerHTML = `<h4>Active filters</h4>${doc.filters.length ? `<ul class="dash-list">${doc.filters.map((filter) => `<li><strong>${escapeHtml(filter.field)} = ${escapeHtml(filter.label)}</strong><small>${escapeHtml(doc.dataSources.find((source) => source.id === filter.sourceId)?.title || "")}${filter.owner ? " · set by a widget" : ""}</small><button type="button" class="dash-link" data-clear-filter="${escapeHtml(filter.id)}">Remove</button></li>`).join("")}</ul><button type="button" class="dash-button" data-clear-all>Clear filters</button>` : `<p class="dash-muted">None. Click a bar or choose a value in a filter widget.</p>`}
        <h4>Interactions</h4><label class="dash-check"><input type="checkbox" data-crossfilter${crossfilter?.enabled !== false ? " checked" : ""} /> Clicking a chart filters the map and other widgets</label>
        <p class="dash-muted dash-small">Selecting a table row always finds the record on the map; clicking a map feature selects its table row.</p>`;
      panel.onclick = (event) => {
        const id = event.target.closest("[data-clear-filter]")?.dataset.clearFilter;
        if (id) this.#run("dashboard.clearFilters", { id });
        if (event.target.closest("[data-clear-all]")) this.#run("dashboard.clearFilters", {});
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
      const problems = doc.widgets.map((item) => [item, widgetNeedsSetup(item, this.registry)]).filter(([, problem]) => problem);
      panel.innerHTML = `<h3>Dashboard</h3><label class="dash-field"><span>Description</span><textarea rows="3" maxlength="2000" data-meta="description">${escapeHtml(doc.description)}</textarea></label><label class="dash-field"><span>Source attribution</span><input type="text" maxlength="500" data-meta="attribution" value="${escapeHtml(doc.attribution)}" /></label>${problems.length ? `<h4>Needs setup</h4><ul class="dash-list">${problems.map(([item, problem]) => `<li><button type="button" class="dash-link" data-pick="${item.id}">${escapeHtml(item.config?.title || this.registry.get(item.type)?.displayName || item.type)}</button><small>${escapeHtml(problem)}</small></li>`).join("")}</ul>` : ""}<p class="dash-muted dash-small">Select a widget to change its data and settings.</p>`;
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
    panel.innerHTML = `<h3><span aria-hidden="true">${entry?.icon || "?"}</span> ${escapeHtml(entry?.displayName || widget.type)}</h3>
      ${widget.unsupported ? `<p class="dash-muted">This widget came from a newer version of GISMap Online. Its settings are kept and saved unchanged.</p>` : `${problem ? `<p class="dash-callout">${escapeHtml(problem)}</p>` : ""}${dataPicker}${Object.entries(entry.configSchema.properties).map(([key, schema]) => control(key, schema)).join("")}`}
      <h4>On phones</h4>
      <label class="dash-check"><input type="checkbox" data-mobile-hidden${mobile.hidden ? " checked" : ""} /> Hide on phones</label>
      <label class="dash-field"><span>Position on phones</span><input type="number" min="1" max="${doc.widgets.length}" data-mobile-order value="${(mobile.order ?? 0) + 1}" /></label>
      <p class="dash-muted dash-small">${this.device === "mobile" ? "You're previewing the phone layout." : "Switch the device preview to Mobile to see the phone layout."}</p>
      <hr /><button type="button" class="dash-button dash-button--danger" data-remove>Remove widget</button>`;
    panel.onclick = (event) => { if (event.target.closest("[data-remove]")) this.#removeWidget(widget.id); };
    panel.querySelector("[data-source]")?.addEventListener("change", (event) => {
      const [kind, id] = event.target.value.split(/:(.*)/s);
      if (!id) return;
      this.#run("dashboard.bindData", kind === "layer" ? { widgetId: widget.id, layer: id } : { widgetId: widget.id, dataSourceId: id });
    });
    panel.querySelectorAll("[data-config]").forEach((input) => input.addEventListener("change", () => {
      const key = input.dataset.config;
      let value = input.dataset.kind === "boolean" ? input.checked : input.dataset.kind === "number" ? (input.value === "" ? null : Number(input.value)) : input.value;
      if (value === "" && input.tagName === "SELECT") value = null;
      this.#run("dashboard.updateWidget", { widgetId: widget.id, config: { [key]: value } });
    }));
    panel.querySelector("[data-mobile-hidden]")?.addEventListener("change", (event) => this.#run("dashboard.setLayout", { widgetId: widget.id, device: "mobile", hidden: event.target.checked }));
    panel.querySelector("[data-mobile-order]")?.addEventListener("change", (event) => this.#run("dashboard.setLayout", { widgetId: widget.id, device: "mobile", order: Math.max(0, Number(event.target.value) - 1) }));
  }

  #removeWidget(widgetId) {
    const result = this.#run("dashboard.removeWidget", { widgetId });
    if (result.ok) this.#toast("Widget removed. Undo brings it back.");
  }

  /** The command dispatcher, for agents driving the open studio. */
  dispatch(name, args = {}) { return this.session.dispatch(name, args); }
  get commands() { return DASHBOARD_COMMANDS; }

  close() {
    clearTimeout(this.#autosave);
    if (this.started) this.library.put(this.session.dashboard).catch(() => {});
    this.#unsubscribe?.();
    this.document.removeEventListener("keydown", this.#keydown);
    this.renderer.destroy();
    this.mapHost.detach();
    this.data.destroy();
    this.root.remove();
    this.document.body.classList.remove("dashboard-studio-open");
    if (this.savedView) Promise.resolve(this.mapController.restoreView?.(this.savedView)).catch(() => {});
    open = null;
    this.events?.publish?.("dashboard:closed", {});
  }
}
