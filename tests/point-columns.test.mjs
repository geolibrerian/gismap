// "Show as 3D columns" on ArcGIS point layers: which path draws it, colours kept, and the way back.
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { niceScale } from "../js/cartography-lab.js";
import { ArcGISEngine } from "../js/engines/arcgis/arcgis-engine.js";
import { MARKER_SYMBOLS } from "../js/renderer-spec.js";
import { extrusionRoute, fitPointColumns, readPointColumns } from "../js/point-columns.js";

const marker = (color) => ({ type: "simple-marker", color, size: 8, outline: { color: "#fffaf2", width: 1.5 } });
const columns = { preserveClasses: true, extrusionEnabled: true, extrusionSource: "field", extrusionField: "mag", extrusionMultiplier: "50000", extrusionWidth: "20000", color: "#1b7f6a" };
const flat = { flatten: true };

function pointMap(renderer, { geometryType = "point", config = {} } = {}) {
  const engine = new ArcGISEngine({ publish() {} });
  const layer = { uid: "quakes", title: "Quakes", geometryType, renderer, elevationInfo: null, fields: [{ name: "mag", type: "double" }, { name: "kind", type: "string" }], load: async () => {} };
  engine.map = { allLayers: [layer] };
  engine.layerConfigs.set("quakes", config);
  return { engine, layer, config: () => engine.layerConfigs.get("quakes") };
}
const columnColor = (symbol) => symbol.symbolLayers[0].material.color;

test("polygons are charts on both engines; points are columns on ArcGIS only", () => {
  for (const engineId of ["arcgis", "maplibre"]) assert.equal(extrusionRoute({ engineId, geometryType: "polygon" }), "chart");
  for (const geometryType of ["point", "multipoint"]) {
    assert.equal(extrusionRoute({ engineId: "arcgis", geometryType }), "columns");
    assert.equal(extrusionRoute({ engineId: "maplibre", geometryType }), null);
  }
  assert.equal(extrusionRoute({ engineId: "arcgis", geometryType: "polyline" }), null);
  assert.equal(extrusionRoute({ engineId: "arcgis", geometryType: null }), null);
});

test("the Style panel sends only the chart route to setSpatialChart", async () => {
  const ui = await readFile(new URL("../js/ui.js", import.meta.url), "utf8");
  const panel = ui.slice(ui.indexOf("#openSymbologyUtility(uid, {"), ui.indexOf("async #showStyleOptions("));
  assert.match(panel, /if \(extrudes === "columns"\) \{ await fitColumns\(\); await applyColumns\(true\);[^\n]*\n\s*else if \(option\.heightField[^\n]*setSpatialChart/, "suggestions");
  // Applying a style leaves by the columns path before it reaches the polygon charts.
  const apply = panel.slice(panel.indexOf("const drawStyle = async"), panel.indexOf("const applyStyle ="));
  const columnsPath = apply.search(/if \(extrudes === "columns"\) \{[\s\S]*?\n        return;\n      \}/);
  assert.ok(columnsPath > 0 && columnsPath < apply.indexOf('type: "spatial-3d-chart"'), "Apply");
  const markup = panel.slice(panel.indexOf('extrudes === "columns"\n'), panel.indexOf(": extrudes\n"));
  assert.match(markup, /Show as 3D columns/);
  assert.doesNotMatch(markup, /data-spatial-|temporal-strata/, "points are not offered the charts that need polygons");
});

test("columns take their height from the field, keep the layer's colour and width, and turn off again", async () => {
  const original = { type: "simple", symbol: marker("#b63c4a") };
  const spec = { type: "simple", color: "#b63c4a" };
  const { engine, layer, config } = pointMap(original, { config: { renderer: original, rendererSpec: spec } });
  await engine.setLayerSymbology("quakes", columns);
  const [column] = layer.renderer.symbol.symbolLayers;
  assert.deepEqual([layer.renderer.symbol.type, column.resource.primitive, column.anchor, column.width, column.material.color], ["point-3d", "cylinder", "bottom", 20000, "#b63c4a"]);
  assert.deepEqual(layer.renderer.visualVariables, [
    { type: "size", valueExpression: 'Max(0, DefaultValue($feature["mag"], 0)) * 50000', valueUnit: "meters", axis: "height" },
    { type: "size", axis: "width-and-depth", useSymbolValue: true },
  ]);
  assert.deepEqual(readPointColumns(layer.renderer), { source: "field", field: "mag", multiplier: 50000, value: null, width: 20000 });

  await engine.setLayerSymbology("quakes", { ...columns, extrusionMultiplier: 10 });
  assert.equal(columnColor(layer.renderer.symbol), "#b63c4a", "changing the height keeps the colour");
  await engine.setLayerSymbology("quakes", flat);
  assert.deepEqual(layer.renderer, original);
  assert.deepEqual(config().rendererSpec, spec, "projects and links record the earlier style again");
  assert.equal(config().renderer, original);
});

test("categories and classes keep their colours, and colour or opacity by value stays", async () => {
  const categories = { type: "unique-value", field: "kind", uniqueValueInfos: [{ value: "quake", label: "Quake", symbol: marker("#aa0000") }, { value: "blast", label: "Blast", symbol: marker("#0000aa") }], defaultSymbol: marker("#777777"), visualVariables: [{ type: "opacity", field: "mag" }, { type: "size", field: "mag" }] };
  const first = pointMap(categories);
  await first.engine.setLayerSymbology("quakes", columns);
  const raised = first.layer.renderer;
  assert.deepEqual(raised.uniqueValueInfos.map((info) => [info.value, info.label, columnColor(info.symbol)]), [["quake", "Quake", "#aa0000"], ["blast", "Blast", "#0000aa"]]);
  assert.equal(columnColor(raised.defaultSymbol), "#777777");
  assert.deepEqual(raised.visualVariables.map((variable) => variable.axis || variable.type), ["opacity", "height", "width-and-depth"]);
  await first.engine.setLayerSymbology("quakes", flat);
  assert.deepEqual(first.layer.renderer, categories);

  const classes = { type: "class-breaks", field: "mag", classBreakInfos: [{ minValue: 0, maxValue: 3, label: "Low", symbol: marker("#ffeeaa") }, { minValue: 3, maxValue: 9, label: "High", symbol: marker("#cc2200") }] };
  const second = pointMap(classes, { geometryType: "multipoint" });
  await second.engine.setLayerSymbology("quakes", columns);
  assert.deepEqual(second.layer.renderer.classBreakInfos.map((info) => [info.minValue, info.maxValue, columnColor(info.symbol)]), [[0, 3, "#ffeeaa"], [3, 9, "#cc2200"]]);
});

test("columns in a reopened map read back from the saved JSON and turn off to markers in the same colours", async () => {
  const saved = { type: "simple", symbol: { type: "PointSymbol3D", symbolLayers: [{ type: "Object", material: { color: [182, 60, 74] }, resource: { primitive: "cylinder" }, width: 20000, height: 1, depth: 20000, anchor: "bottom" }] }, visualVariables: [{ type: "sizeInfo", valueExpression: 'Max(0, DefaultValue($feature["mag"], 0)) * 0.5', axis: "height", valueUnit: "meter" }, { type: "sizeInfo", axis: "widthAndDepth", useSymbolValue: true }] };
  assert.deepEqual(readPointColumns(saved), { source: "field", field: "mag", multiplier: 0.5, value: null, width: 20000 });
  const { engine, layer } = pointMap(null);
  layer.renderer = { type: "simple", symbol: { type: "point-3d", symbolLayers: [{ type: "object", material: { color: [182, 60, 74] }, resource: { primitive: "cylinder" }, width: 20000, height: 300, anchor: "bottom" }] } };
  assert.deepEqual(readPointColumns(layer.renderer), { source: "fixed", field: null, multiplier: 1, value: 300, width: 20000 });
  await engine.setLayerSymbology("quakes", flat);
  assert.deepEqual([layer.renderer.symbol.type, layer.renderer.symbol.color], ["simple-marker", [182, 60, 74]]);
  // Wells below the ground hang from their top, and are not columns.
  const well = structuredClone(saved);
  well.symbol.symbolLayers[0].anchor = "top";
  assert.equal(readPointColumns(well), null);
  assert.equal(readPointColumns({ type: "simple", symbol: marker("#b63c4a") }), null);
});

test("column sizes start visible at the current zoom", () => {
  const world = fitPointColumns({ max: 8, zoom: 4, niceScale });
  const street = fitPointColumns({ max: 8, zoom: 14, niceScale });
  assert.ok(world.multiplier * 8 > 100_000 && world.width > 10_000);
  assert.ok(street.multiplier * 8 < 500 && street.width < 50);
  assert.equal(fitPointColumns({ max: 0, zoom: 4, niceScale }).multiplier, 1);
});

test("a marker picture with categories is still a new style, not a request to turn columns off", async () => {
  const { engine, layer } = pointMap({ type: "simple", symbol: marker("#b63c4a") });
  layer.queryFeatures = async () => ({ features: [{ attributes: { kind: "quake" } }, { attributes: { kind: "blast" } }] });
  await engine.setLayerSymbology("quakes", { mode: "categorized", field: "kind", preserveClasses: true, markerSymbol: "/assets/symbols/quake.svg", extrusionEnabled: false });
  assert.equal(layer.renderer.type, "unique-value");
  assert.deepEqual(layer.renderer.uniqueValueInfos.map((info) => [info.value, info.symbol.type]), [["quake", "picture-marker"], ["blast", "picture-marker"]]);
});

test("a style set some other way replaces what turning columns off returns to", async () => {
  const { engine, layer } = pointMap({ type: "simple", symbol: marker("#b63c4a") });
  await engine.setLayerSymbology("quakes", columns);
  const raised = structuredClone(layer.renderer);
  raised.symbol.symbolLayers[0].material.color = "#0000aa";
  engine.restoreRenderer("quakes", raised);
  await engine.setLayerSymbology("quakes", flat);
  assert.deepEqual([layer.renderer.symbol.type, layer.renderer.symbol.color], ["simple-marker", "#0000aa"]);
});

test("columns raised from a picture take the picture's color, and the picture comes back", async () => {
  const picture = { type: "simple", symbol: { type: "picture-marker", url: "/assets/symbols/firetruck.svg", width: 18, height: 18 } };
  const { engine, layer } = pointMap(picture);
  await engine.setLayerSymbology("quakes", columns);
  assert.equal(columnColor(layer.renderer.symbol), MARKER_SYMBOLS.firetruck.color);
  await engine.setLayerSymbology("quakes", flat);
  assert.deepEqual(layer.renderer, picture);
});
