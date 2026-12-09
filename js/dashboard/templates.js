// Declarative templates (spec §4). A template names the kinds of field it
// needs (roles), never field names; suggestFields picks candidates from a
// layer's schema, and a widget whose role can't be filled is left marked as
// needing setup rather than showing a made-up number.
import { fieldKind } from "../presentation-query.js?v=0.30.0";

export const TEMPLATE_VERSION = 1;

const ID_LIKE = /^(objectid|fid|oid|gid|id|globalid|shape_?(length|area|leng)|.*_id|.*guid)$/i;
const ROLE_HINTS = {
  category: /type|categor|class|status|kind|group|cause|county|state|region|district|zone|cause|agency/i,
  status: /status|state|condition|phase|stage/i,
  region: /county|state|region|district|zone|province|country|city|ward/i,
  measure: /acre|area|count|pop|value|amount|total|length|size|cost|score|rate|height|depth|mag/i,
  timestamp: /year|date|time|month|day|created|updated/i,
};

/** Fields that suit a role, best first. `fields` are layer fields ({ name, alias, type }). */
export function suggestFields(fields = [], role) {
  const usable = fields.filter((field) => field?.name && !/geometry|blob|raster/i.test(field.type || "") && fieldKind(field) !== "boolean");
  const score = (field) => {
    const kind = fieldKind(field);
    const name = `${field.name} ${field.alias || ""}`;
    const idLike = ID_LIKE.test(field.name) || /oid/i.test(field.type || "");
    let value = 0;
    if (role === "measure") value = kind === "number" && !idLike ? 2 : -10;
    else if (role === "timestamp") value = kind === "date" ? 3 : kind === "number" && /year/i.test(name) ? 2 : -10;
    else value = kind === "text" && !idLike ? 2 : kind === "number" && /year|code|class/i.test(name) && !idLike ? 0 : -10;
    if (ROLE_HINTS[role]?.test(name)) value += 1;
    // Names and descriptions are usually unique per record: poor groups.
    if (role !== "measure" && /name|desc|comment|note|address/i.test(field.name)) value -= 1;
    return value;
  };
  return usable.map((field) => ({ field, score: score(field) })).filter(({ score: value }) => value > 0).sort((a, b) => b.score - a.score).map(({ field }) => field.name);
}

/**
 * Built-in templates. `bind` maps a widget setting to a role; `cell` places
 * the widget on the 12-column grid.
 */
export const BUILT_IN_TEMPLATES = Object.freeze([
  {
    id: "blank", version: TEMPLATE_VERSION, title: "Blank canvas", description: "An empty dashboard with the full widget library.", widgets: [],
  },
  {
    id: "map-story", version: TEMPLATE_VERSION, title: "Map Story",
    description: "The map with this project's briefing, tour and bookmarks beside it, and the records below. Each slide, chapter or bookmark moves the map.",
    widgets: [
      { key: "map", type: "map", config: { title: "" }, cell: { x: 0, y: 0, w: 8, h: 9 } },
      { key: "briefing", type: "briefing", config: { title: "Briefing" }, cell: { x: 8, y: 0, w: 4, h: 9 } },
      { key: "tour", type: "tour", config: { title: "Tour" }, cell: { x: 0, y: 9, w: 5, h: 6 } },
      { key: "bookmarks", type: "bookmarks", config: { title: "Bookmarks" }, cell: { x: 5, y: 9, w: 3, h: 6 } },
      { key: "count", type: "metric", config: { title: "Records", aggregation: "count" }, cell: { x: 8, y: 9, w: 4, h: 2 } },
      { key: "table", type: "table", config: { title: "Records" }, cell: { x: 8, y: 11, w: 4, h: 4 } },
    ],
  },
  {
    id: "spatial-explorer", version: TEMPLATE_VERSION, title: "Spatial Explorer",
    description: "A large map with a filter and the attribute table.",
    widgets: [
      { key: "map", type: "map", config: { title: "" }, cell: { x: 0, y: 0, w: 9, h: 9 } },
      { key: "filter", type: "filter", config: { title: "Filter" }, bind: { field: "category" }, cell: { x: 9, y: 0, w: 3, h: 2 } },
      { key: "count", type: "metric", config: { title: "Records shown", aggregation: "count" }, cell: { x: 9, y: 2, w: 3, h: 2 } },
      { key: "about", type: "text", config: { title: "About this map", markdown: "Click a row to find it on the map. Choose a value in the filter to narrow every widget." }, cell: { x: 9, y: 4, w: 3, h: 5 } },
      { key: "table", type: "table", config: { title: "Records" }, cell: { x: 0, y: 9, w: 12, h: 6 } },
    ],
  },
  {
    id: "spatial-analytics", version: TEMPLATE_VERSION, title: "Spatial Analytics",
    description: "Key numbers, category and trend charts beside the map. Click a bar to filter everything.",
    widgets: [
      { key: "count", type: "metric", config: { title: "Records", aggregation: "count" }, cell: { x: 0, y: 0, w: 3, h: 2 } },
      { key: "total", type: "metric", config: { title: "Total", aggregation: "sum" }, bind: { field: "measure" }, cell: { x: 3, y: 0, w: 3, h: 2 } },
      { key: "average", type: "metric", config: { title: "Average", aggregation: "avg", precision: 1 }, bind: { field: "measure" }, cell: { x: 6, y: 0, w: 3, h: 2 } },
      { key: "filter", type: "filter", config: { title: "Filter" }, bind: { field: "category" }, cell: { x: 9, y: 0, w: 3, h: 2 } },
      { key: "map", type: "map", config: { title: "" }, cell: { x: 0, y: 2, w: 7, h: 8 } },
      { key: "bars", type: "bar-chart", config: { title: "By category", aggregation: "count" }, bind: { category: "category" }, cell: { x: 7, y: 2, w: 5, h: 4 } },
      { key: "trend", type: "line-chart", config: { title: "Over time", aggregation: "count" }, bind: { category: "timestamp" }, cell: { x: 7, y: 6, w: 5, h: 4 } },
    ],
  },
  {
    id: "executive", version: TEMPLATE_VERSION, title: "Executive Intelligence",
    description: "Headline numbers first, a compact map and a ranking.",
    widgets: [
      { key: "heading", type: "text", config: { title: "Summary", markdown: "Headline figures for the selected data. Every number recalculates when you filter." }, cell: { x: 0, y: 0, w: 12, h: 2 } },
      { key: "count", type: "metric", config: { title: "Records", aggregation: "count" }, cell: { x: 0, y: 2, w: 4, h: 2 } },
      { key: "total", type: "metric", config: { title: "Total", aggregation: "sum" }, bind: { field: "measure" }, cell: { x: 4, y: 2, w: 4, h: 2 } },
      { key: "max", type: "metric", config: { title: "Largest", aggregation: "max" }, bind: { field: "measure" }, cell: { x: 8, y: 2, w: 4, h: 2 } },
      { key: "bars", type: "bar-chart", config: { title: "Top categories", aggregation: "count", top: 8 }, bind: { category: "category" }, cell: { x: 0, y: 4, w: 6, h: 6 } },
      { key: "map", type: "map", config: { title: "" }, cell: { x: 6, y: 4, w: 6, h: 6 } },
    ],
  },
]);

/**
 * Concrete widgets for a template, bound to one data source. Returns
 * `{ widgets: [{ type, config, cell, dataSourceId }], unresolved: [{ key, setting, role }] }`.
 * A role with no matching field leaves that setting empty and is reported.
 */
export function instantiateTemplate(template, { dataSourceId = null, fields = [] } = {}) {
  const unresolved = [];
  const widgets = (template?.widgets || []).map((spec) => {
    const config = structuredClone(spec.config || {});
    for (const [setting, role] of Object.entries(spec.bind || {})) {
      const [best] = suggestFields(fields, role);
      if (best) config[setting] = best;
      else unresolved.push({ key: spec.key, setting, role });
    }
    // A sum with no field left empty is drawn as "needs setup", never as 0 (renderer.js).
    // Story widgets find their own data: the briefing's layer, or none.
    const unbound = ["text", "image", "map", "bookmarks", "tour", "briefing"].includes(spec.type);
    return { key: spec.key, type: spec.type, config, cell: { ...spec.cell }, dataSourceId: unbound ? null : dataSourceId };
  });
  return { widgets, unresolved };
}
