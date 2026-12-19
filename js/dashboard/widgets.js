// Dashboard Studio widget registry (spec §6.9). Pure data: what each widget
// type is, which settings it takes and how big it may be. Rendering lives in
// renderer.js, so the registry can be read by tests, agents and the editor
// without loading any drawing code.

const GRID_COLUMNS = 12;

/**
 * Settings schemas are a small JSON-Schema subset (type, enum, minimum,
 * maximum, maxLength, default) that both the editor's forms and the command
 * validator understand.
 */
const text = (title, maxLength = 160, extra = {}) => ({ type: "string", title, maxLength, ...extra });
const field = (title, roles = []) => ({ type: "string", title, format: "field", roles, maxLength: 128 });
const AGGREGATIONS = ["count", "sum", "avg", "min", "max"];
/** A story widget's places; edited in GISMap's Bookmarks, Tour and Briefing tools, not in the settings panel. */
const STOPS = { type: "array", title: "Places", maxItems: 100, hidden: true, default: [] };

export class WidgetRegistry {
  #types = new Map();

  register(definition) {
    const type = String(definition?.type || "").trim();
    if (!/^[a-z][a-z0-9-]*$/.test(type)) throw new Error(`Widget type “${type}” must be lowercase letters, digits and dashes.`);
    if (this.#types.has(type)) throw new Error(`Widget type “${type}” is already registered.`);
    const size = (value, fallback) => ({ w: clampInt(value?.w, 1, GRID_COLUMNS, fallback.w), h: clampInt(value?.h, 1, 40, fallback.h) });
    const defaultSize = size(definition.defaultSize, { w: 4, h: 4 });
    const entry = Object.freeze({
      type,
      version: clampInt(definition.version, 1, 1000, 1),
      displayName: String(definition.displayName || type),
      icon: String(definition.icon || "▦"),
      category: String(definition.category || "General"),
      description: String(definition.description || ""),
      configSchema: Object.freeze(structuredClone(definition.configSchema || { type: "object", properties: {} })),
      dataTypes: Object.freeze([...(definition.dataTypes || [])]),
      fieldRoles: Object.freeze([...(definition.fieldRoles || [])]),
      needsData: Boolean(definition.needsData),
      defaultSize,
      minSize: size(definition.minSize, { w: 1, h: 1 }),
      maxSize: size(definition.maxSize, { w: GRID_COLUMNS, h: 40 }),
      subscribes: Object.freeze([...(definition.subscribes || [])]),
      emits: Object.freeze([...(definition.emits || [])]),
      exports: Object.freeze([...(definition.exports || [])]),
      resources: Object.freeze({ ...(definition.resources || {}) }),
    });
    this.#types.set(type, entry);
    return entry;
  }

  get(type) { return this.#types.get(type) || null; }
  has(type) { return this.#types.has(type); }
  list() { return [...this.#types.values()]; }

  /** Defaults from the schema, with `config` on top; unknown keys are kept so nothing is silently lost. */
  defaults(type, config = {}) {
    const entry = this.get(type);
    const result = {};
    for (const [key, schema] of Object.entries(entry?.configSchema.properties || {})) if (schema.default !== undefined) result[key] = structuredClone(schema.default);
    return { ...result, ...structuredClone(config || {}) };
  }

  /** Problems with a widget's settings, as readable sentences (empty when valid). */
  validateConfig(type, config = {}) {
    const entry = this.get(type);
    if (!entry) return [`Unknown widget type “${type}”.`];
    const errors = [];
    for (const [key, value] of Object.entries(config || {})) {
      const schema = entry.configSchema.properties?.[key];
      if (!schema || value == null) continue;
      const label = schema.title || key;
      if (schema.type === "string") {
        if (typeof value !== "string") errors.push(`${label} must be text.`);
        else if (schema.maxLength && value.length > schema.maxLength) errors.push(`${label} is longer than ${schema.maxLength} characters.`);
        else if (schema.enum && !schema.enum.includes(value)) errors.push(`${label} must be one of: ${schema.enum.join(", ")}.`);
        else if (schema.format === "uri" && value && !safeUrl(value)) errors.push(`${label} must be an https:// address.`);
      } else if (schema.type === "number" || schema.type === "integer") {
        if (typeof value !== "number" || !Number.isFinite(value)) errors.push(`${label} must be a number.`);
        else if (schema.type === "integer" && !Number.isInteger(value)) errors.push(`${label} must be a whole number.`);
        else if (schema.minimum != null && value < schema.minimum) errors.push(`${label} must be at least ${schema.minimum}.`);
        else if (schema.maximum != null && value > schema.maximum) errors.push(`${label} must be at most ${schema.maximum}.`);
      } else if (schema.type === "boolean" && typeof value !== "boolean") errors.push(`${label} must be true or false.`);
      else if (schema.type === "array") {
        if (!Array.isArray(value)) errors.push(`${label} must be a list.`);
        else if (schema.maxItems && value.length > schema.maxItems) errors.push(`${label} can have at most ${schema.maxItems} entries.`);
      }
    }
    return errors;
  }

  /** A machine-readable description for agents and the capability manifest. */
  describe() {
    return this.list().map(({ type, version, displayName, category, description, configSchema, fieldRoles, needsData, defaultSize, minSize, maxSize, emits, subscribes }) => ({ type, version, displayName, category, description, configSchema, fieldRoles, needsData, defaultSize, minSize, maxSize, emits, subscribes }));
  }
}

export function clampInt(value, min, max, fallback) {
  const number = Math.round(Number(value));
  return Number.isFinite(number) ? Math.min(max, Math.max(min, number)) : fallback;
}

/** An http(s) address, or null. Images, links and media never take javascript:, data: or file: URLs. */
export function safeUrl(value) {
  try {
    const url = new URL(String(value));
    return url.protocol === "https:" || url.protocol === "http:" ? url.href : null;
  } catch { return null; }
}

export const BUILT_IN_WIDGETS = Object.freeze([
  {
    type: "map", displayName: "Map", icon: "🗺", category: "Map and data",
    description: "The GISMap Online map, with its layers, styles and selection. Selecting a feature highlights it in linked tables.",
    configSchema: { type: "object", properties: {
      title: text("Title", 160, { default: "" }),
      filterMap: { type: "boolean", title: "Show dashboard filters on the map", default: true },
    } },
    defaultSize: { w: 8, h: 8 }, minSize: { w: 3, h: 4 },
    emits: ["map.feature.selected"], subscribes: ["filter.changed", "table.record.selected"],
    exports: ["png"], resources: { live: true, singleton: true },
  },
  {
    type: "metric", displayName: "Metric", icon: "#", category: "Numbers and charts",
    description: "One number: a record count, or the sum, average, minimum or maximum of a field, recalculated for the active filters.",
    configSchema: { type: "object", properties: {
      title: text("Title", 160, { default: "Records" }),
      aggregation: { type: "string", title: "Calculation", enum: AGGREGATIONS, default: "count" },
      field: field("Field", ["measure"]),
      unit: text("Unit", 24, { default: "" }),
      precision: { type: "integer", title: "Decimal places", minimum: 0, maximum: 6, default: 0 },
    } },
    dataTypes: ["features", "table"], fieldRoles: ["measure"], needsData: true,
    defaultSize: { w: 3, h: 2 }, minSize: { w: 2, h: 2 }, maxSize: { w: 6, h: 4 },
    subscribes: ["filter.changed"], exports: ["csv"],
  },
  {
    type: "bar-chart", displayName: "Bar chart", icon: "▥", category: "Numbers and charts",
    description: "Records grouped by a category field. Click a bar to filter the map and every other widget on the same data.",
    configSchema: { type: "object", properties: {
      title: text("Title", 160, { default: "By category" }),
      category: field("Category field", ["category"]),
      aggregation: { type: "string", title: "Calculation", enum: AGGREGATIONS, default: "count" },
      field: field("Value field", ["measure"]),
      top: { type: "integer", title: "Show top", minimum: 3, maximum: 50, default: 12 },
    } },
    dataTypes: ["features", "table"], fieldRoles: ["category", "measure"], needsData: true,
    defaultSize: { w: 4, h: 5 }, minSize: { w: 3, h: 3 },
    emits: ["chart.category.selected"], subscribes: ["filter.changed"], exports: ["csv", "png"],
  },
  {
    type: "line-chart", displayName: "Line chart", icon: "📈", category: "Numbers and charts",
    description: "A value over an ordered field such as a year or date.",
    configSchema: { type: "object", properties: {
      title: text("Title", 160, { default: "Over time" }),
      category: field("Time or ordered field", ["timestamp", "category"]),
      aggregation: { type: "string", title: "Calculation", enum: AGGREGATIONS, default: "count" },
      field: field("Value field", ["measure"]),
    } },
    dataTypes: ["features", "table"], fieldRoles: ["timestamp", "measure"], needsData: true,
    defaultSize: { w: 6, h: 5 }, minSize: { w: 3, h: 3 },
    subscribes: ["filter.changed"], exports: ["csv", "png"],
  },
  {
    type: "table", displayName: "Attribute table", icon: "☰", category: "Map and data",
    description: "The records behind the dashboard. Only the visible rows are drawn, so large tables stay quick. Click a row to find it on the map.",
    configSchema: { type: "object", properties: {
      title: text("Title", 160, { default: "Records" }),
      fields: text("Columns (comma separated, blank for all)", 2000, { default: "" }),
    } },
    dataTypes: ["features", "table"], needsData: true,
    defaultSize: { w: 12, h: 6 }, minSize: { w: 3, h: 3 },
    emits: ["table.record.selected"], subscribes: ["filter.changed", "map.feature.selected"], exports: ["csv"],
  },
  {
    type: "text", displayName: "Text", icon: "¶", category: "Text and media",
    description: "A heading and Markdown text. Links open in a new tab; no HTML or scripts.",
    configSchema: { type: "object", properties: {
      title: text("Heading", 160, { default: "" }),
      markdown: text("Text (Markdown)", 20000, { default: "Describe what this dashboard shows." }),
    } },
    defaultSize: { w: 4, h: 3 }, minSize: { w: 2, h: 1 },
  },
  {
    type: "image", displayName: "Image", icon: "🖼", category: "Text and media",
    description: "A picture from an https:// address, with alternative text and an optional credit.",
    configSchema: { type: "object", properties: {
      url: text("Image address", 2000, { format: "uri", default: "" }),
      alt: text("Alternative text", 300, { default: "" }),
      credit: text("Credit", 200, { default: "" }),
    } },
    defaultSize: { w: 3, h: 4 }, minSize: { w: 1, h: 1 },
  },
  {
    type: "filter", displayName: "Category filter", icon: "⏷", category: "Map and data",
    description: "A list of a field's values. Choosing one filters every widget on the same data.",
    configSchema: { type: "object", properties: {
      title: text("Label", 160, { default: "Filter" }),
      field: field("Field", ["category", "status", "region"]),
    } },
    dataTypes: ["features", "table"], fieldRoles: ["category"], needsData: true,
    defaultSize: { w: 3, h: 2 }, minSize: { w: 2, h: 2 }, maxSize: { w: 12, h: 3 },
    emits: ["filter.changed"], subscribes: ["filter.changed"],
  },
  // Story widgets show the GISMap project's bookmarks, tour and briefing and
  // move the dashboard's map. `stops` is their own copy, kept current by
  // dashboard.syncStory while the project is open, so exports carry it.
  {
    type: "bookmarks", displayName: "Bookmarks", icon: "🔖", category: "Story",
    description: "The map's bookmarks as a list of places. Choosing one moves the map there; Save view adds a bookmark to the map.",
    configSchema: { type: "object", properties: {
      title: text("Title", 160, { default: "Bookmarks" }),
      allowSave: { type: "boolean", title: "Show the Save view button", default: true },
      follow: { type: "boolean", title: "Follow the map's bookmarks", default: true },
      stops: STOPS,
    } },
    defaultSize: { w: 3, h: 5 }, minSize: { w: 2, h: 2 },
    emits: ["story.stop.selected"], resources: { movesMap: true },
  },
  {
    type: "tour", displayName: "Tour", icon: "🧭", category: "Story",
    description: "The map's tour, chapter by chapter, with Play. Each chapter moves the map to its view, basemap and layers.",
    configSchema: { type: "object", properties: {
      title: text("Title", 160, { default: "Tour" }),
      showImages: { type: "boolean", title: "Show chapter pictures", default: true },
      follow: { type: "boolean", title: "Follow the map's tour", default: true },
      stops: STOPS,
    } },
    defaultSize: { w: 4, h: 6 }, minSize: { w: 3, h: 3 },
    emits: ["story.stop.selected"], resources: { movesMap: true },
  },
  {
    type: "briefing", displayName: "Briefing", icon: "📰", category: "Story",
    description: "The map's briefing, slide by slide: text, facts about the slide's feature, figures, lists and links. Each slide moves the map and selects its feature.",
    configSchema: { type: "object", properties: {
      title: text("Title", 160, { default: "Briefing" }),
      follow: { type: "boolean", title: "Follow the map's briefing", default: true },
      stops: STOPS,
    } },
    defaultSize: { w: 4, h: 8 }, minSize: { w: 3, h: 4 },
    emits: ["story.stop.selected", "map.feature.selected"], resources: { movesMap: true },
  },
]);

export function createWidgetRegistry() {
  const registry = new WidgetRegistry();
  BUILT_IN_WIDGETS.forEach((definition) => registry.register(definition));
  return registry;
}
