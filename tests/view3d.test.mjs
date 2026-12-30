// 3D data views: settings, geometry, honest heights, and the legend.
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { buildView3d, normalizeView3d, poseView3d, view3dProblem } from "../js/view3d.js";
import { normalizePlay, playLabel, playLength, playPosition, playSequences } from "../js/view3d-play.js";
import { view3dMarkup } from "../js/view3d-ui.js";
import { packLayer } from "../js/map-share.js";
import { listEngines } from "../js/engines/engine-registry.js";

const fields = [{ name: "MAG", alias: "Magnitude", type: "double" }, { name: "NAME", type: "string" }, { name: "to_lon", type: "double" }, { name: "to_lat", type: "double" }];
const point = (lng, lat, MAG, more = {}) => ({ geometry: { type: "Point", coordinates: [lng, lat] }, properties: { MAG, ...more } });

test("settings keep only what applies, and nothing without a known type", () => {
  assert.equal(normalizeView3d({ type: "pie" }), null);
  assert.equal(normalizeView3d({ type: "constructor" }), null);
  assert.equal(normalizeView3d(null), null);
  assert.deepEqual(normalizeView3d({ type: "hexagons", statistic: "sum", color: "layer", height: 99, size: "2000" }), { type: "hexagons", statistic: "count", size: 2000, height: 5, color: "heat" });
  assert.deepEqual(normalizeView3d({ type: "columns", field: "MAG", statistic: "sum" }), { type: "columns", field: "MAG", height: 1, color: "layer" });
  assert.deepEqual(normalizeView3d({ type: "arcs", size: 5, to: { x: "to_lon", y: "to_lat" }, showFlat: true }), { type: "arcs", height: 1, color: "layer", to: { x: "to_lon", y: "to_lat" }, showFlat: true });
});

test("a unit is for reading: the size stays in metres", () => {
  assert.equal(normalizeView3d({ type: "grid", size: 5000, unit: "m" }).unit, undefined);
  assert.equal(normalizeView3d({ type: "grid", size: 5000, unit: "furlong" }).unit, undefined);
  assert.equal(normalizeView3d({ type: "arcs", unit: "mi" }).unit, undefined);
  const miles = normalizeView3d({ type: "hexagons", size: 8046.72, unit: "mi" });
  assert.deepEqual([miles.size, miles.unit], [8046.72, "mi"]);
  const features = [point(-122, 38, 2), point(-121, 38, 4)], note = (view) => buildView3d(view, features, { fields }).legend.at(-1).title;
  assert.match(note({ type: "hexagons", size: 8046.72 }), /about 8\.05 km across/);
  assert.match(note({ type: "hexagons", size: 8046.72, unit: "mi" }), /about 5 mi across/);
  assert.match(note({ type: "grid", size: 152.4, unit: "ft" }), /about 500 ft across/);
  assert.deepEqual(buildView3d(miles, features, { fields }).items, buildView3d({ ...miles, unit: undefined }, features, { fields }).items);
});

test("problems are named before anything is drawn", () => {
  assert.match(view3dProblem(normalizeView3d({ type: "columns", field: "NAME" }), { fields, geometryType: "point" }), /not a number field/);
  assert.match(view3dProblem(normalizeView3d({ type: "arcs" }), { fields, geometryType: "point" }), /two fields/);
  assert.equal(view3dProblem(normalizeView3d({ type: "arcs" }), { fields, geometryType: "polyline" }), null);
});

test("column heights are proportional to the value from zero", () => {
  const { items, legend } = buildView3d({ type: "columns", field: "MAG", color: "heat" }, [point(-122, 38, 2), point(-121, 38, 4), point(-120, 38, 8), point(-119, 38, null), point(-118, 38, -3)], { fields });
  const heights = items.map((item) => item.height);
  assert.ok(Math.abs(heights[1] / heights[0] - 2) < 1e-9 && Math.abs(heights[2] / heights[0] - 4) < 1e-9);
  assert.deepEqual(heights.slice(3), [0, 0]);
  assert.equal(legend[0].title, "Height: Magnitude");
  assert.deepEqual(legend[0].rows.map((row) => row.label), ["2", "4", "8"]);
  assert.deepEqual(legend[1].rows.at(-1).label, "No value");
  assert.match(legend[2].title, /Negative values/);
});

test("cells hold every feature once and carry the chosen statistic", () => {
  const features = Array.from({ length: 400 }, (_, i) => point(-122 + (i % 20) / 100, 38 + Math.floor(i / 20) / 100, i % 5));
  for (const type of ["hexagons", "grid"]) {
    const { items } = buildView3d({ type, size: 5000 }, features, { fields });
    assert.equal(items.reduce((sum, item) => sum + item.attributes.Features, 0), 400);
    assert.ok(items.length > 4 && items.length < 40);
    assert.equal(items[0].ring.length, type === "hexagons" ? 6 : 4);
    // Cell width in true metres.
    const xs = items[0].ring.map(([lng]) => lng);
    const width = (Math.max(...xs) - Math.min(...xs)) * 111320 * Math.cos(38.1 * Math.PI / 180) / 0.94;
    assert.ok(Math.abs(width - 5000) < 60, String(width));
  }
  const mean = buildView3d({ type: "hexagons", statistic: "mean", field: "MAG", size: 100000 }, [point(-122, 38, 2), point(-122.001, 38, 4), point(-122.002, 38, null)], { fields });
  assert.deepEqual(mean.items.map((item) => item.attributes), [{ Features: 3, "Average of Magnitude": 3 }]);
  assert.equal(mean.legend[0].title, "Height: Average of Magnitude");
});

test("each point falls in the hexagon that contains it", () => {
  for (let i = 0; i < 200; i += 1) {
    const at = [-122 + Math.sin(i * 7) * 0.5, 38 + Math.cos(i * 3) * 0.4];
    const { items: [cell] } = buildView3d({ type: "hexagons", size: 20000 }, [point(...at, 1)], { fields });
    const km = Math.hypot((cell.center[0] - at[0]) * 111.32 * Math.cos(at[1] * Math.PI / 180), (cell.center[1] - at[1]) * 111.32);
    assert.ok(km <= 20 / Math.sqrt(3) * 1.01, String(km));
  }
});

test("arcs follow lines end to end, or join points to their end fields", () => {
  const line = { geometry: { type: "MultiLineString", coordinates: [[[0, 0], [5, 9], [10, 0]], [[1, 1], [2, 2]]] }, properties: { MAG: 3 } };
  assert.deepEqual(buildView3d({ type: "arcs" }, [line], { fields }).items.map(({ from, to }) => [from, to]), [[[0, 0], [10, 0]], [[1, 1], [2, 2]]]);
  const trips = [point(0, 0, 10, { to_lon: 20, to_lat: 5 }), point(0, 0, 5, { to_lon: 30, to_lat: 5 }), point(0, 0, 5, { to_lon: null, to_lat: 5 }), point(0, 0, 5, { to_lon: 400, to_lat: 5 })];
  const arcs = buildView3d({ type: "arcs", field: "MAG", to: { x: "to_lon", y: "to_lat" } }, trips, { fields });
  assert.deepEqual(arcs.items.map((item) => item.to), [[20, 5], [30, 5]]);
  assert.ok(arcs.items[0].width > arcs.items[1].width);
  assert.equal(arcs.legend[0].title, "Arc width: Magnitude");
});

test("empty and broken geometry draws nothing instead of failing", () => {
  for (const type of ["columns", "hexagons", "grid", "arcs"]) assert.deepEqual(buildView3d({ type }, [{ geometry: null, properties: {} }, { geometry: { type: "Point", coordinates: [NaN, 3] }, properties: {} }, { geometry: { type: "Polygon", coordinates: [] }, properties: {} }], { fields }).items, []);
});

test("3D views travel in share links; the controls fit the layer", () => {
  const view3d = { type: "hexagons", statistic: "mean", field: "MAG", height: 2, color: "ice" };
  assert.deepEqual(packLayer({ url: "https://example.org/a.geojson", sourceType: "geojson", view3d }).k, view3d);
  assert.equal(packLayer({ url: "https://example.org/a.geojson", sourceType: "geojson" }).k, undefined);
  const markup = view3dMarkup(view3d, { fields, geometryType: "point" });
  assert.match(markup, /value="hexagons" selected/);
  assert.match(markup, /data-view3d-to-x[\s\S]*value="to_lon" selected/);
  assert.doesNotMatch(markup, /value="NAME"/);
  assert.doesNotMatch(view3dMarkup(null, { fields, geometryType: "polyline" }), /data-view3d-to-x/);
});

test("the controls list the layer's number fields beside the count, and show the size in its unit", () => {
  const select = (markup, key) => markup.match(new RegExp(`<select data-view3d-${key}[^>]*>.*?</select>`))[0];
  const fresh = view3dMarkup({ type: "hexagons" }, { fields, geometryType: "point" });
  assert.match(select(fresh, "field"), /<option value="" selected>Number of features<\/option><option value="MAG">Magnitude/);
  assert.doesNotMatch(select(fresh, "statistic"), /value="count"/);
  const saved = view3dMarkup({ type: "hexagons", field: "MAG", statistic: "mean", size: 8046.72, unit: "mi" }, { fields, geometryType: "point" });
  assert.match(select(saved, "field"), /value="MAG" selected/);
  assert.match(select(saved, "statistic"), /value="mean" selected/);
  assert.match(select(saved, "unit"), /value="mi" selected>Miles/);
  assert.match(saved, /value="5" data-meters="8046.72"/);
  assert.match(select(view3dMarkup({ type: "hexagons" }, { fields: [fields[1]], geometryType: "point" }), "field"), /^<select data-view3d-field disabled>/);
});

const levels = ["MLLW", "MLW", "MSL", "MHW", "MHHW"].map((name) => ({ name, type: "double" }));
const station = (lng, ...values) => ({ geometry: { type: "Point", coordinates: [lng, 38] }, properties: Object.fromEntries(levels.map(({ name }, i) => [name, values[i]])) });

test("movement needs two fields, and keeps the first for views that stand still", () => {
  assert.equal(normalizePlay({ fields: ["MLLW"] }), null);
  assert.equal(normalizePlay({ fields: ["MLLW", "MLLW"] }), null);
  assert.deepEqual(normalizePlay({ fields: ["MLLW", " MHW "], repeat: "constructor", seconds: 900 }), { fields: ["MLLW", "MHW"], repeat: "bounce", seconds: 30 });
  assert.deepEqual(normalizeView3d({ type: "hexagons", play: { fields: ["MLLW", "MHW"] } }), { type: "hexagons", statistic: "mean", field: "MLLW", play: { fields: ["MLLW", "MHW"], repeat: "bounce", seconds: 2 }, height: 1, color: "heat" });
  assert.equal(normalizeView3d({ type: "arcs", play: { fields: ["MLLW", "MHW"] } }).play, undefined);
  assert.match(view3dProblem(normalizeView3d({ type: "columns", play: { fields: ["MLLW", "NOPE"] } }), { fields: levels }), /"NOPE" is not a number field/);
});

test("movement rests on each step, turns back or starts again, and can jump for reduced motion", () => {
  const play = (repeat) => ({ fields: ["a", "b", "c"], repeat });
  assert.deepEqual(["bounce", "loop", "once"].map((repeat) => playLength(play(repeat))), [4, 3, 2]);
  for (const [time, at] of [[0, 0], [0.2, 0], [0.5, 0.5], [0.8, 1], [1.2, 1], [2, 2], [3, 1], [3.9, 0], [4, 0]]) assert.equal(playPosition(play("bounce"), time), at, String(time));
  assert.equal(playPosition(play("loop"), 2.7), 2);
  assert.deepEqual([0.4, 0.6].map((time) => playPosition(play("once"), time, { glide: false })), [0, 1]);
  assert.deepEqual([0, 0.5, 1, 2].map((at) => playLabel(["a", "b", "c"], at)), ["a", "a → b", "b", "c"]);
});

test("series are found by themselves: tide levels, and columns that differ in a number", () => {
  const found = playSequences([...levels.toReversed(), ...["SWEL_100", "SWEL_1", "SWEL_10", "POP1990", "ID"].map((name) => ({ name }))]);
  assert.deepEqual(found.map(({ label, fields: list, repeat }) => [label, list, repeat]), [["Tide: MLLW to MHHW", ["MLLW", "MLW", "MSL", "MHW", "MHHW"], "bounce"], ["SWEL 1 to 100", ["SWEL_1", "SWEL_10", "SWEL_100"], "loop"]]);
});

test("a moving view keeps one scale, glides between values and never estimates a missing one", () => {
  const play = { fields: ["MLLW", "MHW", "MHHW"] };
  const view = buildView3d({ type: "columns", color: "heat", play }, [station(-122, 1, 2, 3, 4, 8), station(-121, -9999, 2, 3, 6, 6)], { fields: levels });
  const [a, b] = view.items, top = a.heights[2], near = (left, right) => assert.ok(Math.abs(left - right) < 1e-9, `${left} ${right}`);
  assert.deepEqual(view.steps, ["MLLW", "MHW", "MHHW"]);
  near(a.height, top / 8); near(a.heights[1], top / 2); near(b.heights[1], top * 0.75);
  poseView3d(view, 0.5);
  near(a.height, (a.heights[0] + a.heights[1]) / 2);
  poseView3d(view, 0.25);
  assert.equal(b.height, 0, "no value until the first real one");
  poseView3d(view, 2);
  assert.deepEqual([a.height, a.color], [a.heights[2], a.colors[2]]);
  assert.equal(view.legend[0].title, "Height: MLLW to MHHW");
  assert.match(view.legend.at(-1).title, /-9999 means no value and is left out\. Moves through MLLW, MHW, MHHW\. Heights between two of these are estimates/);
});

test("codes for missing values are left out of totals, but real low values are not", () => {
  const sum = (values, noData) => buildView3d({ type: "hexagons", statistic: "sum", field: "MAG", size: 1e6 }, values.map((value) => point(-122, 38, value)), { fields, noData }).items[0].value;
  assert.equal(sum([5, 6, -9999]), 11);
  assert.equal(sum([-8000, -9999]), -17999, "a depth of 9,999 beside 8,000 is a value");
  assert.equal(sum([5, -1]), 4);
  assert.equal(sum([5, -1], { MAG: [-1] }), 5);
});

test("the controls offer the movement a layer has, and keep one chosen by hand", () => {
  const markup = (view) => view3dMarkup(view, { fields: levels, geometryType: "point" });
  assert.match(markup({ type: "columns", play: { fields: levels.map(({ name }) => name) } }), /<option value="0"[^>]* selected>Tide: MLLW to MHHW/);
  const custom = markup({ type: "columns", play: { fields: ["MHW", "MLW"], seconds: 4 } });
  assert.match(custom, /value="custom" selected/);
  assert.match(custom, /value="MHW" data-view3d-step checked data-order="0"/);
  assert.match(custom, /data-view3d-seconds value="4"/);
  assert.doesNotMatch(view3dMarkup(null, { fields: [fields[0]], geometryType: "point" }), /data-view3d-play/);
});

test("MapLibre is no longer labelled a preview, and the sidebar lists the drawing engine's basemaps", async () => {
  assert.equal(listEngines().find((engine) => engine.id === "maplibre").label, "MapLibre");
  const read = (path) => readFile(new URL(path, import.meta.url), "utf8");
  assert.doesNotMatch(await read("../js/ui.js"), /open 3D maps \(preview\)|"Preview: open 3D/);
  const workspace = await read("../js/fieldwork-workspace.js");
  assert.match(workspace, /engine !== basemapEngine[\s\S]{0,120}basemapSelect\.replaceChildren\(\.\.\.basemapsForEngine\(engine\)/);
});
