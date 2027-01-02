// The dashboard command dispatcher (spec §11.3, §12). Every change, whether
// from the editor, a template or an agent, is a named command with validated
// input. Each one either commits a new valid document (and an undo step) or
// returns an actionable error and changes nothing.
import { normalizeFilter, normalizeWidgetFilter, upsertFilter, WIDGET_FILTER_LIMIT } from "./filters.js?v=0.131.0-discover-language";
import { compact, findFreeCell, mobileLayout, normalizeCell, resolveCollisions } from "./layout.js?v=0.4.0-styles";
import { createDashboard, newId, serializeDashboard, THEMES, validateDashboard } from "./schema.js?v=0.131.0-discover-language";
import { STORY_TYPES, stopsFor } from "./story.js?v=0.4.0-styles";
import { BUILT_IN_TEMPLATES, instantiateTemplate, suggestFields } from "./templates.js?v=0.4.0-styles";
import { COLOR_ROLES, EFFECTS, FONT_ROLES, FONTS, LOOKS, lookStyle, normalizeStyle } from "./theme.js?v=0.4.0-styles";

const HISTORY_LIMIT = 100;
const s = (description, properties = {}, required = []) => ({ description, input: { type: "object", properties, required, additionalProperties: false } });
const CELL = { type: "object", properties: { x: { type: "integer" }, y: { type: "integer" }, w: { type: "integer" }, h: { type: "integer" } } };
const LAYER_REF = { type: "string", description: "A map layer's uid or exact title, from dashboard.describe → layers." };

/** Machine-readable command catalogue, published to agents through dashboard.describe. */
export const DASHBOARD_COMMANDS = Object.freeze({
  "dashboard.create": s("Start a new dashboard. Optionally from the current map or a template.", { title: { type: "string" }, fromMap: { type: "boolean" }, templateId: { type: "string" }, layer: LAYER_REF }),
  "dashboard.open": s("Open a dashboard document (validated first).", { dashboard: { type: "object" } }, ["dashboard"]),
  "dashboard.describe": s("The current configuration: widgets, data sources, filters, layers on the map, widget types and what still needs setup."),
  "dashboard.updateMetadata": s("Change the title, description, attribution or theme.", { title: { type: "string" }, description: { type: "string" }, attribution: { type: "string" }, theme: { type: "string", enum: THEMES } }),
  "dashboard.setStyle": s("Set the dashboard's look: fonts, colors and effects. look starts from a ready-made look (see dashboard.describe → styles), which also sets the theme mode. fonts, colors and effects change only the parts given; an empty string puts one part back to the theme's own. reset: true clears the whole style. Colors are #rrggbb.", { look: { type: "string", enum: Object.keys(LOOKS) }, fonts: { type: "object", properties: Object.fromEntries(Object.keys(FONT_ROLES).map((role) => [role, { type: "string" }])) }, colors: { type: "object", properties: Object.fromEntries(Object.keys(COLOR_ROLES).map((role) => [role, { type: "string" }])) }, effects: { type: "object", properties: Object.fromEntries(Object.entries(EFFECTS).map(([name, effect]) => [name, { type: "string", enum: Object.keys(effect.values) }])) }, reset: { type: "boolean" } }),
  "dashboard.addWidget": s("Add a widget of a registered type.", { type: { type: "string" }, config: { type: "object" }, dataSourceId: { type: "string" }, layer: LAYER_REF, cell: CELL }, ["type"]),
  "dashboard.updateWidget": s("Change a widget's settings (merged with its current settings).", { widgetId: { type: "string" }, config: { type: "object" } }, ["widgetId", "config"]),
  "dashboard.removeWidget": s("Remove a widget.", { widgetId: { type: "string" } }, ["widgetId"]),
  "dashboard.bindData": s("Connect a widget to a data source, or to a map layer (which adds a data source).", { widgetId: { type: "string" }, dataSourceId: { type: "string" }, layer: LAYER_REF }, ["widgetId"]),
  "dashboard.connectWaiting": s("Connect every widget that has no data yet to one map layer, and choose fields that suit each (a number to total, a category to group by, a date for a trend). One undo step.", { layer: LAYER_REF }, ["layer"]),
  "dashboard.setLayout": s("Place or resize a widget. Desktop cells are on a 12-column grid; mobile takes order, h and hidden.", { widgetId: { type: "string" }, device: { type: "string", enum: ["desktop", "mobile"] }, cell: CELL, order: { type: "integer" }, h: { type: "integer" }, hidden: { type: "boolean" } }, ["widgetId"]),
  "dashboard.setFilter": s("Apply a structured filter to one data source. op “in” takes values; “between” takes min and max.", { sourceId: { type: "string" }, field: { type: "string" }, op: { type: "string", enum: ["in", "between"] }, values: { type: "array" }, min: { type: "number" }, max: { type: "number" }, owner: { type: "string" }, id: { type: "string" }, label: { type: "string", description: "Text shown on the filter chip." } }, ["sourceId", "field", "op"]),
  "dashboard.setWidgetFilter": s(`Filter one widget only, on top of its layer's filter on the map and the dashboard filters. conditions: up to ${WIDGET_FILTER_LIMIT} of { field, op, value, value2 }; op is eq, neq, gt, gte, lt, lte, between (value and value2), in (comma-separated value), contains, starts_with, is_null, is_not_null, or on, before, after for dates (YYYY-MM-DD). logic: and (all) or or (any). An empty list removes the filter.`, { widgetId: { type: "string" }, conditions: { type: "array", items: { type: "object" } }, logic: { type: "string", enum: ["and", "or"] } }, ["widgetId", "conditions"]),
  "dashboard.clearFilters": s("Remove filters: all, one by id, or those set by one widget.", { id: { type: "string" }, owner: { type: "string" } }),
  "dashboard.setInteraction": s("Turn a cross-widget interaction on or off (crossfilter, table-to-map).", { id: { type: "string" }, enabled: { type: "boolean" } }, ["id", "enabled"]),
  "dashboard.listTemplates": s("The templates that can be applied."),
  "dashboard.applyTemplate": s("Replace the widgets with a template's, bound to a data source or map layer.", { templateId: { type: "string" }, dataSourceId: { type: "string" }, layer: LAYER_REF }, ["templateId"]),
  "dashboard.syncStory": s("Refresh Bookmarks, Tour and Briefing widgets from the GISMap project's bookmarks, tour and briefing. Without widgetId, every story widget that follows the project.", { widgetId: { type: "string" } }),
  "dashboard.validate": s("Check the dashboard and list widgets that still need setup."),
  "dashboard.export": s("The portable .gisdashboard text, without credentials."),
});

const fail = (error, hint = "", details = undefined) => ({ ok: false, error, ...(hint ? { hint } : {}), ...(details ? { details } : {}) });

/** What a widget still needs before it can show real data; null when ready. */
export function widgetNeedsSetup(widget, registry) {
  if (widget.unsupported) return "This widget type isn't supported in this version.";
  const entry = registry.get(widget.type);
  if (!entry) return "Unknown widget type.";
  if (entry.needsData && !widget.dataSourceId) return "Choose the data this widget shows.";
  const config = widget.config || {};
  if (widget.type === "metric" && config.aggregation !== "count" && !config.field) return "Choose the field to calculate.";
  if (["bar-chart", "line-chart"].includes(widget.type) && !config.category) return "Choose the field to group by.";
  if (["bar-chart", "line-chart"].includes(widget.type) && config.aggregation !== "count" && !config.field) return "Choose the value field.";
  if (widget.type === "filter" && !config.field) return "Choose the field to filter by.";
  if (widget.type === "image" && !config.url) return "Add an image address.";
  if (widget.type === "tour" && !config.stops?.length) return "This map has no tour yet. Build one in Modes › Tours mode, then come back.";
  if (widget.type === "briefing" && !config.stops?.length) return "This map has no briefing yet. Build one in Modes › Briefing mode, then come back.";
  return null;
}

/** True for a widget that reads records and has no data chosen yet. */
export function widgetWaitsForData(widget, registry) {
  return !widget.unsupported && Boolean(registry.get(widget.type)?.needsData) && !widget.dataSourceId;
}

/** A data source description for a live map layer ({ title, url, fileName, serviceLayerId }). */
export function dataSourceForLayer(layer) {
  return { id: newId("src"), kind: "map-layer", title: layer.title || "Layer", layer: { title: layer.title || "", url: layer.url || null, fileName: layer.fileName || null, serviceLayerId: layer.serviceLayerId ?? null }, refresh: { mode: "open" } };
}

/** The map layer a data source refers to, matched by address and title, then title, then file name. */
export function resolveLayer(source, layers = []) {
  const ref = source?.layer || {};
  return layers.find((layer) => ref.url && layer.url === ref.url && layer.title === ref.title)
    || layers.find((layer) => ref.url && layer.url === ref.url)
    || layers.find((layer) => ref.title && layer.title === ref.title)
    || layers.find((layer) => ref.fileName && layer.fileName === ref.fileName)
    || null;
}

export class DashboardSession {
  #dashboard;
  #undo = [];
  #redo = [];
  #listeners = new Set();

  /**
   * `layers()` returns the map's layers as plain data:
   * [{ uid, title, url, fileName, serviceLayerId, queryable, fields: [{ name, alias, type }] }].
   * `mapState()` returns { view, basemap, projectName } for "from current map".
   */
  /**
   * stories(): the project's bookmarks, tour and briefing as stops
   * (story.js projectStories) plus `briefingLayerUid`, or null outside the app.
   */
  constructor({ registry, dashboard = null, layers = () => [], mapState = () => null, stories = () => null } = {}) {
    this.registry = registry;
    this.stories = stories;
    this.layers = layers;
    this.mapState = mapState;
    this.#dashboard = dashboard ? this.#validated(dashboard).dashboard || createDashboard() : createDashboard();
  }

  get dashboard() { return structuredClone(this.#dashboard); }
  get canUndo() { return this.#undo.length > 0; }
  get canRedo() { return this.#redo.length > 0; }

  subscribe(listener) { this.#listeners.add(listener); return () => this.#listeners.delete(listener); }

  undo() { return this.#step(this.#undo, this.#redo, "undo"); }
  redo() { return this.#step(this.#redo, this.#undo, "redo"); }

  /** Runs a command. Never throws: returns { ok, result, warnings } or { ok: false, error, hint }. */
  dispatch(name, args = {}) {
    const handler = this.#handlers[name];
    if (!handler) return fail(`Unknown command “${name}”.`, `Available commands: ${Object.keys(DASHBOARD_COMMANDS).join(", ")}.`);
    if (args == null || typeof args !== "object" || Array.isArray(args)) return fail(`${name} takes an object of arguments.`);
    const allowed = Object.keys(DASHBOARD_COMMANDS[name].input.properties);
    const unknown = Object.keys(args).filter((key) => !allowed.includes(key));
    if (unknown.length) return fail(`${name} doesn't take: ${unknown.join(", ")}.`, allowed.length ? `It takes: ${allowed.join(", ")}.` : "It takes no arguments.");
    const missing = DASHBOARD_COMMANDS[name].input.required.filter((key) => args[key] == null || args[key] === "");
    if (missing.length) return fail(`${name} needs: ${missing.join(", ")}.`);
    try {
      return handler.call(this, structuredClone(args));
    } catch (error) {
      return fail(`${name} failed: ${error.message}`);
    }
  }

  // --- internals -----------------------------------------------------------

  #validated(doc) { return validateDashboard(doc, { registry: this.registry }); }

  #emit(reason, command = null) {
    const snapshot = this.dashboard;
    this.#listeners.forEach((listener) => listener({ dashboard: snapshot, reason, command }));
  }

  #step(from, to, reason) {
    const previous = from.pop();
    if (!previous) return false;
    to.push(this.#dashboard);
    this.#dashboard = previous;
    this.#emit(reason);
    return true;
  }

  /** Validate a changed copy; commit it with an undo step unless `history` is false. */
  #commit(next, command, { history = true, reset = false, result = {} } = {}) {
    next.updatedAt = new Date().toISOString();
    const checked = this.#validated(next);
    if (!checked.ok) return fail("That change would make the dashboard invalid.", checked.errors.map((error) => error.message).join(" "), checked.errors);
    if (reset) { this.#undo = []; this.#redo = []; }
    else if (history) {
      this.#undo.push(this.#dashboard);
      if (this.#undo.length > HISTORY_LIMIT) this.#undo.shift();
      this.#redo = [];
    }
    this.#dashboard = checked.dashboard;
    this.#emit(history ? "change" : reset ? "open" : "state", command);
    return { ok: true, result, warnings: checked.warnings.map((warning) => warning.message) };
  }

  #widget(doc, widgetId) {
    const widget = doc.widgets.find((item) => item.id === widgetId);
    if (!widget) throw new Error(`There is no widget “${widgetId}”. Call dashboard.describe for the widget ids.`);
    return widget;
  }

  #findLayer(ref) {
    const layers = this.layers() || [];
    const layer = layers.find((item) => item.uid === ref) || layers.find((item) => item.title === ref);
    if (!layer) throw new Error(`No map layer “${ref}”. Layers on the map: ${layers.map((item) => `“${item.title}”`).join(", ") || "none"}.`);
    if (!layer.queryable) throw new Error(`“${layer.title}” can be drawn but not queried, so widgets can't read its records.`);
    return layer;
  }

  /** The id of a data source for `layer`, adding one to `doc` if needed. */
  #sourceFor(doc, layerRef) {
    const layer = this.#findLayer(layerRef);
    const existing = doc.dataSources.find((source) => resolveLayer(source, [layer]));
    if (existing) return existing.id;
    const source = dataSourceForLayer(layer);
    doc.dataSources.push(source);
    return source.id;
  }

  #fields(doc, sourceId) {
    const source = doc.dataSources.find((item) => item.id === sourceId);
    return resolveLayer(source, this.layers() || [])?.fields || [];
  }

  #place(doc, widgetId, type, cell = null) {
    const page = doc.pages[0];
    const entry = this.registry.get(type) || {};
    const size = normalizeCell({ ...(entry.defaultSize || {}), ...(cell || {}) }, entry);
    const placed = cell && Number.isFinite(cell.x) && Number.isFinite(cell.y) ? size : findFreeCell(page.layouts.desktop, size);
    page.layouts.desktop = resolveCollisions({ ...page.layouts.desktop, [widgetId]: placed }, widgetId);
    page.layouts.mobile = mobileLayout(page.layouts.desktop, page.layouts.mobile);
  }

  /**
   * Copies the project's bookmarks, tour or briefing into a story widget.
   * An empty project list replaces the copy only when it came from this same
   * project, so an imported dashboard keeps its places. Returns whether the widget changed.
   */
  #fillStory(doc, widget, { force = false } = {}) {
    if (!STORY_TYPES.includes(widget.type) || (!force && widget.config?.follow === false)) return false;
    const stories = this.stories?.();
    if (!stories) return false;
    const stops = stopsFor(stories, widget.type);
    // A copy made in another project (an imported dashboard) is kept until someone asks to update it.
    const otherProject = Boolean(stories.projectId && widget.config?.projectId) && widget.config.projectId !== stories.projectId;
    const sameProject = Boolean(stories.projectId) && widget.config?.projectId === stories.projectId;
    if (!force && otherProject && widget.config?.stops?.length) return false;
    if (!stops.length && !sameProject && widget.config?.stops?.length) return false;
    const before = JSON.stringify([widget.config?.stops || [], widget.dataSourceId]);
    widget.config = { ...widget.config, stops: structuredClone(stops), ...(stories.projectId ? { projectId: stories.projectId } : {}) };
    // A briefing's slides are about features of one layer: connect it, so facts and figures can read it.
    if (widget.type === "briefing" && stories.briefingLayerUid) {
      try { widget.dataSourceId = this.#sourceFor(doc, stories.briefingLayerUid); } catch { /* Not queryable here; facts stay empty. */ }
    }
    return JSON.stringify([widget.config.stops, widget.dataSourceId]) !== before;
  }

  #replaceWidgets(doc, template, sourceId) {
    const { widgets, unresolved } = instantiateTemplate(template, { dataSourceId: sourceId, fields: sourceId ? this.#fields(doc, sourceId) : [] });
    doc.widgets = [];
    doc.pages = [{ ...doc.pages[0], layouts: { desktop: {}, mobile: {} } }];
    const ids = {};
    for (const spec of widgets) {
      const id = newId("w");
      ids[spec.key] = id;
      doc.widgets.push({ id, type: spec.type, version: 1, dataSourceId: spec.dataSourceId, config: this.registry.defaults(spec.type, spec.config) });
      this.#fillStory(doc, doc.widgets.at(-1), { force: true });
      doc.pages[0].layouts.desktop[id] = spec.cell;
    }
    doc.pages[0].layouts.mobile = mobileLayout(doc.pages[0].layouts.desktop, {});
    doc.filters = [];
    return unresolved.map((item) => ({ ...item, widgetId: ids[item.key] }));
  }

  /** A Briefing and Tour widget when the project has them, and Bookmarks. */
  #addStoryWidgets(doc) {
    const stories = this.stories?.();
    if (!stories) return;
    // Bookmarks always come along: Save view starts the list from the dashboard.
    const types = ["briefing", "tour", "bookmarks"].filter((type) => (type === "bookmarks" || stopsFor(stories, type).length) && !doc.widgets.some((widget) => widget.type === type));
    if (!types.length) return;
    // In one row right under the map, which they move; what was below shifts down.
    const page = doc.pages[0];
    const mapCell = Object.entries(page.layouts.desktop).find(([id]) => doc.widgets.find((widget) => widget.id === id)?.type === "map")?.[1];
    const y = mapCell ? mapCell.y + mapCell.h : 0;
    const widths = { 1: [12], 2: [7, 5], 3: [5, 4, 3] }[types.length];
    // Bookmarks on their own need only a short row: shorter still with none saved yet.
    const h = types.length > 1 || types[0] !== "bookmarks" ? 7 : stopsFor(stories, "bookmarks").length ? 5 : 3;
    let x = 0;
    types.forEach((type, index) => {
      const id = newId("w");
      doc.widgets.push({ id, type, version: 1, dataSourceId: null, config: this.registry.defaults(type, {}) });
      this.#fillStory(doc, doc.widgets.at(-1), { force: true });
      this.#place(doc, id, type, { x, y, w: widths[index], h });
      x += widths[index];
    });
  }

  /** "From current map": the map, a count, a chart and the table for the first queryable layer. */
  #fromMap(doc, layerRef = null) {
    const state = this.mapState() || {};
    doc.map = { view: state.view || null, basemap: state.basemap || null, projectName: state.projectName || null };
    if (state.projectName && doc.title === "Untitled dashboard") doc.title = `${state.projectName} dashboard`.slice(0, 160);
    const layers = (this.layers() || []).filter((layer) => layer.queryable);
    const primary = layerRef ? this.#findLayer(layerRef) : layers[0];
    const sourceId = primary ? this.#sourceFor(doc, primary.uid) : null;
    // Every other queryable layer is registered too, so widgets can switch to it.
    layers.filter((layer) => layer !== primary).forEach((layer) => this.#sourceFor(doc, layer.uid));
    const template = BUILT_IN_TEMPLATES.find((item) => item.id === (primary ? "spatial-analytics" : "blank"));
    const unresolved = this.#replaceWidgets(doc, template, sourceId);
    if (!primary) {
      // No queryable data yet: the map and a note on how to add data.
      const mapId = newId("w"), noteId = newId("w");
      doc.widgets.push({ id: mapId, type: "map", version: 1, dataSourceId: null, config: this.registry.defaults("map", {}) });
      doc.widgets.push({ id: noteId, type: "text", version: 1, dataSourceId: null, config: this.registry.defaults("text", { title: "Add data", markdown: "This map has no queryable layers yet. Add some from the **Data** tab, then add widgets to show it." }) });
      doc.pages[0].layouts.desktop = { [mapId]: { x: 0, y: 0, w: 8, h: 8 }, [noteId]: { x: 8, y: 0, w: 4, h: 4 } };
      doc.pages[0].layouts.mobile = mobileLayout(doc.pages[0].layouts.desktop, {});
    } else {
      const tableId = newId("w");
      doc.widgets.push({ id: tableId, type: "table", version: 1, dataSourceId: sourceId, config: this.registry.defaults("table", { title: primary.title }) });
      this.#place(doc, tableId, "table", { w: 12, h: 6 });
    }
    this.#addStoryWidgets(doc);
    return unresolved;
  }

  #handlers = {
    "dashboard.create"(args) {
      const doc = createDashboard({ title: args.title || "Untitled dashboard" });
      let unresolved = [];
      if (args.fromMap) unresolved = this.#fromMap(doc, args.layer || null);
      else if (args.templateId) {
        const template = BUILT_IN_TEMPLATES.find((item) => item.id === args.templateId);
        if (!template) return fail(`No template “${args.templateId}”.`, `Templates: ${BUILT_IN_TEMPLATES.map((item) => item.id).join(", ")}.`);
        const sourceId = args.layer ? this.#sourceFor(doc, args.layer) : null;
        unresolved = this.#replaceWidgets(doc, template, sourceId);
      }
      return this.#commit(doc, "dashboard.create", { reset: true, history: false, result: { dashboardId: doc.id, unresolved } });
    },

    "dashboard.open"(args) {
      const checked = this.#validated(args.dashboard);
      if (!checked.ok) return fail("This dashboard can't be opened.", checked.errors.map((error) => error.message).join(" "), checked.errors);
      return this.#commit(checked.dashboard, "dashboard.open", { reset: true, history: false, result: { dashboardId: checked.dashboard.id } });
    },

    "dashboard.describe"() {
      const doc = this.#dashboard;
      const page = doc.pages[0];
      return { ok: true, result: {
        id: doc.id, title: doc.title, description: doc.description, theme: doc.theme.mode, style: doc.theme.style,
        styles: { looks: Object.fromEntries(Object.entries(LOOKS).map(([id, look]) => [id, look.description])), fonts: Object.keys(FONTS), fontRoles: Object.keys(FONT_ROLES), colorRoles: Object.keys(COLOR_ROLES), effects: Object.fromEntries(Object.entries(EFFECTS).map(([name, effect]) => [name, Object.keys(effect.values)])) },
        widgets: doc.widgets.map((widget) => ({ id: widget.id, type: widget.type, title: widget.config?.title || "", dataSourceId: widget.dataSourceId, config: widget.config, filter: widget.filter || null, cell: page.layouts.desktop[widget.id] || null, needsSetup: widgetNeedsSetup(widget, this.registry) })),
        dataSources: doc.dataSources.map(({ id, title, kind }) => ({ id, title, kind, connected: Boolean(resolveLayer(doc.dataSources.find((source) => source.id === id), this.layers() || [])) })),
        filters: doc.filters,
        interactions: doc.interactions,
        layers: (this.layers() || []).map(({ uid, title, queryable, fields }) => ({ uid, title, queryable, fields: (fields || []).map(({ name, alias, type }) => ({ name, alias, type })) })),
        widgetTypes: this.registry.describe(),
        commands: Object.fromEntries(Object.entries(DASHBOARD_COMMANDS).map(([name, spec]) => [name, spec.description])),
      } };
    },

    "dashboard.updateMetadata"(args) {
      const doc = this.dashboard;
      if (args.title != null) doc.title = String(args.title).trim().slice(0, 160) || doc.title;
      if (args.description != null) doc.description = String(args.description).slice(0, 2000);
      if (args.attribution != null) doc.attribution = String(args.attribution).slice(0, 500);
      if (args.theme != null) {
        if (!THEMES.includes(args.theme)) return fail(`Theme must be one of: ${THEMES.join(", ")}.`);
        doc.theme = { ...doc.theme, mode: args.theme };
      }
      return this.#commit(doc, "dashboard.updateMetadata");
    },

    "dashboard.setStyle"(args) {
      const doc = this.dashboard;
      let style = args.reset ? normalizeStyle() : structuredClone(doc.theme.style);
      if (args.look != null) {
        const look = lookStyle(args.look);
        if (!look) return fail(`There is no “${args.look}” look.`, `Looks: ${Object.keys(LOOKS).join(", ")}.`);
        doc.theme = { ...doc.theme, mode: look.mode };
        style = look.style;
      }
      const parts = [["fonts", FONT_ROLES, (value) => Object.hasOwn(FONTS, value), `Fonts: ${Object.keys(FONTS).join(", ")}.`], ["colors", COLOR_ROLES, (value) => /^#[0-9a-f]{6}$/i.test(value), "Colors are written #rrggbb, like #f2a93b."]];
      for (const [part, roles, valid, hint] of parts) {
        if (args[part] == null) continue;
        if (typeof args[part] !== "object" || Array.isArray(args[part])) return fail(`${part} must be an object.`);
        for (const [role, value] of Object.entries(args[part])) {
          if (!Object.hasOwn(roles, role)) return fail(`There is no “${role}” in ${part}.`, `It takes: ${Object.keys(roles).join(", ")}.`);
          if (value == null || value === "") { delete style[part][role]; continue; }
          if (typeof value !== "string" || !valid(value)) return fail(`“${value}” can't be used for ${part}.${role}.`, hint);
          style[part][role] = value;
        }
      }
      if (args.effects != null) {
        if (typeof args.effects !== "object" || Array.isArray(args.effects)) return fail("effects must be an object.");
        for (const [name, value] of Object.entries(args.effects)) {
          const effect = EFFECTS[name];
          if (!effect || !Object.hasOwn(EFFECTS, name)) return fail(`There is no “${name}” effect.`, `Effects: ${Object.keys(EFFECTS).join(", ")}.`);
          if (value == null || value === "") { delete style.effects[name]; continue; }
          if (!Object.hasOwn(effect.values, value)) return fail(`The ${name} effect takes: ${Object.keys(effect.values).join(", ")}.`);
          style.effects[name] = value;
        }
      }
      doc.theme = { ...doc.theme, style: normalizeStyle(style) };
      return this.#commit(doc, "dashboard.setStyle", { result: { theme: doc.theme.mode, style: doc.theme.style } });
    },

    "dashboard.addWidget"(args) {
      const entry = this.registry.get(args.type);
      if (!entry) return fail(`There is no “${args.type}” widget.`, `Widget types: ${this.registry.list().map((item) => item.type).join(", ")}.`);
      if (entry.resources.singleton && this.#dashboard.widgets.some((widget) => widget.type === args.type)) return fail(`A dashboard can have one ${entry.displayName} widget in this version.`, "Resize or move the existing one instead.");
      const doc = this.dashboard;
      let dataSourceId = args.dataSourceId || null;
      if (args.layer) dataSourceId = this.#sourceFor(doc, args.layer);
      if (dataSourceId && !doc.dataSources.some((source) => source.id === dataSourceId)) return fail(`There is no data source “${dataSourceId}”.`, "Pass layer with a map layer's title instead.");
      if (!dataSourceId && entry.needsData && doc.dataSources.length === 1) dataSourceId = doc.dataSources[0].id;
      const config = this.registry.defaults(args.type, args.config || {});
      // Fill obvious field choices so a new chart shows something at once.
      const fields = dataSourceId ? this.#fields(doc, dataSourceId) : [];
      if (["bar-chart", "filter"].includes(args.type) && !config.category && !config.field) {
        const [best] = suggestFields(fields, "category");
        if (best) config[args.type === "filter" ? "field" : "category"] = best;
      }
      if (args.type === "line-chart" && !config.category) config.category = suggestFields(fields, "timestamp")[0] || undefined;
      const id = newId("w");
      doc.widgets.push({ id, type: args.type, version: entry.version, dataSourceId, config });
      if (!args.config?.stops) this.#fillStory(doc, doc.widgets.at(-1), { force: true });
      this.#place(doc, id, args.type, args.cell || null);
      return this.#commit(doc, "dashboard.addWidget", { result: { widgetId: id } });
    },

    "dashboard.updateWidget"(args) {
      const doc = this.dashboard;
      const widget = this.#widget(doc, args.widgetId);
      if (widget.unsupported) return fail("This widget type isn't supported in this version, so its settings can't be edited here.");
      if (args.config == null || typeof args.config !== "object") return fail("config must be an object of settings.");
      const known = Object.keys(this.registry.get(widget.type).configSchema.properties);
      const unknown = Object.keys(args.config).filter((key) => !known.includes(key));
      if (unknown.length) return fail(`${widget.type} has no setting: ${unknown.join(", ")}.`, `Its settings: ${known.join(", ")}.`);
      widget.config = { ...widget.config, ...args.config };
      for (const [key, value] of Object.entries(widget.config)) if (value === null) delete widget.config[key];
      const fields = widget.dataSourceId ? this.#fields(doc, widget.dataSourceId) : [];
      const badField = ["field", "category"].find((key) => args.config[key] && fields.length && !fields.some((item) => item.name === args.config[key]));
      if (badField) return fail(`The data has no field “${args.config[badField]}”.`, `Fields: ${fields.map((item) => item.name).join(", ")}.`);
      return this.#commit(doc, "dashboard.updateWidget");
    },

    "dashboard.removeWidget"(args) {
      const doc = this.dashboard;
      this.#widget(doc, args.widgetId);
      doc.widgets = doc.widgets.filter((widget) => widget.id !== args.widgetId);
      doc.filters = doc.filters.filter((filter) => filter.owner !== args.widgetId);
      for (const page of doc.pages) {
        delete page.layouts.desktop[args.widgetId];
        delete page.layouts.mobile[args.widgetId];
        page.layouts.desktop = compact(page.layouts.desktop);
        page.layouts.mobile = mobileLayout(page.layouts.desktop, page.layouts.mobile);
      }
      return this.#commit(doc, "dashboard.removeWidget");
    },

    "dashboard.bindData"(args) {
      const doc = this.dashboard;
      const widget = this.#widget(doc, args.widgetId);
      const sourceId = args.layer ? this.#sourceFor(doc, args.layer) : args.dataSourceId;
      if (!sourceId) return fail("Pass dataSourceId or layer.");
      if (!doc.dataSources.some((source) => source.id === sourceId)) return fail(`There is no data source “${sourceId}”.`);
      if (widget.dataSourceId !== sourceId) {
        // Field choices belong to the old data; keep only those the new data has.
        const fields = this.#fields(doc, sourceId);
        for (const key of ["field", "category"]) if (widget.config[key] && fields.length && !fields.some((item) => item.name === widget.config[key])) delete widget.config[key];
        doc.filters = doc.filters.filter((filter) => filter.owner !== widget.id);
        // Its own filter names the old data's fields.
        delete widget.filter;
      }
      widget.dataSourceId = sourceId;
      return this.#commit(doc, "dashboard.bindData", { result: { dataSourceId: sourceId } });
    },

    "dashboard.connectWaiting"(args) {
      const doc = this.dashboard;
      const waiting = doc.widgets.filter((widget) => widgetWaitsForData(widget, this.registry));
      if (!waiting.length) return fail("Every widget that needs data has some.");
      const sourceId = this.#sourceFor(doc, args.layer);
      const fields = this.#fields(doc, sourceId);
      for (const widget of waiting) {
        widget.dataSourceId = sourceId;
        const config = widget.config;
        const choose = (key, role) => {
          if (config[key] && fields.some((field) => field.name === config[key])) return;
          const [best] = suggestFields(fields, role);
          if (best) config[key] = best;
          else delete config[key];
        };
        const charts = ["bar-chart", "line-chart"].includes(widget.type);
        if (charts) choose("category", widget.type === "line-chart" ? "timestamp" : "category");
        if (widget.type === "filter") choose("field", "category");
        if ((charts || widget.type === "metric") && config.aggregation !== "count") choose("field", "measure");
      }
      const needsSetup = waiting.filter((widget) => widgetNeedsSetup(widget, this.registry)).length;
      return this.#commit(doc, "dashboard.connectWaiting", { result: { dataSourceId: sourceId, connected: waiting.length, needsSetup } });
    },

    "dashboard.setLayout"(args) {
      const doc = this.dashboard;
      const widget = this.#widget(doc, args.widgetId);
      const page = doc.pages.find((item) => item.layouts.desktop[widget.id]) || doc.pages[0];
      if ((args.device || "desktop") === "desktop") {
        if (!args.cell) return fail("Desktop layout needs cell: { x, y, w, h }.");
        const entry = this.registry.get(widget.type) || {};
        const cell = normalizeCell({ ...page.layouts.desktop[widget.id], ...args.cell }, entry);
        page.layouts.desktop = resolveCollisions({ ...page.layouts.desktop, [widget.id]: cell }, widget.id);
        page.layouts.mobile = mobileLayout(page.layouts.desktop, page.layouts.mobile);
      } else {
        const mobile = page.layouts.mobile;
        const current = mobile[widget.id] || {};
        if (Number.isInteger(args.order)) {
          // Move to `order` and renumber the rest around it.
          const ids = Object.keys(mobile).sort((a, b) => mobile[a].order - mobile[b].order).filter((id) => id !== widget.id);
          ids.splice(Math.max(0, Math.min(ids.length, args.order)), 0, widget.id);
          ids.forEach((id, order) => { mobile[id] = { ...mobile[id], order, custom: true }; });
        }
        mobile[widget.id] = { ...mobile[widget.id], h: args.h ?? current.h, hidden: args.hidden ?? current.hidden };
        page.layouts.mobile = mobileLayout(page.layouts.desktop, mobile);
      }
      return this.#commit(doc, "dashboard.setLayout");
    },

    "dashboard.setFilter"(args) {
      const doc = this.dashboard;
      if (!doc.dataSources.some((source) => source.id === args.sourceId)) return fail(`There is no data source “${args.sourceId}”.`);
      const { filter, error } = normalizeFilter(args);
      if (error) return fail(error);
      doc.filters = upsertFilter(doc.filters, filter);
      // Filters are what the viewer is looking at, not an edit: no undo step.
      return this.#commit(doc, "dashboard.setFilter", { history: false, result: { filterId: filter.id } });
    },

    "dashboard.setWidgetFilter"(args) {
      const doc = this.dashboard;
      const widget = this.#widget(doc, args.widgetId);
      if (widget.unsupported) return fail("This widget type isn't supported in this version, so its filter can't be changed here.");
      if (!this.registry.get(widget.type)?.needsData) return fail(`A ${widget.type} widget doesn't show records, so it can't be filtered.`);
      if (!Array.isArray(args.conditions)) return fail("conditions must be a list; an empty list removes the filter.");
      if (!args.conditions.length) delete widget.filter;
      else {
        if (!widget.dataSourceId) return fail("Connect this widget to data before filtering it.");
        const fields = this.#fields(doc, widget.dataSourceId);
        if (!fields.length) return fail("This widget's data isn't on the map, so its fields can't be checked.", "Add the layer in GISMap Online first.");
        const { filter, error } = normalizeWidgetFilter({ conditions: args.conditions, logic: args.logic }, fields);
        if (error) return fail(error, `Fields: ${fields.map((item) => item.name).join(", ")}.`);
        if (filter) widget.filter = filter;
        else return fail("Complete a condition first: each needs a field, an operator and a value.");
      }
      return this.#commit(doc, "dashboard.setWidgetFilter");
    },

    "dashboard.clearFilters"(args) {
      const doc = this.dashboard;
      doc.filters = doc.filters.filter((filter) => (args.id && filter.id !== args.id) || (args.owner && filter.owner !== args.owner));
      return this.#commit(doc, "dashboard.clearFilters", { history: false });
    },

    "dashboard.setInteraction"(args) {
      const doc = this.dashboard;
      const interaction = doc.interactions.find((item) => item.id === args.id);
      if (!interaction) return fail(`There is no interaction “${args.id}”.`, `Interactions: ${doc.interactions.map((item) => item.id).join(", ")}.`);
      interaction.enabled = Boolean(args.enabled);
      if (!interaction.enabled && args.id === "crossfilter") doc.filters = doc.filters.filter((filter) => !filter.owner);
      return this.#commit(doc, "dashboard.setInteraction");
    },

    "dashboard.listTemplates"() {
      return { ok: true, result: BUILT_IN_TEMPLATES.map(({ id, title, description, widgets }) => ({ id, title, description, widgets: widgets.map(({ type, bind }) => ({ type, roles: Object.values(bind || {}) })) })) };
    },

    "dashboard.applyTemplate"(args) {
      const template = BUILT_IN_TEMPLATES.find((item) => item.id === args.templateId);
      if (!template) return fail(`No template “${args.templateId}”.`, `Templates: ${BUILT_IN_TEMPLATES.map((item) => item.id).join(", ")}.`);
      const doc = this.dashboard;
      let sourceId = args.dataSourceId || null;
      if (args.layer) sourceId = this.#sourceFor(doc, args.layer);
      if (!sourceId && doc.dataSources.length) sourceId = doc.dataSources[0].id;
      const unresolved = this.#replaceWidgets(doc, template, sourceId);
      return this.#commit(doc, "dashboard.applyTemplate", { result: { unresolved } });
    },

    "dashboard.syncStory"(args) {
      const doc = this.dashboard;
      if (!this.stories?.()) return fail("There's no GISMap project to read bookmarks, a tour or a briefing from.", "Open the dashboard in GISMap Online.");
      const targets = args.widgetId ? [this.#widget(doc, args.widgetId)] : doc.widgets.filter((widget) => STORY_TYPES.includes(widget.type));
      if (args.widgetId && !STORY_TYPES.includes(targets[0].type)) return fail(`“${args.widgetId}” isn't a Bookmarks, Tour or Briefing widget.`);
      const changed = targets.filter((widget) => this.#fillStory(doc, widget, { force: Boolean(args.widgetId) })).map((widget) => widget.id);
      if (!changed.length) return { ok: true, result: { changed: [] }, warnings: [] };
      // Following the project is not an edit of the dashboard, so it has no undo step.
      return this.#commit(doc, "dashboard.syncStory", { history: false, result: { changed } });
    },

    "dashboard.validate"() {
      const checked = this.#validated(this.#dashboard);
      const needsSetup = this.#dashboard.widgets.map((widget) => ({ widgetId: widget.id, type: widget.type, problem: widgetNeedsSetup(widget, this.registry) })).filter((item) => item.problem);
      const disconnected = this.#dashboard.dataSources.filter((source) => !resolveLayer(source, this.layers() || [])).map((source) => ({ dataSourceId: source.id, title: source.title, problem: "This layer isn't on the map. Add it in GISMap Online to see its data." }));
      return { ok: true, result: { valid: checked.ok, errors: checked.errors, warnings: checked.warnings, needsSetup, disconnected } };
    },

    "dashboard.export"() {
      const doc = this.#dashboard;
      const name = doc.title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "dashboard";
      return { ok: true, result: { fileName: `${name}.gisdashboard`, mimeType: "application/json", text: serializeDashboard(doc) } };
    },
  };
}
