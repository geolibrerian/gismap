// Data-driven effects: colors, sizes and filters read from a layer's fields.
import test from "node:test";
import assert from "node:assert/strict";
import { CATEGORY_COLORS, EFFECT_RAMPS, NO_VALUE_COLOR, effectData, effectFilter, fieldKind, numericScale, rendererColors, sizeFactor } from "../js/cinematic/effect-data.js";
import { areaBuffers, areaSeeds, effectFrame, effectParts, effectSettings, normalizeLayerEffect, particleSeeds, quadBuffers, ribbonBuffers } from "../js/cinematic/cinematic-effects.js";
import { EFFECT_SWATCHES, effectPartsMarkup } from "../js/effect-colors.js";
import { packLayer } from "../js/map-share.js";
import { normalizeCinematicSpec } from "../js/cinematic/state.js";

const fields = [
  { name: "ACRES", alias: "Acres", type: "single" }, { name: "YEAR_", alias: "Year", type: "small-integer" }, { name: "ALARM", type: "date" }, { name: "OBJECTID", type: "oid" },
  { name: "CAUSE", alias: "Cause", type: "small-integer", domain: { type: "coded-value", codedValues: [{ code: 1, name: "Lightning" }, { code: 7, name: "Arson" }, { code: 14, name: "Unknown / Unidentified" }] } },
];
const fire = (ACRES, YEAR_, CAUSE, ALARM = null) => ({ properties: { ACRES, YEAR_, CAUSE, ALARM } });
const fires = [fire(1, 1960, 14), fire(10, 1962, 14), fire(100, 1964, 1), fire(100, 1965, 1), fire(1000, 1966, 7), fire(100000, 1969, 14), fire(null, 1961, null)];
const color = (rgb) => `#${rgb.map((value) => Math.round(value * 255).toString(16).padStart(2, "0")).join("")}`;

test("skewed fields are spread by orders of magnitude, even ones are not, and missing values have no place", () => {
  const acres = numericScale(fires.map((item) => item.properties.ACRES));
  assert.equal(acres.log, true);
  assert.ok(Math.abs(acres.at(1000) - 0.6) < 1e-9);
  assert.equal(acres.at(null), null);
  assert.ok(Math.abs(acres.value(0.6) - 1000) < 1e-6);
  const years = numericScale(fires.map((item) => item.properties.YEAR_));
  assert.equal(years.log, false);
  assert.equal(years.at(1960), 0);
  assert.equal(numericScale([0, 0, 1, 5000]).at(0), 0);
  assert.equal(numericScale([-5, 1, 5000]).log, false);
  assert.equal(numericScale([null, ""]), null);
  assert.equal(numericScale([7, 7]).at(7), 1);
});

test("coded values take their own colors and names; Unknown and missing stay neutral", () => {
  assert.deepEqual(fields.map(fieldKind), ["number", "number", "date", null, "category"]);
  const data = effectData({ colorBy: { field: "CAUSE" } }, fires, { fields });
  assert.equal(color(data.look(fires[2]).border), CATEGORY_COLORS[0]);
  assert.equal(color(data.look(fires[4]).border), CATEGORY_COLORS[1]);
  assert.equal(color(data.look(fires[0]).border), NO_VALUE_COLOR);
  assert.equal(color(data.look(fires[6]).border), NO_VALUE_COLOR);
  assert.deepEqual(data.legend[0].rows.map((row) => row.label), ["Lightning", "Arson", "Unknown / Unidentified", "No value"]);
  assert.equal(data.legend[0].title, "Color: Cause");
});

test("a ramp runs from its first color to its last, and the legend shows the same colors", () => {
  const data = effectData({ colorBy: { field: "ACRES", ramp: "ice" }, sizeBy: { field: "ACRES" } }, fires, { fields, sizeLabel: "Flame height" });
  assert.equal(color(data.look(fires[0]).border), EFFECT_RAMPS.ice.colors[0]);
  assert.equal(color(data.look(fires[5]).border), EFFECT_RAMPS.ice.colors.at(-1));
  assert.deepEqual([data.legend[0].rows[0], data.legend[0].rows.at(-2).color], [{ label: "1", color: EFFECT_RAMPS.ice.colors[0] }, EFFECT_RAMPS.ice.colors.at(-1)]);
  assert.deepEqual(data.legend[1], { kind: "size", title: "Flame height: Acres", rows: [{ label: "1", ratio: 0 }, { label: "316", ratio: 0.5 }, { label: "100,000", ratio: 1 }] });
  assert.equal(data.look(fires[6]).size, null);
  assert.ok(sizeFactor(1) > sizeFactor(0.5) && sizeFactor(0.5) > sizeFactor(0));
  assert.equal(sizeFactor(null), 1);
  // Years are not grouped as 1,960.
  assert.equal(effectData({ colorBy: { field: "YEAR_" } }, fires, { fields }).legend[0].rows[0].label, "1960");
});

test("an interior follows the border until it is set, then reads its own field", () => {
  const same = effectData(effectSettings({ colorBy: { field: "YEAR_" } }), fires, { fields, interiorShown: true });
  assert.deepEqual(same.look(fires[0]).inside, same.look(fires[0]).border);
  assert.equal(same.legend.length, 1);
  const two = effectData(effectSettings({ colorBy: { field: "CAUSE" }, interior: true, interiorColorBy: { field: "ACRES" } }), fires, { fields, interiorShown: true });
  assert.deepEqual(two.legend.map((group) => group.title), ["Border color: Cause", "Interior color: Acres"]);
  const plain = effectData(effectSettings({ colorBy: { field: "CAUSE" }, interior: true, interiorColor: "#2b7cff" }), fires, { fields, interiorShown: true });
  assert.deepEqual([plain.tinted, plain.insideTinted], [true, false]);
});

test("filters keep matching features only, set the scale, and never match a missing value", () => {
  const kept = (filter) => fires.filter(effectFilter(filter, fields)).map((item) => item.properties.ACRES);
  assert.deepEqual(kept({ field: "ACRES", op: "gte", value: 1000 }), [1000, 100000]);
  assert.deepEqual(kept({ field: "ACRES", op: "lte", value: 10 }), [1, 10]);
  assert.deepEqual(kept({ field: "CAUSE", op: "eq", value: "1" }), [100, 100]);
  assert.deepEqual(kept({ field: "CAUSE", op: "ne", value: 14 }), [100, 100, 1000]);
  const data = effectData({ filter: { field: "ACRES", op: "gte", value: 100 }, sizeBy: { field: "ACRES" } }, fires, { fields });
  assert.equal(data.count, 4);
  assert.equal(data.legend[0].rows[0].label, "100");
  assert.equal(data.legend[1].title, "Animated only where Acres is at least 100");
  assert.equal(effectData({ filter: { field: "CAUSE", op: "eq", value: "7" } }, fires, { fields }).legend[0].title, "Animated only where Cause is Arson");
  const day = effectFilter({ field: "ALARM", op: "eq", value: "1964-07-04" }, fields);
  assert.deepEqual([Date.UTC(1964, 6, 4, 23), Date.UTC(1964, 6, 5), null].map((time) => day(fire(1, 1964, 1, time))), [true, false, false]);
  // A field the layer no longer has changes nothing.
  assert.equal(effectData({ filter: { field: "GONE", op: "eq", value: 1 }, colorBy: { field: "GONE" } }, fires, { fields }), null);
});

test("the layer's own colors: classes, categories, and an outline where the fill is clear", () => {
  const fill = (rgb) => ({ color: [...rgb, 255] });
  assert.equal(rendererColors({ type: "simple", symbol: { color: [255, 235, 190, 0], outline: { color: [255, 0, 0, 255] } } })(fires[0]), "#ff0000");
  const classes = rendererColors({ field: "ACRES", classBreakInfos: [{ classMaxValue: 100, symbol: fill([1, 2, 3]) }, { maxValue: 1e6, symbol: fill([4, 5, 6]) }], defaultSymbol: fill([9, 9, 9]) });
  assert.deepEqual([fires[1], fires[4], fires[6]].map(classes), ["#010203", "#040506", "#090909"]);
  assert.equal(rendererColors({ field1: "CAUSE", uniqueValueInfos: [{ value: "7", symbol: { color: "rgba(16,32,48,0.5)" } }] })(fires[4]), "#102030");
});

test("looks reach every vertex of every kind of geometry", () => {
  const look = { border: [1, 0, 0], inside: [0, 1, 0], size: 0.25 };
  const square = [[-122, 38], [-121.9, 38], [-121.9, 38.1], [-122, 38.1], [-122, 38]];
  const parts = effectParts([{ feature: { geometry: { type: "Polygon", coordinates: [square] } }, fresh: true, look }, { feature: { geometry: { type: "Point", coordinates: [-122, 38] } }, fresh: true, look }]);
  const frame = effectFrame([-122, 38]);
  const area = areaBuffers(parts.polygons, frame, (outer) => outer.slice(2).map((_, i) => [0, i + 1, i + 2]));
  for (const [buffers, count] of [[ribbonBuffers(parts.paths, frame), 3], [area, 3], [quadBuffers(parts.points, frame), 3], [particleSeeds(parts.paths, frame, { count: 20 }), 3], [areaSeeds(area, { center: [4000, 5000], radius: 9000, spacing: 1000 }), 3]]) {
    assert.equal(buffers.look.length, buffers.position.length / count);
    assert.ok(buffers.look.every((item) => item === look));
  }
  assert.equal(quadBuffers(parts.points, frame).magnitude[0], 0.25);
});

test("data settings survive saving, sharing and Cinematic, and bad ones are dropped", () => {
  const effect = { type: "fire", colorBy: { field: "CAUSE", ramp: "nope" }, interior: true, interiorColorBy: { layer: true }, sizeBy: { field: "ACRES" }, filter: { field: "ACRES", op: "gte", value: 5000 } };
  const wanted = { interior: true, colorBy: { field: "CAUSE", ramp: "heat" }, interiorColorBy: { layer: true }, sizeBy: { field: "ACRES" }, filter: { field: "ACRES", op: "gte", value: 5000 } };
  const track = (value) => normalizeCinematicSpec({ layers: [{ layerRef: "a", temporal: { kind: "none" }, animation: { effect: value } }] }).cinematic.layers[0].animation.effect;
  for (const saved of [normalizeLayerEffect(effect), track(effect), packLayer({ url: "https://example.org/a.geojson", sourceType: "geojson", animatedEffect: effect }).e]) assert.deepEqual(effectSettings(saved), wanted);
  assert.deepEqual(effectSettings({ type: "fire", colorBy: { field: " " }, sizeBy: "ACRES", filter: { field: "ACRES", value: "" } }), {});
});

test("the controls offer fields only when there are some, and show what was saved", () => {
  assert.doesNotMatch(effectPartsMarkup("x", { type: "fire" }), /By field|Animate only/);
  const markup = effectPartsMarkup("x", { type: "fire", colorBy: { field: "CAUSE" }, sizeBy: { field: "ACRES" }, filter: { field: "CAUSE", op: "ne", value: "14" } }, { fields });
  assert.match(markup, /value="field"[^>]* checked/);
  assert.match(markup, /value="CAUSE" data-kind="category" selected/);
  assert.doesNotMatch(markup, /OBJECTID/);
  const size = markup.slice(markup.indexOf("data-effect-size-row"), markup.indexOf("data-effect-filter-row"));
  assert.match(size, /value="ACRES" data-kind="number" selected/);
  assert.doesNotMatch(size, /CAUSE/, "a code is not a size");
  assert.ok(EFFECT_SWATCHES.length > 0);
});
