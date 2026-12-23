// 3D data views: settings, geometry, honest heights, and the legend.
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { buildView3d, normalizeView3d, view3dProblem } from "../js/view3d.js";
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

test("MapLibre is no longer labelled a preview, and the sidebar lists the drawing engine's basemaps", async () => {
  assert.equal(listEngines().find((engine) => engine.id === "maplibre").label, "MapLibre");
  const read = (path) => readFile(new URL(path, import.meta.url), "utf8");
  assert.doesNotMatch(await read("../js/ui.js"), /open 3D maps \(preview\)|"Preview: open 3D/);
  const workspace = await read("../js/fieldwork-workspace.js");
  assert.match(workspace, /engine !== basemapEngine[\s\S]{0,120}basemapSelect\.replaceChildren\(\.\.\.basemapsForEngine\(engine\)/);
});
