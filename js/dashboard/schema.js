// The .gisdashboard document (spec §12, §13.2): versioned, declarative JSON
// with no rendering state, credentials or code. Everything that enters the
// studio from a file, a link or an agent passes validateDashboard first.
import { stripUrlCredentials } from "../project-privacy.js?v=0.62.7-save-all";
import { STORY_TYPES, normalizeStops } from "./story.js?v=0.4.0-styles";
import { normalizeFilter, normalizeWidgetFilter } from "./filters.js?v=0.131.0-discover-language";
import { mobileLayout, normalizeCell } from "./layout.js?v=0.4.0-styles";
import { safeUrl } from "./widgets.js?v=0.4.0-styles";
import { normalizeStyle } from "./theme.js?v=0.4.0-styles";

export const DASHBOARD_FORMAT = "gisdashboard";
export const DASHBOARD_SCHEMA_VERSION = 1;
export const DASHBOARD_FILE_EXTENSION = ".gisdashboard";
export const DATA_SOURCE_KINDS = Object.freeze(["map-layer"]);
export const THEMES = Object.freeze(["gismap", "light", "dark", "high-contrast"]);
export const LIMITS = Object.freeze({ widgets: 200, dataSources: 50, pages: 20, filters: 100, bytes: 2_000_000 });

const ID = /^[A-Za-z0-9_-]{1,64}$/;
const now = () => new Date().toISOString();
const str = (value, max, fallback = "") => typeof value === "string" ? value.slice(0, max) : fallback;
const isObject = (value) => value != null && typeof value === "object" && !Array.isArray(value);

export function newId(prefix = "w") {
  const random = globalThis.crypto?.randomUUID?.().replaceAll("-", "").slice(0, 10) || Math.random().toString(36).slice(2, 12);
  return `${prefix}_${random}`;
}

/** An empty, valid dashboard. Nothing is required up front (spec §3). */
export function createDashboard({ title = "Untitled dashboard", description = "" } = {}) {
  const time = now();
  return {
    format: DASHBOARD_FORMAT,
    schemaVersion: DASHBOARD_SCHEMA_VERSION,
    id: newId("dash"),
    title: str(title, 160) || "Untitled dashboard",
    description: str(description, 2000),
    attribution: "",
    createdAt: time,
    updatedAt: time,
    dataSources: [],
    pages: [{ id: "page_1", title: "Page 1", layouts: { desktop: {}, mobile: {} } }],
    widgets: [],
    interactions: [{ id: "crossfilter", trigger: "chart.category.selected", scope: "dashboard", action: "filter" }, { id: "table-to-map", trigger: "table.record.selected", scope: "dashboard", action: "highlight" }],
    filters: [],
    theme: { mode: "gismap", style: normalizeStyle() },
    map: null,
    sharing: {},
  };
}

/** Old documents brought up to the current schema. Unknown keys are kept. */
export function migrateDashboard(input) {
  const doc = structuredClone(input);
  if (doc.schemaVersion == null) {
    // Version 0 (pre-release drafts) kept one flat layout on the dashboard.
    doc.schemaVersion = 1;
    if (!Array.isArray(doc.pages)) doc.pages = [{ id: "page_1", title: "Page 1", layouts: { desktop: doc.layout || {}, mobile: {} } }];
    delete doc.layout;
  }
  return doc;
}

function validateDataSource(source, index, errors, warnings) {
  const path = `dataSources[${index}]`;
  if (!isObject(source)) return errors.push({ path, message: "A data source must be an object." }), null;
  if (!ID.test(source.id || "")) return errors.push({ path: `${path}.id`, message: "A data source needs an id of letters, digits, _ or -." }), null;
  if (!DATA_SOURCE_KINDS.includes(source.kind)) return errors.push({ path: `${path}.kind`, message: `Data source kind must be one of: ${DATA_SOURCE_KINDS.join(", ")}.` }), null;
  const layer = isObject(source.layer) ? source.layer : {};
  let url = null;
  if (layer.url) {
    if (!safeUrl(layer.url)) return errors.push({ path: `${path}.layer.url`, message: "A data source address must be http:// or https://." }), null;
    const stripped = stripUrlCredentials(layer.url);
    if (stripped.stripped) warnings.push({ path: `${path}.layer.url`, message: `Credentials were removed from “${source.title || source.id}”.` });
    url = stripped.url;
  }
  return {
    id: source.id,
    kind: source.kind,
    title: str(source.title, 160) || str(layer.title, 160) || source.id,
    layer: { title: str(layer.title, 160), url, fileName: str(layer.fileName, 260) || null, serviceLayerId: layer.serviceLayerId ?? null },
    refresh: { mode: ["manual", "open"].includes(source.refresh?.mode) ? source.refresh.mode : "open" },
  };
}

function validateWidget(widget, index, registry, errors, warnings) {
  const path = `widgets[${index}]`;
  if (!isObject(widget)) return errors.push({ path, message: "A widget must be an object." }), null;
  if (!ID.test(widget.id || "")) return errors.push({ path: `${path}.id`, message: "A widget needs an id of letters, digits, _ or -." }), null;
  const config = isObject(widget.config) ? widget.config : {};
  const base = { id: widget.id, type: String(widget.type || ""), version: Number.isInteger(widget.version) ? widget.version : 1, dataSourceId: widget.dataSourceId ? String(widget.dataSourceId) : null };
  const entry = registry?.get(base.type);
  if (!entry) {
    // Spec §12.3: keep what we cannot draw, so saving again loses nothing.
    warnings.push({ path: `${path}.type`, message: `Widget type “${base.type}” isn't supported in this version; it is kept as is.` });
    return { ...base, config: structuredClone(config), ...(isObject(widget.filter) ? { filter: structuredClone(widget.filter) } : {}), unsupported: true };
  }
  const problems = registry.validateConfig(base.type, config);
  problems.forEach((message) => errors.push({ path: `${path}.config`, message: `${entry.displayName} “${widget.id}”: ${message}` }));
  const result = { ...base, config: registry.defaults(base.type, config) };
  // A story widget's places are checked one by one: bounded text, safe addresses, no credentials.
  if (STORY_TYPES.includes(base.type)) result.config.stops = normalizeStops(result.config.stops);
  if (widget.filter != null) {
    const { filter, error } = normalizeWidgetFilter(widget.filter);
    if (error) warnings.push({ path: `${path}.filter`, message: `Widget “${widget.id}”: its filter was left out. ${error}` });
    else if (filter) result.filter = filter;
  }
  return result;
}

/**
 * Validates and normalizes a dashboard document. Returns
 * `{ ok, dashboard, errors, warnings }`; `dashboard` is null when not ok.
 * Errors reject the document; warnings describe what was repaired.
 */
export function validateDashboard(input, { registry } = {}) {
  const errors = [], warnings = [];
  if (!isObject(input)) return { ok: false, dashboard: null, errors: [{ path: "", message: "A dashboard must be a JSON object." }], warnings };
  if (input.format != null && input.format !== DASHBOARD_FORMAT) errors.push({ path: "format", message: `This is not a GISMap dashboard (format “${input.format}”).` });
  if (Number(input.schemaVersion) > DASHBOARD_SCHEMA_VERSION) errors.push({ path: "schemaVersion", message: `This dashboard was made by a newer GISMap Online (schema ${input.schemaVersion}). Reload the page to update, then open it again.` });
  if (errors.length) return { ok: false, dashboard: null, errors, warnings };
  const doc = migrateDashboard(input);
  const arrays = { dataSources: LIMITS.dataSources, widgets: LIMITS.widgets, pages: LIMITS.pages, filters: LIMITS.filters };
  for (const [key, max] of Object.entries(arrays)) {
    if (doc[key] == null) doc[key] = [];
    if (!Array.isArray(doc[key])) errors.push({ path: key, message: `${key} must be a list.` });
    else if (doc[key].length > max) errors.push({ path: key, message: `A dashboard can have at most ${max} ${key}.` });
  }
  if (!ID.test(doc.id || "")) errors.push({ path: "id", message: "The dashboard needs an id of letters, digits, _ or -." });
  if (errors.length) return { ok: false, dashboard: null, errors, warnings };

  const dataSources = doc.dataSources.map((source, index) => validateDataSource(source, index, errors, warnings)).filter(Boolean);
  const sourceIds = new Set(dataSources.map((source) => source.id));
  if (sourceIds.size !== dataSources.length) errors.push({ path: "dataSources", message: "Two data sources share an id." });

  const widgets = doc.widgets.map((widget, index) => validateWidget(widget, index, registry, errors, warnings)).filter(Boolean);
  const widgetIds = new Set(widgets.map((widget) => widget.id));
  if (widgetIds.size !== widgets.length) errors.push({ path: "widgets", message: "Two widgets share an id." });
  widgets.forEach((widget, index) => {
    if (widget.dataSourceId && !sourceIds.has(widget.dataSourceId)) {
      warnings.push({ path: `widgets[${index}].dataSourceId`, message: `Widget “${widget.id}” used a data source that isn't in this file; choose its data again.` });
      widget.dataSourceId = null;
    }
  });

  const placed = new Set();
  const pages = (doc.pages.length ? doc.pages : [{ id: "page_1", title: "Page 1" }]).map((page, index) => {
    const desktop = {};
    for (const [widgetId, cell] of Object.entries(isObject(page?.layouts?.desktop) ? page.layouts.desktop : {})) {
      if (!widgetIds.has(widgetId) || placed.has(widgetId)) { warnings.push({ path: `pages[${index}].layouts.desktop.${widgetId}`, message: `A layout entry for a missing widget “${widgetId}” was removed.` }); continue; }
      placed.add(widgetId);
      const entry = registry?.get(widgets.find((widget) => widget.id === widgetId).type);
      desktop[widgetId] = normalizeCell(cell, entry || {});
    }
    return { id: ID.test(page?.id || "") ? page.id : `page_${index + 1}`, title: str(page?.title, 120) || `Page ${index + 1}`, layouts: { desktop, mobile: mobileLayout(desktop, isObject(page?.layouts?.mobile) ? page.layouts.mobile : {}) } };
  });
  // A widget with no place on any page goes at the bottom of the first page.
  for (const widget of widgets) {
    if (placed.has(widget.id)) continue;
    const layout = pages[0].layouts.desktop;
    const bottom = Math.max(0, ...Object.values(layout).map((cell) => cell.y + cell.h));
    const size = registry?.get(widget.type)?.defaultSize || { w: 4, h: 4 };
    layout[widget.id] = { x: 0, y: bottom, ...size };
    pages[0].layouts.mobile = mobileLayout(layout, pages[0].layouts.mobile);
  }

  const filters = [];
  doc.filters.forEach((filter, index) => {
    const result = normalizeFilter(filter);
    if (result.error) warnings.push({ path: `filters[${index}]`, message: `A saved filter was left out: ${result.error}` });
    else if (!sourceIds.has(result.filter.sourceId)) warnings.push({ path: `filters[${index}]`, message: "A saved filter for a missing data source was left out." });
    else filters.push(result.filter);
  });

  if (errors.length) return { ok: false, dashboard: null, errors, warnings };
  const known = new Set(["format", "schemaVersion", "id", "title", "description", "attribution", "createdAt", "updatedAt", "dataSources", "pages", "widgets", "interactions", "filters", "theme", "map", "sharing", "layout"]);
  const extra = Object.fromEntries(Object.entries(doc).filter(([key]) => !known.has(key)));
  const dashboard = {
    ...extra,
    format: DASHBOARD_FORMAT,
    schemaVersion: DASHBOARD_SCHEMA_VERSION,
    id: doc.id,
    title: str(doc.title, 160) || "Untitled dashboard",
    description: str(doc.description, 2000),
    attribution: str(doc.attribution, 500),
    createdAt: str(doc.createdAt, 40) || now(),
    updatedAt: str(doc.updatedAt, 40) || now(),
    dataSources,
    pages,
    widgets,
    interactions: Array.isArray(doc.interactions) ? doc.interactions.filter(isObject).slice(0, 100).map((item) => structuredClone(item)) : [],
    filters,
    theme: normalizeTheme(doc.theme),
    map: isObject(doc.map) ? sanitizeMapState(doc.map) : null,
    sharing: isObject(doc.sharing) ? { exportedAt: str(doc.sharing.exportedAt, 40) || undefined } : {},
  };
  return { ok: true, dashboard, errors, warnings };
}

/**
 * The mode plus a style of fonts, colors and effects chosen from fixed lists
 * (theme.js). The accent of early drafts becomes the style's accent color.
 */
export function normalizeTheme(theme) {
  const input = isObject(theme) ? theme : {};
  const style = isObject(input.style) ? structuredClone(input.style) : {};
  if (typeof input.accent === "string" && !style.colors?.accent) style.colors = { ...(isObject(style.colors) ? style.colors : {}), accent: input.accent };
  return { mode: THEMES.includes(input.mode) ? input.mode : "gismap", style: normalizeStyle(style) };
}

/** The saved map view: plain numbers and a basemap id only. */
function sanitizeMapState(map) {
  const view = isObject(map.view) ? Object.fromEntries(Object.entries(map.view).filter(([, value]) => typeof value === "number" && Number.isFinite(value) || Array.isArray(value) && value.every((item) => typeof item === "number"))) : null;
  return { view, basemap: str(map.basemap, 80) || null, projectName: str(map.projectName, 160) || null };
}

/** Text for a .gisdashboard file. Credentials are never written (spec §18). */
export function serializeDashboard(dashboard) {
  const copy = structuredClone(dashboard);
  for (const source of copy.dataSources || []) if (source.layer?.url) source.layer.url = stripUrlCredentials(source.layer.url).url;
  copy.sharing = { ...(copy.sharing || {}), exportedAt: now() };
  return JSON.stringify(copy, null, 2);
}

/** Parses and validates file text; never throws. */
export function parseDashboard(text, { registry } = {}) {
  if (typeof text !== "string") return { ok: false, dashboard: null, errors: [{ path: "", message: "The file is empty." }], warnings: [] };
  if (text.length > LIMITS.bytes) return { ok: false, dashboard: null, errors: [{ path: "", message: "The file is larger than 2 MB, too large for a dashboard definition." }], warnings: [] };
  let json;
  try { json = JSON.parse(text); } catch (error) { return { ok: false, dashboard: null, errors: [{ path: "", message: `The file isn't valid JSON: ${error.message}` }], warnings: [] }; }
  return validateDashboard(json, { registry });
}
