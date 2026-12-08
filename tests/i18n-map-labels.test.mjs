// Map labels: place names come only from the tiles, fall back to the local
// name, and only the basemap's name labels are rewritten.
import assert from "node:assert/strict";
import test from "node:test";
import { applyToMap, DEFAULT_LABEL_MODE, isNameLabel, labelCoverage, labelExpression, LABEL_MODES, localizeStyle, osmTagsFor, SCHEMAS } from "../js/engines/maplibre/map-labels.js";

// OpenFreeMap's own label expression (Liberty, Bright, Positron, Dark, Fiord).
const OPENFREEMAP_LABEL = ["case", ["has", "name:nonlatin"], ["concat", ["get", "name:latin"], "\n", ["get", "name:nonlatin"]], ["coalesce", ["get", "name_en"], ["get", "name"]]];
const style = {
  version: 8,
  layers: [
    { id: "place_city", type: "symbol", source: "openmaptiles", layout: { "text-field": OPENFREEMAP_LABEL } },
    { id: "highway-shield", type: "symbol", source: "openmaptiles", layout: { "text-field": ["to-string", ["get", "ref"]] } },
    { id: "user-points", type: "symbol", source: "user-layer", layout: { "text-field": ["get", "name"] } },
    { id: "water", type: "fill", source: "openmaptiles" },
  ],
};

test("the default leaves the basemap's labels as they are", () => {
  assert.equal(DEFAULT_LABEL_MODE, "as-is");
  assert.equal(LABEL_MODES[0], "as-is");
  assert.equal(labelExpression(), null);
  assert.equal(localizeStyle(style), style);
  assert.equal(applyToMap({ getStyle: () => { throw new Error("should not read the style"); } }), 0);
});

test("each mode falls back to the local name, never to a generated one", () => {
  assert.deepEqual(labelExpression({ mode: "local" }), ["get", "name"]);
  assert.deepEqual(labelExpression({ mode: "english" }), ["coalesce", ["get", "name:en"], ["get", "name:latin"], ["get", "name"]]);
  assert.deepEqual(labelExpression({ mode: "english", schema: SCHEMAS.protomaps }), ["coalesce", ["get", "name:en"], ["get", "name"]]);
  assert.deepEqual(labelExpression({ mode: "interface", mapLocale: "es" }), ["coalesce", ["get", "name:es"], ["get", "name"]]);
  const bilingual = labelExpression({ mode: "bilingual", mapLocale: "es" });
  assert.equal(bilingual[0], "case");
  assert.deepEqual(bilingual.at(-1), ["get", "name"]);
  assert.throws(() => labelExpression({ mode: "translated" }), /Unknown label mode/);
});

test("script and regional variants fall back without crossing scripts", () => {
  assert.deepEqual(osmTagsFor("zh-Hant"), ["zh-Hant", "zh-TW", "zh-HK"]);
  assert.ok(!osmTagsFor("zh-Hant").includes("zh"));
  assert.deepEqual(osmTagsFor("zh-Hans"), ["zh-Hans", "zh"]);
  assert.deepEqual(osmTagsFor("pt-BR"), ["pt-BR", "pt"]);
  assert.deepEqual(osmTagsFor("es-MX"), ["es-MX", "es"]);
  assert.deepEqual(osmTagsFor("ja"), ["ja"]);
});

test("only the basemap's place-name labels are rewritten", () => {
  const localized = localizeStyle(style, { mode: "interface", mapLocale: "fr" });
  const byId = Object.fromEntries(localized.layers.map((layer) => [layer.id, layer]));
  assert.deepEqual(byId.place_city.layout["text-field"], ["coalesce", ["get", "name:fr"], ["get", "name"]]);
  assert.equal(byId["highway-shield"], style.layers[1]);
  assert.equal(byId["user-points"], style.layers[2]);
  assert.equal(byId.water, style.layers[3]);
  assert.deepEqual(style.layers[0].layout["text-field"], OPENFREEMAP_LABEL, "the original style is not changed");
});

test("name detection covers OpenMapTiles fields and leaves refs alone", () => {
  assert.ok(isNameLabel(OPENFREEMAP_LABEL));
  assert.ok(isNameLabel("{name:latin}"));
  assert.ok(!isNameLabel(["to-string", ["get", "ref"]]));
  assert.ok(!isNameLabel(["get", "housenumber"]));
});

test("a live map is relabelled layer by layer, and coverage counts real names", () => {
  const set = [];
  const map = {
    getStyle: () => style,
    getLayoutProperty: (id) => style.layers.find((layer) => layer.id === id).layout?.["text-field"],
    setLayoutProperty: (...args) => set.push(args),
    queryRenderedFeatures: () => [
      { source: "openmaptiles", properties: { name: "東京都", "name:es": "Tokio" } },
      { source: "openmaptiles", properties: { name: "Village" } },
      { source: "user-layer", properties: { name: "Mine" } },
    ],
  };
  assert.equal(applyToMap(map, { mode: "local" }), 1);
  assert.deepEqual(set, [["place_city", "text-field", ["get", "name"]]]);
  assert.equal(labelCoverage(map, { mapLocale: "es" }), 0.5);
  assert.equal(labelCoverage({ queryRenderedFeatures: () => [] }, { mapLocale: "es" }), null);
});
