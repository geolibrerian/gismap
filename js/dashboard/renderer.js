// Read-only dashboard rendering (spec §16: usable without the editor). The
// renderer lays widgets on a CSS grid and mounts each widget's own module,
// loaded on first use. A widget that fails shows its error in its own frame;
// the rest of the dashboard keeps working.
import { widgetNeedsSetup } from "./commands.js?v=0.131.0-discover-language";
import { DashboardEventBus } from "./events.js?v=0.4.0-styles";
import { icon } from "./icons.js?v=0.4.0-styles";
import { joinWhere, whereFor, widgetFilterWhere } from "./filters.js?v=0.131.0-discover-language";
import { fontsHref, isDarkBasemap, STYLE_VARS, styleOutput } from "./theme.js?v=0.4.0-styles";

export const escapeHtml = (value) => String(value ?? "").replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);

/** Widget modules, registered by type and imported only when a dashboard uses them. */
const COMPONENTS = new Map();
export function registerWidgetComponent(type, load) { COMPONENTS.set(type, load); }
registerWidgetComponent("map", () => import("./widgets/map.js?v=0.131.0-discover-language"));
registerWidgetComponent("metric", () => import("./widgets/metric.js?v=0.131.0-discover-language"));
registerWidgetComponent("bar-chart", () => import("./widgets/chart.js?v=0.131.0-discover-language"));
registerWidgetComponent("line-chart", () => import("./widgets/chart.js?v=0.131.0-discover-language"));
registerWidgetComponent("table", () => import("./widgets/table.js?v=0.131.0-discover-language"));
registerWidgetComponent("text", () => import("./widgets/text.js?v=0.4.0-styles"));
registerWidgetComponent("image", () => import("./widgets/image.js?v=0.131.0-discover-language"));
registerWidgetComponent("filter", () => import("./widgets/filter.js?v=0.131.0-discover-language"));
registerWidgetComponent("bookmarks", () => import("./widgets/story.js?v=0.131.0-discover-language"));
registerWidgetComponent("tour", () => import("./widgets/story.js?v=0.131.0-discover-language"));
registerWidgetComponent("briefing", () => import("./widgets/story.js?v=0.131.0-discover-language"));

const STATUS_TEXT = { loading: "Loading", current: "", stale: "Stale", error: "Error", unavailable: "Unavailable", setup: "Needs setup", partial: "Partial data" };

export class DashboardRenderer {
  #instances = new Map();
  #unsubscribe = null;

  /**
   * host: element to draw into. session: DashboardSession. data: DashboardData.
   * mapHost: { attach(element), detach() } for the live GISMap map.
   * appEvents: the GISMap Online event bus (map clicks).
   * story: { showStop(widget, stop), saveBookmark(name) } for Bookmarks, Tour and
   * Briefing widgets; without it they list their places but can't move the map.
   */
  constructor({ host, session, registry, data, mapController, mapHost, appEvents, story = null, mode = "view", device = "desktop", onSelect = null }) {
    Object.assign(this, { host, session, registry, data, mapController, mapHost, appEvents, story, mode, device, onSelect });
    this.bus = new DashboardEventBus();
    this.selectedId = null;
    this.grid = host.ownerDocument.createElement("div");
    this.grid.className = "dash-grid";
    this.grid.setAttribute("role", "region");
    host.replaceChildren(this.grid);
    this.grid.addEventListener("click", (event) => {
      const frame = event.target.closest("[data-widget-id]");
      if (this.mode === "edit" && frame && !event.target.closest("a, input, select, button:not([data-widget-select]), [data-interactive]")) this.select(frame.dataset.widgetId);
    });
    this.grid.addEventListener("keydown", (event) => {
      const frame = event.target.closest?.("[data-widget-id]");
      if (this.mode === "edit" && frame === event.target && (event.key === "Enter" || event.key === " ")) { event.preventDefault(); this.select(frame.dataset.widgetId); }
    });
    this.#unsubscribe = session.subscribe(({ reason }) => this.render(reason));
  }

  setMode(mode) { this.mode = mode; this.render("mode"); }
  setDevice(device) { this.device = device; this.render("device"); }

  select(widgetId) {
    this.selectedId = widgetId;
    this.grid.querySelectorAll("[data-widget-id]").forEach((frame) => frame.classList.toggle("is-selected", frame.dataset.widgetId === widgetId));
    this.onSelect?.(widgetId);
  }

  /** Context handed to widget modules. */
  #context(widget, frame) {
    const dashboard = this.session.dashboard;
    const source = dashboard.dataSources.find((item) => item.id === widget.dataSourceId) || null;
    const crossfilter = dashboard.interactions.find((item) => item.id === "crossfilter")?.enabled !== false;
    // The widget's own filter needs its layer's fields; with the layer gone, loading says so instead.
    const layer = source && widget.filter ? this.data.layerFor(source) : null;
    const own = layer ? widgetFilterWhere(widget.filter, layer.fields || []) : { where: null, label: "" };
    return {
      widget, dashboard, source, frame,
      body: frame.querySelector(".dash-widget__body"),
      where: source ? joinWhere(whereFor(dashboard.filters, source.id, { exceptOwner: widget.id }), own.where) : null,
      widgetFilter: own,
      filters: source ? dashboard.filters.filter((filter) => filter.sourceId === source.id) : [],
      crossfilter,
      data: this.data,
      bus: this.bus,
      mapController: this.mapController,
      mapHost: this.mapHost,
      appEvents: this.appEvents,
      story: this.story,
      hasMap: dashboard.widgets.some((item) => item.type === "map"),
      mode: this.mode,
      dispatch: (name, args) => this.session.dispatch(name, args),
      setStatus: (status, note = "") => this.#status(frame, status, note),
    };
  }

  #status(frame, status, note) {
    frame.dataset.status = status;
    const badge = frame.querySelector(".dash-widget__status");
    badge.textContent = STATUS_TEXT[status] || "";
    badge.hidden = !badge.textContent;
    const foot = frame.querySelector(".dash-widget__note");
    foot.textContent = note;
    foot.hidden = !note;
  }

  #frame(widget) {
    const doc = this.host.ownerDocument;
    const frame = doc.createElement("section");
    frame.className = "dash-widget";
    frame.dataset.widgetId = widget.id;
    frame.dataset.type = widget.type;
    frame.innerHTML = `<header class="dash-widget__head"><h3 class="dash-widget__title"></h3><span class="dash-widget__status" hidden></span><span class="dash-widget__tools"></span><span class="dash-widget__actions">${this.registry.get(widget.type)?.resources?.singleton ? "" : `<button type="button" class="dash-icon-button" data-widget-action="duplicate" title="Duplicate" aria-label="Duplicate widget">${icon("duplicate")}</button>`}<button type="button" class="dash-icon-button" data-widget-action="remove" title="Remove" aria-label="Remove widget">${icon("remove")}</button></span></header><div class="dash-widget__body"></div><p class="dash-widget__note" hidden></p><span class="dash-resize" data-resize aria-hidden="true"></span>`;
    return frame;
  }

  #place(frame, widget, dashboard) {
    const page = dashboard.pages[0];
    if (this.device === "mobile") {
      const cell = page.layouts.mobile[widget.id] || { order: 999, h: 4 };
      frame.style.gridColumn = "1 / -1";
      frame.style.gridRow = `span ${cell.h}`;
      frame.style.order = cell.order;
      frame.hidden = Boolean(cell.hidden) && this.mode !== "edit";
      frame.classList.toggle("is-mobile-hidden", Boolean(cell.hidden));
    } else {
      const cell = page.layouts.desktop[widget.id] || { x: 0, y: 0, w: 4, h: 4 };
      frame.style.gridColumn = `${cell.x + 1} / span ${cell.w}`;
      frame.style.gridRow = `${cell.y + 1} / span ${cell.h}`;
      frame.style.order = "";
      frame.hidden = false;
      frame.classList.remove("is-mobile-hidden");
    }
  }

  /**
   * The style's colors and fonts become custom properties on the canvas (the
   * filter bar included), and its effects data attributes; the studio's own
   * panels keep the theme mode's look, so they stay readable.
   */
  #applyStyle({ mode, style }) {
    const target = this.host.closest(".dash-canvas") || this.host;
    const { vars, attributes, families } = styleOutput(style);
    // A tinted map follows the look: a dark look darkens a light basemap, a light look lightens a dark one.
    let basemap = null;
    try { basemap = this.mapController?.getBasemapId?.() ?? null; } catch { basemap = null; }
    target.dataset.lookMapFlip = String((mode === "dark") !== isDarkBasemap(basemap));
    for (const name of STYLE_VARS) if (!(name in vars)) target.style.removeProperty(name);
    for (const [name, value] of Object.entries(vars)) target.style.setProperty(name, value);
    for (const [name, value] of Object.entries(attributes)) target.dataset[`look${name[0].toUpperCase()}${name.slice(1)}`] = value;
    target.classList.toggle("has-look", Object.keys(vars).length > 0);
    const href = fontsHref(families);
    const doc = this.host.ownerDocument;
    let link = doc.getElementById("dash-look-fonts");
    if (!href) return;
    if (!link) {
      link = doc.createElement("link");
      link.id = "dash-look-fonts";
      link.rel = "stylesheet";
      doc.head.append(link);
    }
    if (link.getAttribute("href") !== href) link.setAttribute("href", href);
  }

  /** Applies the look again without redrawing widgets (after the basemap changes). */
  restyle() { this.#applyStyle(this.session.dashboard.theme); }

  render(reason = "render") {
    const dashboard = this.session.dashboard;
    this.grid.dataset.device = this.device;
    this.grid.dataset.mode = this.mode;
    this.host.dataset.theme = dashboard.theme.mode;
    this.#applyStyle(dashboard.theme);
    this.grid.setAttribute("aria-label", dashboard.title);
    const ids = new Set(dashboard.widgets.map((widget) => widget.id));
    for (const [id, instance] of this.#instances) {
      if (ids.has(id) && instance.type === dashboard.widgets.find((widget) => widget.id === id).type) continue;
      this.#destroy(id);
    }
    if (!dashboard.widgets.length) {
      this.grid.querySelector(".dash-empty") || this.grid.insertAdjacentHTML("beforeend", `<div class="dash-empty"><p><strong>This dashboard is empty.</strong></p><p>${this.mode === "edit" ? "Add widgets from the left panel, apply a template, or start from the current map." : "Nothing to show yet."}</p></div>`);
    } else this.grid.querySelector(".dash-empty")?.remove();
    for (const widget of dashboard.widgets) {
      let instance = this.#instances.get(widget.id);
      if (!instance) {
        const frame = this.#frame(widget);
        instance = { type: widget.type, frame, component: null, loading: null };
        this.#instances.set(widget.id, instance);
        this.grid.append(frame);
      }
      const { frame } = instance;
      this.#place(frame, widget, dashboard);
      frame.classList.toggle("is-selected", this.mode === "edit" && widget.id === this.selectedId);
      frame.tabIndex = this.mode === "edit" ? 0 : -1;
      const entry = this.registry.get(widget.type);
      const title = widget.config?.title ?? "";
      frame.querySelector(".dash-widget__title").textContent = title || (this.mode === "edit" ? entry?.displayName || widget.type : "");
      frame.querySelector(".dash-widget__head").hidden = !title && this.mode !== "edit";
      frame.setAttribute("aria-label", title || entry?.displayName || widget.type);
      this.#update(widget, instance, reason);
    }
  }

  async #update(widget, instance, reason) {
    const context = this.#context(widget, instance.frame);
    const problem = widgetNeedsSetup(widget, this.registry);
    if (problem && widget.type !== "map") {
      if (instance.component) { instance.component.destroy?.(); instance.component = null; }
      context.body.innerHTML = `<div class="dash-setup"><p>${escapeHtml(problem)}</p>${this.mode === "edit" ? '<button type="button" class="dash-link" data-widget-select>Set up this widget</button>' : ""}</div>`;
      context.setStatus("setup");
      return;
    }
    try {
      if (!instance.component) {
        if (!instance.loading) {
          const load = COMPONENTS.get(widget.type);
          if (!load) throw new Error(`No renderer for “${widget.type}”.`);
          instance.loading = load().then((module) => module.mount(context));
        }
        instance.component = await instance.loading;
        instance.loading = null;
        if (this.#instances.get(widget.id) !== instance) return instance.component?.destroy?.();
      }
      await instance.component.update?.(this.#context(this.session.dashboard.widgets.find((item) => item.id === widget.id) || widget, instance.frame), reason);
    } catch (error) {
      console.error(error);
      instance.loading = null;
      context.body.innerHTML = `<div class="dash-setup dash-setup--error"><p>This widget couldn't be drawn: ${escapeHtml(error.message)}</p></div>`;
      context.setStatus("error");
    }
  }

  #destroy(id) {
    const instance = this.#instances.get(id);
    if (!instance) return;
    try { instance.component?.destroy?.(); } catch (error) { console.error(error); }
    instance.frame.remove();
    this.#instances.delete(id);
  }

  /** True when the canvas is too narrow for the grid, so widgets sit in one column and can't be moved. */
  get stacked() { return getComputedStyle(this.grid).gridTemplateColumns.trim().split(/\s+/).length === 1; }

  /** Cell size in pixels, for the editor's drag and resize. */
  metrics() {
    const style = getComputedStyle(this.grid);
    const gap = parseFloat(style.columnGap) || 0;
    const width = this.grid.clientWidth - (parseFloat(style.paddingLeft) || 0) - (parseFloat(style.paddingRight) || 0);
    return { column: (width - gap * 11) / 12, row: parseFloat(style.gridAutoRows) || 56, gap, rect: this.grid.getBoundingClientRect() };
  }

  destroy() {
    this.#unsubscribe?.();
    [...this.#instances.keys()].forEach((id) => this.#destroy(id));
    this.bus.clear();
    this.host.replaceChildren();
  }
}
