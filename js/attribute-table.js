import { captureSource, openSource, DATA_LIMITS } from "./data/source-provider.js?v=0.131.0-discover-language";
import { formatLocale, setLabel, t } from "./i18n/index.js?v=0.131.0-discover-language";
import { formatAttributeValue } from "./attribute-format.js?v=0.18.2";

const DISPLAY_SETTINGS_KEY = "gismap-online:display:v1";
const TABLE_POSITIONS = new Set(["overlay-bottom", "dock-left", "dock-right", "dock-top", "dock-bottom"]);

export class AttributeTableController {
  constructor(events, mapController) {
    this.events = events;
    this.mapController = mapController;
    this.dialog = document.querySelector("#table-dialog");
    this.state = {
      layer: null,
      rootUid: null,
      total: 0,
      page: 0,
      pageSize: 25,
      where: "1=1",
      search: "",
    };
    this.visibleFeatures = [];
    this.operationId = 0;
    this.request = null;
    this.source = null;
  }

  initialize() {
    this.#trackSidebarEdge();
    const toolbar = document.createElement("div");
    toolbar.className = "table-selection";
    toolbar.setAttribute("role", "group");
    setLabel("shell:table.selected", { defaultValue: "Selected records" }, toolbar, "aria-label");
    toolbar.innerHTML = `<span data-selection-count role="status"></span>
      <button type="button" data-table-select-all title="Select every record this table lists, on all pages" data-i18n-title="shell:table.selectAllHelp" data-i18n="shell:table.selectAll">Select all matching</button>
      <button type="button" data-table-clear-selection data-needs-selection data-i18n="shell:table.clearSelection">Clear selection</button>
      <button type="button" data-table-create-selected data-needs-selection title="Copy the selected records to a new temporary layer" data-i18n-title="shell:table.fromSelectionHelp" data-i18n="shell:table.fromSelection">Create layer from selection</button>
      <button type="button" data-table-save-selected data-needs-selection title="Download the selected records as GeoJSON" data-i18n-title="shell:table.saveSelectionHelp" data-i18n="shell:table.saveSelection">Save selected as GeoJSON</button>
      <button type="button" data-table-create-filtered title="Copy every record this table lists to a new temporary layer" data-i18n-title="shell:table.fromMatchingHelp" data-i18n="shell:table.fromMatching">Create layer from all matching</button>`;
    document.querySelector("#table-content").before(toolbar);
    this.selectionToolbar = toolbar;
    const selection = this.mapController.selection;
    toolbar.querySelector("[data-table-clear-selection]").addEventListener("click", () => selection.clear({ layerId: this.state.layer?.uid }));
    toolbar.querySelector("[data-table-select-all]").addEventListener("click", async (event) => {
      const source = this.source;
      if (!source) return;
      const layerId = source.snapshot.uid;
      event.currentTarget.disabled = true;
      const button = event.currentTarget;
      try {
        const ids = [];
        for await (const batch of source.readPages({ maxFeatures: DATA_LIMITS.selectionRows, returnGeometry: false, idsOnly: true })) for (const feature of batch.features) ids.push(feature.id);
        if (this.source === source) selection.update({ layerId, objectIds: ids });
      } catch (error) { this.#reportError(error); }
      finally { button.disabled = false; }
    });
    for (const [action, scope] of [["selected", "selected"], ["filtered", "filtered"]]) {
      toolbar.querySelector(`[data-table-create-${action}]`).addEventListener("click", () => {
        const layerId = this.state.layer?.uid;
        if (!layerId) return;
        this.events.publish("working:create", { uid: layerId, scope, where: scope === "filtered" ? this.state.where : undefined });
      });
    }
    toolbar.querySelector("[data-table-save-selected]").addEventListener("click", () => this.events.publish("working:save-selection", { uid: this.state.layer?.uid }));
    this.events.subscribe("selection:changed", () => this.#syncSelection());
    globalThis.addEventListener("gismap:interface-language", () => {
      if (!this.state.layer) return;
      this.#showCounts();
      this.#syncSelection();
    });
    document.querySelector("#table-close").addEventListener("click", () => this.#cancelAndReset());
    this.dialog.addEventListener("cancel", (event) => {
      event.preventDefault();
      this.#cancelAndReset();
    });
    this.dialog.addEventListener("close", () => {
      document.body.classList.remove("table-open", "table-resizing");
      requestAnimationFrame(() => this.mapController.resize());
    });
    document.querySelector("#table-prev").addEventListener("click", () => this.goToPage(this.state.page - 1).catch((error) => this.#reportError(error)));
    document.querySelector("#table-next").addEventListener("click", () => this.goToPage(this.state.page + 1).catch((error) => this.#reportError(error)));
    document.querySelector("#table-search").addEventListener("submit", (event) => {
      event.preventDefault();
      this.#applySearch(document.querySelector("#table-search-input").value).catch((error) =>
        this.#reportError(error),
      );
    });
    document.querySelector("#table-search-clear").addEventListener("click", () => {
      document.querySelector("#table-search-input").value = "";
      this.#applySearch("").catch((error) =>
        this.#reportError(error),
      );
    });
    document.querySelector("#table-content").addEventListener("click", (event) => {
      if (event.target.closest("input")) return;
      const row = event.target.closest("tr[data-feature-index]");
      if (row) this.#zoomToFeature(Number(row.dataset.featureIndex));
    });
    document.querySelector("#table-content").addEventListener("keydown", (event) => {
      if (event.target.closest("input")) return;
      const row = event.target.closest("tr[data-feature-index]");
      if (row && (event.key === "Enter" || event.key === " ")) {
        event.preventDefault();
        this.#zoomToFeature(Number(row.dataset.featureIndex));
      }
    });
    document.querySelector("#table-content").addEventListener("change", (event) => {
      const input = event.target.closest("input[data-select-row], input[data-select-page]");
      if (!input || !this.state.layer) return;
      const features = input.hasAttribute("data-select-page") ? this.visibleFeatures : [this.visibleFeatures[Number(input.dataset.selectRow)]];
      try { selection.update({ layerId: this.state.layer.uid, objectIds: features.map((feature) => feature.attributes[this.state.layer.objectIdField]), mode: input.checked ? "add" : "subtract" }); }
      catch (error) { this.#reportError(error); this.#render(this.visibleFeatures, this.state.layer.fields); }
    });
    this.#bindResize();
    this.events.subscribe("table:open", ({ uid }) => this.open(uid));
    this.events.subscribe("table:toggle", ({ uid }) => this.toggle(uid));
    this.events.subscribe("identify:start", () => this.#cancelAndReset());
    this.events.subscribe("layer:removed", ({ uid }) => {
      if (this.state.rootUid === uid) this.#cancelAndReset();
    });
    this.events.subscribe("layers:reset", () => this.#cancelAndReset());
  }

  async open(uid) {
    const operationId = ++this.operationId;
    this.pageRequest?.abort();
    this.request?.abort();
    this.source = null;
    this.#clearRenderedTable("Loading table…");
    try {
      const layer = this.mapController.getQueryableLayer(uid);
      if (!layer?.queryable) {
        throw new Error("This layer does not expose a queryable attribute table.");
      }
      if (operationId !== this.operationId) return;
      this.state = {
        ...this.state,
        layer,
        rootUid: uid,
        page: 0,
        where: "1=1",
        search: "",
      };
      this.#showTitle();
      document.querySelector("#table-search-input").value = "";
      document.querySelector("#table-search-clear").hidden = true;
      if (!this.dialog.open) this.dialog.show();
      document.body.classList.add("table-open");
      requestAnimationFrame(() => this.mapController.resize());
      if (!await this.#loadIndex(operationId)) return;
      await this.goToPage(0, operationId);
    } catch (error) {
      if (operationId !== this.operationId) return;
      this.#cancelAndReset();
      this.events.publish("app:error", { message: error.message });
    }
  }

  /** Open a layer table, or close it when that same layer is already visible. */
  toggle(uid) {
    if (this.dialog.open && this.state.rootUid === uid) {
      this.#cancelAndReset();
      return;
    }
    return this.open(uid);
  }

  async #applySearch(value) {
    const operationId = ++this.operationId;
    const search = value.trim();
    // A search this layer cannot run leaves the table as it was.
    this.state.where = this.#searchWhere(search);
    this.state.search = search;
    this.source = null;
    this.#clearRenderedTable("Searching…");
    this.#showTitle();
    document.querySelector("#table-search-clear").hidden = !search;
    if (!await this.#loadIndex(operationId)) return;
    await this.goToPage(0, operationId);
  }

  #searchWhere(search) {
    if (!search) return "1=1";
    const escaped = search.replaceAll("'", "''");
    const fields = this.state.layer?.fields ?? [];
    const strings = fields.filter((field) => field.type === "string").slice(0, 20);
    const clauses = strings.map((field) => `${field.name} LIKE '%${escaped}%'`);
    if (/^-?\d+(?:\.\d+)?$/.test(search)) {
      fields
        .filter((field) => ["small-integer", "integer", "single", "double", "long", "oid"].includes(field.type))
        .slice(0, 10)
        .forEach((field) => clauses.push(`${field.name} = ${Number(search)}`));
    }
    if (!clauses.length) throw new Error("This layer has no searchable text or numeric fields.");
    return `(${clauses.join(" OR ")})`;
  }

  async #loadIndex(operationId) {
    const { layer, where } = this.state;
    this.pageRequest?.abort();
    this.request?.abort();
    this.request = new AbortController();
    const source = await openSource(this.mapController, captureSource(this.mapController, { uid: layer.uid, where }), { signal: this.request.signal });
    const total = await source.count();
    if (operationId !== this.operationId) return false;
    this.source = source;
    this.state.layer = { ...layer, objectIdField: source.field, fields: source.fields };
    this.state.total = total;
    this.state.pageSize = Math.min(25, source.pageSize);
    return true;
  }

  async goToPage(page, existingOperationId = null) {
    const operationId = existingOperationId ?? ++this.operationId;
    const { layer, pageSize, total } = this.state;
    if (!layer) return;
    const totalPages = Math.max(1, Math.ceil(total / pageSize));
    page = Math.max(0, Math.min(totalPages - 1, page));
    this.state.page = page;
    this.pageRequest?.abort();
    this.pageRequest = new AbortController();
    let features = [];
    if (total > 0) {
      // Rows need no outlines, and 25 detailed ones can be megabytes: a service sends one when its row is opened.
      const set = await this.source.page({ start: page * pageSize, num: pageSize, returnGeometry: !this.source.snapshot.url, signal: this.pageRequest.signal });
      if (operationId !== this.operationId) return;
      features = set.features.map((feature) => ({ attributes: { ...feature.properties, [this.source.field]: feature.id }, geometry: feature.geometry }));
    }
    if (operationId !== this.operationId) return;
    this.#render(features, this.state.layer.fields ?? []);
    this.#showCounts();
    document.querySelector("#table-prev").disabled = page === 0;
    document.querySelector("#table-next").disabled = page >= totalPages - 1;
  }

  /** The record count and the page number, in the interface language. */
  #showCounts() {
    const { total, page, pageSize, search } = this.state;
    const records = total.toLocaleString(formatLocale());
    document.querySelector("#table-summary").textContent = search
      ? t("shell:table.summaryMatching", { defaultValue: "{{records}} records matching “{{search}}” · {{size}} per page", defaultValue_one: "{{records}} record matching “{{search}}” · {{size}} per page", count: total, records, search, size: pageSize })
      : t("shell:table.summary", { defaultValue: "{{records}} records · {{size}} per page", defaultValue_one: "{{records}} record · {{size}} per page", count: total, records, size: pageSize });
    document.querySelector("#table-page").textContent = t("shell:table.page", { defaultValue: "Page {{page}} of {{pages}}", page: page + 1, pages: Math.max(1, Math.ceil(total / pageSize)) });
  }

  #render(features, fields) {
    this.visibleFeatures = features;
    const container = document.querySelector("#table-content");
    const aliases = new Map(fields.map((field) => [field.name, field.alias || field.name]));
    const fieldsByName = new Map(fields.map((field) => [field.name, field]));
    const keys = [...new Set(features.flatMap((feature) => Object.keys(feature.attributes ?? {})))];
    if (!features.length) {
      container.innerHTML = '<div class="empty-state" data-i18n="shell:table.none">No matching records returned.</div>';
      this.#syncSelection();
      return;
    }
    const escape = (value) => String(value ?? "").replace(/[&<>"']/g, (char) => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
    })[char]);
    container.innerHTML = `<table><thead><tr><th class="table-check"><input type="checkbox" data-select-page aria-label="Select the records on this page" title="Select the records on this page" data-i18n-aria-label="shell:table.selectPage" data-i18n-title="shell:table.selectPage" /></th>${keys.map((key) => `<th>${escape(aliases.get(key) || key)}</th>`).join("")}</tr></thead><tbody>${features
      .map((feature, index) => `<tr data-feature-index="${index}" tabindex="0" title="Zoom to this feature" data-i18n-title="shell:table.zoomRow"><td class="table-check"><input type="checkbox" data-select-row="${index}" aria-label="${escape(t("shell:table.selectRowNamed", { defaultValue: "Select record {{id}}", id: feature.attributes[this.state.layer.objectIdField] }))}" title="Select this record" data-i18n-title="shell:table.selectRow" /></td>${keys.map((key) => `<td>${escape(formatAttributeValue(feature.attributes?.[key], fieldsByName.get(key), key))}</td>`).join("")}</tr>`)
      .join("")}</tbody></table>`;
    this.#syncSelection();
  }

  /** Shows the stored selection: the ticks on this page, and the count with the buttons that need one. */
  #syncSelection() {
    const layer = this.state.layer;
    if (!layer || !this.mapController.selection) return;
    const total = this.mapController.selection.count(layer.uid);
    if (this.selectionToolbar) {
      const label = this.selectionToolbar.querySelector("[data-selection-count]");
      label.textContent = t("shell:table.selectedCount", { defaultValue: "{{total}} selected", defaultValue_one: "{{total}} selected", count: total, total: total.toLocaleString(formatLocale()) });
      setLabel("shell:table.selectedHelp", { defaultValue: "Counts every page, and records a later filter or search hides" }, label, "title");
      for (const button of this.selectionToolbar.querySelectorAll("[data-needs-selection]")) button.disabled = !total;
    }
    const checkboxes = [...document.querySelectorAll("#table-content [data-select-row]")];
    for (const checkbox of checkboxes) {
      const feature = this.visibleFeatures[Number(checkbox.dataset.selectRow)];
      checkbox.checked = this.mapController.selection.has(layer.uid, feature.attributes[layer.objectIdField]);
      checkbox.closest("tr").classList.toggle("is-selected", checkbox.checked);
    }
    const page = document.querySelector("#table-content [data-select-page]");
    if (page) {
      const selected = checkboxes.filter((checkbox) => checkbox.checked).length;
      page.checked = selected > 0 && selected === checkboxes.length;
      page.indeterminate = selected > 0 && selected < checkboxes.length;
    }
  }

  #showTitle() {
    const { layer } = this.state;
    document.querySelector("#table-title").textContent = layer?.title || layer?.parentTitle || t("shell:tools.layer", { defaultValue: "Layer" });
  }

  async #zoomToFeature(index) {
    const feature = this.visibleFeatures[index];
    const source = this.source;
    if (!feature || !source) return;
    this.#cancelAndReset(); // Its own signal: closing the table cancels the table's requests.
    try {
      const geometry = feature.geometry ?? (source.snapshot.url
        ? (await source.page({ ids: [feature.attributes[source.field]], signal: new AbortController().signal })).features[0]?.geometry : null);
      await this.mapController.goToFeature({ ...feature, geometry });
    } catch (error) {
      // ArcGIS reports a flight that another camera move replaced this way.
      if (error.name !== "AbortError") this.events.publish("app:error", { message: error.message });
    }
  }

  #clearRenderedTable(message = "") {
    this.visibleFeatures = [];
    document.querySelector("#table-prev").disabled = true;
    document.querySelector("#table-next").disabled = true;
    document.querySelector("#table-title").textContent = t("shell:table.title", { defaultValue: "Attribute table" });
    document.querySelector("#table-summary").textContent = "";
    document.querySelector("#table-page").textContent = t("shell:table.firstPage", { defaultValue: "Page 1" });
    document.querySelector("#table-content").innerHTML = message
      ? `<div class="loading-row"><span></span>${message}</div>`
      : "";
  }

  #cancelAndReset() {
    this.operationId += 1;
    this.pageRequest?.abort();
    this.request?.abort();
    this.source = null;
    this.state = {
      ...this.state,
      layer: null,
      rootUid: null,
      total: 0,
      page: 0,
      where: "1=1",
      search: "",
    };
    this.#clearRenderedTable();
    if (this.dialog.open) this.dialog.close();
    document.body.classList.remove("table-open", "table-resizing");
    requestAnimationFrame(() => this.mapController.resize());
  }

  #displaySettings() {
    try {
      const saved = JSON.parse(localStorage.getItem(DISPLAY_SETTINGS_KEY)) ?? {};
      return {
        ...saved,
        tablePosition: TABLE_POSITIONS.has(saved.tablePosition) ? saved.tablePosition : "overlay-bottom",
        tableDockWidth: Number.isFinite(saved.tableDockWidth) ? saved.tableDockWidth : 520,
        tableDockHeight: Number.isFinite(saved.tableDockHeight) ? saved.tableDockHeight : 420,
      };
    } catch {
      return { tablePosition: "overlay-bottom", tableDockWidth: 520, tableDockHeight: 420 };
    }
  }

  /**
   * The table lives outside #app, where modes set their own --sidebar width,
   * so it reads the sidebar's real right edge to dock beside it, not under it.
   */
  #trackSidebarEdge() {
    const sidebar = document.querySelector("#sidebar");
    if (!sidebar) return;
    const update = () => {
      const edge = document.body.classList.contains("sidebar-collapsed") ? 0 : Math.max(0, Math.round(sidebar.getBoundingClientRect().right));
      document.body.style.setProperty("--table-dock-left", `${edge}px`);
    };
    update();
    if (typeof ResizeObserver === "function") new ResizeObserver(update).observe(sidebar);
    window.addEventListener("resize", update);
    new MutationObserver(update).observe(document.body, { attributes: true, attributeFilter: ["class"] });
  }

  #applyTableSize(settings) {
    document.body.style.setProperty("--table-dock-width", `${settings.tableDockWidth}px`);
    document.body.style.setProperty("--table-dock-height", `${settings.tableDockHeight}px`);
    requestAnimationFrame(() => this.mapController.resize());
  }

  #bindResize() {
    const handle = document.querySelector("#table-resizer");
    // A narrow screen draws the table shorter than the saved height, so resizing starts from the height on screen.
    const heightNow = () => this.dialog.getBoundingClientRect().height;
    const resizeBy = (amount) => {
      const settings = this.#displaySettings();
      const position = document.body.dataset.tablePosition;
      if (["dock-top", "dock-bottom"].includes(position)) {
        settings.tableDockHeight = Math.min(window.innerHeight * 0.7, Math.max(170, heightNow() + amount));
      } else if (["dock-left", "dock-right"].includes(settings.tablePosition)) {
        settings.tableDockWidth = Math.min(window.innerWidth * 0.65, Math.max(360, settings.tableDockWidth + amount));
      } else return;
      localStorage.setItem(DISPLAY_SETTINGS_KEY, JSON.stringify(settings));
      this.#applyTableSize(settings);
    };
    handle.addEventListener("keydown", (event) => {
      const position = document.body.dataset.tablePosition;
      const direction = ["dock-top", "dock-bottom"].includes(position)
        ? (position === "dock-top"
          ? ({ ArrowUp: -20, ArrowDown: 20 })[event.key]
          : ({ ArrowUp: 20, ArrowDown: -20 })[event.key])
        : ({ ArrowLeft: position === "dock-right" ? 20 : -20, ArrowRight: position === "dock-right" ? -20 : 20 })[event.key];
      if (direction == null) return;
      event.preventDefault();
      resizeBy(direction);
    });
    handle.addEventListener("pointerdown", (event) => {
      const position = document.body.dataset.tablePosition;
      if (!["dock-left", "dock-right", "dock-top", "dock-bottom"].includes(position)) return;
      event.preventDefault();
      const settings = this.#displaySettings();
      const startX = event.clientX;
      const startY = event.clientY;
      const startWidth = settings.tableDockWidth;
      const startHeight = heightNow();
      document.body.classList.add("table-resizing");
      const move = (moveEvent) => {
        if (["dock-top", "dock-bottom"].includes(position)) {
          const delta = position === "dock-top" ? moveEvent.clientY - startY : startY - moveEvent.clientY;
          settings.tableDockHeight = Math.min(window.innerHeight * 0.7, Math.max(170, startHeight + delta));
        } else {
          const delta = position === "dock-left" ? moveEvent.clientX - startX : startX - moveEvent.clientX;
          settings.tableDockWidth = Math.min(window.innerWidth * 0.65, Math.max(360, startWidth + delta));
        }
        this.#applyTableSize(settings);
      };
      const finish = () => {
        window.removeEventListener("pointermove", move);
        window.removeEventListener("pointerup", finish);
        window.removeEventListener("pointercancel", finish);
        document.body.classList.remove("table-resizing");
        localStorage.setItem(DISPLAY_SETTINGS_KEY, JSON.stringify(settings));
        this.mapController.resize();
      };
      window.addEventListener("pointermove", move);
      window.addEventListener("pointerup", finish);
      window.addEventListener("pointercancel", finish);
    });
  }

  #reportError(error) {
    if (error?.name === "AbortError" || /aborted/i.test(error?.message || "")) return;
    this.events.publish("app:error", { message: error.message });
  }
}
