// Map-label languages for the MapLibre engine's OpenFreeMap basemaps.
//
// Place names are never machine-translated. A label shows in a language only
// when the vector tiles carry a name for it (OpenStreetMap name:xx tags, which
// OpenFreeMap's OpenMapTiles schema keeps for about 80 languages). Otherwise it
// falls back along a fixed chain that ends at the local name, which is always
// correct. Swahili has no name:sw field in OpenFreeMap, so Swahili labels
// always show the local name.
//
// The map language is separate from the interface language: French menus with
// Japanese labels is a valid choice.
//
// Not wired into the engine yet. "as-is" (the default) leaves the style's own
// labels alone, which for OpenFreeMap is Latin + non-Latin, else English.

export const LABEL_MODES = Object.freeze(["as-is", "local", "interface", "english", "bilingual"]);
export const DEFAULT_LABEL_MODE = "as-is";

// The vector source every OpenFreeMap style (Liberty, Bright, Positron, Dark,
// Fiord) reads its labels from.
export const OPENFREEMAP_SOURCES = Object.freeze(["openmaptiles"]);

export const SCHEMAS = Object.freeze({
  // OpenMapTiles: OpenFreeMap, MapTiler.
  openmaptiles: Object.freeze({ local: "name", field: (tag) => `name:${tag}`, latin: "name:latin" }),
  // Protomaps basemaps.
  protomaps: Object.freeze({ local: "name", field: (tag) => `name:${tag}`, latin: null }),
});

// GISMap Online locale → OSM language tags to try, most specific first.
// Script matters: a Traditional Chinese reader must not silently get
// Simplified names, so zh-Hant never falls back to plain name:zh.
const LOCALE_TAGS = Object.freeze({
  "zh-Hans": ["zh-Hans", "zh"],
  "zh-Hant": ["zh-Hant", "zh-TW", "zh-HK"],
  "pt-BR": ["pt-BR", "pt"],
  "pt-PT": ["pt-PT", "pt"],
  sr: ["sr", "sr-Latn"],
});

export function osmTagsFor(locale) {
  const value = String(locale || "en");
  if (LOCALE_TAGS[value]) return [...LOCALE_TAGS[value]];
  const base = value.split("-")[0];
  return base === value ? [value] : [value, base];
}

const get = (field) => ["get", field];
const coalesceFor = (tags, schema) => ["coalesce", ...tags.map((tag) => get(schema.field(tag)))];

/** The MapLibre text-field expression for a mode, or null for "as-is". */
export function labelExpression({ mode = DEFAULT_LABEL_MODE, mapLocale = "en", schema = SCHEMAS.openmaptiles } = {}) {
  const local = get(schema.local);
  switch (mode) {
    case "as-is":
      return null;
    case "local":
      return local;
    case "english":
      return ["coalesce", get(schema.field("en")), ...(schema.latin ? [get(schema.latin)] : []), local];
    case "interface":
      return [...coalesceFor(osmTagsFor(mapLocale), schema), local];
    case "bilingual": {
      // Local name on top; the map-language name underneath, smaller, only
      // when the data has one and it differs from the local name.
      const target = coalesceFor(osmTagsFor(mapLocale), schema);
      return ["case",
        ["all", ["!=", ["to-string", target], ""], ["!=", ["to-string", target], ["to-string", local]]],
        ["format", local, {}, "\n", {}, target, { "font-scale": 0.8 }],
        local];
    }
    default:
      throw new Error(`Unknown label mode: ${mode}`);
  }
}

// True when a text-field reads a place name, not a road number, house number
// or elevation.
export function isNameLabel(textField) {
  const text = JSON.stringify(textField ?? "");
  return /"name(?::[\w-]+|_[a-z]+)?"|\{name/.test(text);
}

const isBasemapLabel = (layer, sources, textField) =>
  layer.type === "symbol" && sources.has(layer.source) && isNameLabel(textField);

/**
 * Rewrite the basemap's name labels in a style object. Only layers whose
 * source is in `basemapSources` change, so the person's own layers keep their
 * labels and attribute values are never altered. "as-is" returns the style
 * unchanged.
 */
export function localizeStyle(style, { mode = DEFAULT_LABEL_MODE, mapLocale, basemapSources = OPENFREEMAP_SOURCES, schema } = {}) {
  const expression = labelExpression({ mode, mapLocale, schema });
  if (!expression) return style;
  const sources = new Set(basemapSources);
  return {
    ...style,
    layers: style.layers.map((layer) => {
      const textField = layer.layout?.["text-field"];
      if (!isBasemapLabel(layer, sources, textField)) return layer;
      return { ...layer, layout: { ...layer.layout, "text-field": expression } };
    }),
  };
}

/**
 * The same on a live map. Changing to "as-is" afterwards needs the style
 * reloaded, because the style's own expressions are not kept here.
 */
export function applyToMap(map, { mode = DEFAULT_LABEL_MODE, mapLocale, basemapSources = OPENFREEMAP_SOURCES, schema } = {}) {
  const expression = labelExpression({ mode, mapLocale, schema });
  if (!expression) return 0;
  const sources = new Set(basemapSources);
  let changed = 0;
  for (const layer of map.getStyle().layers) {
    if (!isBasemapLabel(layer, sources, map.getLayoutProperty(layer.id, "text-field"))) continue;
    map.setLayoutProperty(layer.id, "text-field", expression);
    changed += 1;
  }
  return changed;
}

/**
 * Share of visible basemap places with a real name in the map language, so
 * the interface can say "62% of places in view have Spanish names" instead of
 * quietly mixing languages. Null when nothing named is in view.
 */
export function labelCoverage(map, { mapLocale, basemapSources = OPENFREEMAP_SOURCES, schema = SCHEMAS.openmaptiles } = {}) {
  const fields = osmTagsFor(mapLocale).map(schema.field);
  const named = map.queryRenderedFeatures()
    .filter((feature) => basemapSources.includes(feature.source) && feature.properties?.[schema.local]);
  if (!named.length) return null;
  return named.filter((feature) => fields.some((field) => feature.properties[field])).length / named.length;
}

/**
 * Arabic, Persian and Urdu labels need MapLibre's right-to-left text plugin.
 * Lazy: the plugin downloads only when the first RTL label is drawn. Call once,
 * before the first map is created.
 */
export function enableRtlLabels(maplibregl, url = "https://unpkg.com/@mapbox/mapbox-gl-rtl-text@0.3.0/dist/mapbox-gl-rtl-text.js") {
  if (maplibregl.getRTLTextPluginStatus?.() === "unavailable") return maplibregl.setRTLTextPlugin(url, true);
  return Promise.resolve();
}
