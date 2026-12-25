// Built-in marker pictures (Style panel → Marker symbol) in the style format,
// the MapLibre paint adapter and the legend.
import test from "node:test";
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { MARKER_GROUPS, MARKER_SYMBOLS, compileRenderer, markerSymbolName, validateRendererSpec } from "../js/renderer-spec.js";
import { rendererToPaint } from "../js/engines/maplibre/arcgis-renderer.js";
import { legendForLayer } from "../js/engines/maplibre/legend.js";

const fields = [{ name: "mag", type: "double" }];
const compile = (input, values = [1, 2, 3, 4, 5, 6]) => {
  const { valid, spec } = validateRendererSpec(input, { fields, geometryType: "point" });
  assert.equal(valid, true);
  return compileRenderer(spec, { geometryType: "point", values });
};

test("every marker has a picture with a fixed size, and its URL maps back to its name", async () => {
  const schema = JSON.parse(await readFile(new URL("../schemas/renderer-v1.schema.json", import.meta.url), "utf8"));
  assert.deepEqual(schema.$defs.marker.enum, Object.keys(MARKER_SYMBOLS));
  for (const [name, { url }] of Object.entries(MARKER_SYMBOLS)) {
    assert.match(await readFile(new URL(`..${url}`, import.meta.url), "utf8"), /<svg[^>]* width="64" height="64"/, "some browsers need a size to rasterise an SVG");
    assert.equal(markerSymbolName(`https://gismap.online${url}`), name);
  }
  assert.equal(markerSymbolName("https://example.com/icon.png"), null);
});

test("every picture file is registered once, in a listed group, with its own colour", async () => {
  const files = (await readdir(new URL("../assets/symbols/", import.meta.url))).filter((file) => file.endsWith(".svg"));
  const symbols = Object.values(MARKER_SYMBOLS);
  assert.deepEqual(files.map((file) => `/assets/symbols/${file}`).sort(), symbols.map(({ url }) => url).sort());
  assert.deepEqual([...new Set(symbols.map(({ group }) => group))], Object.keys(MARKER_GROUPS));
  assert.equal(new Set(symbols.map(({ color }) => color)).size, symbols.length, "print legends tell markers apart by colour alone");
  assert.equal(new Set(symbols.map(({ label }) => label)).size, symbols.length);
});

test("a marker is kept for points, dropped for other geometry and rejected when unknown", () => {
  assert.equal(validateRendererSpec({ type: "simple", marker: "fire" }, { geometryType: "point" }).spec.marker, "fire");
  const lines = validateRendererSpec({ type: "simple", marker: "fire" }, { geometryType: "polyline" });
  assert.equal(lines.valid, true);
  assert.equal(lines.spec.marker, undefined);
  assert.equal(validateRendererSpec({ type: "simple", marker: "constructor" }).valid, false);
});

test("a single marker replaces the circle", () => {
  const paint = rendererToPaint(compile({ type: "simple", size: 10, marker: "sensor" }));
  assert.equal(paint.marker.name, "sensor");
  assert.ok(Math.abs(paint.marker.diameter - 20 / 0.75) < 1e-9);
  assert.equal(rendererToPaint(compile({ type: "simple" })).marker, undefined);
});

test("size by value scales the picture, and features without a value stay circles", () => {
  const renderer = compile({ type: "graduated-symbols", field: "mag", classes: 3, marker: "quake" });
  const widths = renderer.classBreakInfos.map((info) => info.symbol.width);
  assert.ok(widths[0] < widths[1] && widths[1] < widths[2]);
  const { marker } = rendererToPaint(renderer);
  assert.equal(marker.name[0], "case");
  assert.equal(marker.name.at(-1), "", "the No data class has no picture");
  assert.equal(marker.diameter[0], "*");
  const legend = legendForLayer({ kind: "vector", geometryType: "point", renderer }, "#000");
  assert.deepEqual(legend.entries.map((entry) => entry.paint.marker), ["quake", "quake", "quake", undefined]);
});

test("categories take a picture each; the rest and Other stay circles", () => {
  const categories = [{ value: "Bird", count: 5 }, { value: "Trout", count: 4 }, { value: "constructor", count: 3 }, { value: 7, count: 2 }];
  const { valid, spec } = validateRendererSpec({ type: "categories", field: "kind", colors: { Bird: "#112233" }, markers: { Bird: "bird", Trout: "fish", 7: "leaf" } }, { geometryType: "point" });
  assert.equal(valid, true);
  assert.equal(spec.colors.Bird, "#112233", "the colour is kept for when the picture is removed");
  const renderer = compileRenderer(spec, { geometryType: "point", categories });
  assert.deepEqual(renderer.uniqueValueInfos.map(({ symbol }) => markerSymbolName(symbol.url)), ["bird", "fish", null, "leaf"]);
  assert.equal(renderer.uniqueValueInfos[0].symbol.width, 16);
  const { marker } = rendererToPaint(renderer);
  assert.deepEqual(marker.name, ["match", ["to-string", ["get", "kind"]], "Bird", "bird", "Trout", "fish", "constructor", "", "7", "leaf", ""]);
  const legend = legendForLayer({ kind: "vector", geometryType: "point", renderer }, "#000");
  assert.deepEqual(legend.entries.map((entry) => entry.paint.marker), ["bird", "fish", undefined, "leaf", undefined]);
  assert.equal(rendererToPaint(compileRenderer({ type: "categories", field: "kind" }, { geometryType: "point", categories })).marker, undefined);
});

test("category pictures are checked like a single marker", () => {
  const check = (markers, geometryType = "point") => validateRendererSpec({ type: "categories", field: "kind", markers }, { geometryType });
  for (const bad of ["fire", ["fire"], null, { Oak: "constructor" }, { Oak: "tree" }]) assert.equal(check(bad).valid, false, JSON.stringify(bad));
  assert.equal(check({}).spec.markers, undefined);
  const lines = check({ Oak: "conifer" }, "polyline");
  assert.equal(lines.valid, true);
  assert.equal(lines.spec.markers, undefined);
});

test("the Style panel offers one entry per layer: flat controls first, everything else under Advanced", async () => {
  const [ui, page] = await Promise.all(["../js/ui.js", "../index.html"].map((file) => readFile(new URL(file, import.meta.url), "utf8")));
  const template = ui.match(/pane\.innerHTML = `<div class="workspace-tool cartography-lab">.*/)[0];
  const [flat, advanced] = template.split('data-studio-pane="advanced"');
  for (const part of ["extrusionControls", "view3dControls", "effectControls", "belowControls", "data-style-extras"]) {
    assert.ok(!flat.includes(part) && advanced.includes(part), part);
  }
  assert.ok(flat.includes("rendererControls") && flat.includes("pointSymbolControls"));
  assert.doesNotMatch(ui, /data-layer-action="animate"/);
  assert.doesNotMatch(page, /utility-lab-content|tools-cartography-lab/);
});
