import test from "node:test";
import assert from "node:assert/strict";
import { countryPointLookup } from "../js/infographics/country-points.js";
import { demoTables } from "../js/infographics/flow-datasets.js";
import { beverageFixtureRecipe, beverageFixtureRows } from "../js/infographics/flow-fixtures.js";
import { buildFlowMapModel } from "../js/infographics/flow-map.js";
import { FLOW_OVERLAY_ID, flowArcsModel, toMercator, unwrapLongitudes, worldCopies } from "../js/infographics/flow-map-3d.js";
import { MAP_CONTROLLER_METHODS, METHOD_CAPABILITIES } from "../js/engines/engine-interface.js";

const close = (a, b, epsilon = 1e-9) => Math.abs(a - b) < epsilon;
const point = (lon, lat, id = `${lon},${lat}`) => ({ id, name: id, lon, lat });
const flow = (a, b, weight = 1, key = `${a.id}>${b.id}`) => ({ key, origin: a, destination: b, weight, category: "" });

test("Web Mercator matches MapLibre's 0–1 units", () => {
  assert.deepEqual(toMercator([0, 0]), [0.5, 0.5]);
  assert.ok(close(toMercator([-180, 0])[0], 0));
  assert.ok(close(toMercator([180, 0])[0], 1));
  assert.ok(toMercator([0, 60])[1] < 0.5, "north is up (smaller y)");
  assert.ok(Number.isFinite(toMercator([0, 90])[1]), "poles are clamped");
});

test("longitudes unwrap across the seam so a path never jumps", () => {
  assert.deepEqual(unwrapLongitudes([[170, 0], [179, 0], [-179, 0], [-170, 0]]), [[170, 0], [179, 0], [181, 0], [190, 0]]);
  assert.deepEqual(unwrapLongitudes([[-170, 0], [-179, 0], [179, 0]]), [[-170, 0], [-179, 0], [-181, 0]]);
});

test("a flow overlay has a copy either side of the dateline", () => {
  assert.deepEqual(worldCopies([0.85, 0.4]).map(([x, y]) => [Number(x.toFixed(6)), y]), [[-0.15, 0.4], [0.85, 0.4], [1.85, 0.4]]);
});

test("a trans-Pacific arc stays one continuous curve on the map", () => {
  const model = flowArcsModel([flow(point(-118.24, 34.05, "LA"), point(139.69, 35.69, "TYO"))]);
  const [arc] = model.arcs;
  for (let i = 1; i < arc.points.length; i += 1) {
    assert.ok(Math.abs(arc.points[i][0] - arc.points[i - 1][0]) < 0.05, "no step across the whole world");
  }
  assert.ok(model.bounds[0] < -180 || model.bounds[2] > 180, "bounds run past the seam, the short way");
  assert.ok(model.bounds[2] - model.bounds[0] < 120, "the Pacific route is narrow, not round the world");
});

test("arcs start and end on the ground, rise with distance, and keep their direction", () => {
  const near = flow(point(4.9, 52.37, "AMS"), point(5.12, 52.09, "UTR"));
  const far = flow(point(-46.6, -23.5, "SAO"), point(4.1, 51.9, "RTM"));
  const model = flowArcsModel([near, far]);
  for (const arc of model.arcs) {
    assert.equal(arc.points[0][2], 0);
    assert.ok(close(arc.points[arc.points.length - 1][2], 0, 1e-12));
    assert.ok(Math.max(...arc.points.map(([, , z]) => z)) > 0);
  }
  const peak = (arc) => Math.max(...arc.points.map(([, , z]) => z));
  assert.ok(peak(model.arcs[1]) > peak(model.arcs[0]) * 10, "an ocean crossing rises higher than a short hop");
  // Points are relative to the model origin; the first point is the origin city.
  const [ox, oy] = toMercator([-46.6, -23.5]);
  assert.ok(close(model.arcs[1].points[0][0] + model.origin[0], ox, 1e-12));
  assert.ok(close(-model.arcs[1].points[0][1] + model.origin[1], oy, 1e-12), "y is flipped to point north");
});

test("tube radius is zero-based in weight with a visible floor, and endpoints are shared", () => {
  const a = point(0, 0, "A"), b = point(10, 10, "B"), c = point(20, 0, "C");
  const model = flowArcsModel([flow(a, b, 100), flow(a, c, 50), flow(c, b, 1)]);
  const [big, half, tiny] = model.arcs;
  assert.ok(close(big.radius, model.rMax));
  assert.ok(close(half.radius, model.rMax / 2));
  assert.ok(close(tiny.radius, model.rMax * 0.12), "the thinnest flow keeps a floor");
  assert.equal(model.endpoints.length, 3);
  assert.equal(model.endpoints.find((end) => end.id === "B").destination, true);
  assert.equal(model.endpoints.find((end) => end.id === "A").destination, false);
});

test("real demos produce arcs for every drawn flow and colours carry through", () => {
  const lookup = countryPointLookup();
  const model = buildFlowMapModel(beverageFixtureRows(), beverageFixtureRecipe(), { lookup });
  const arcs = flowArcsModel(model.ranking.displayed, { colorOf: (item) => (item.category === "cocoa" ? "#d0702d" : "#123456") });
  assert.equal(arcs.arcs.length, model.ranking.displayedCount);
  assert.equal(arcs.arcs.find((arc) => arc.key === "CIV>NLD|cocoa").color, "#d0702d");
  const shipping = demoTables().find((table) => table.id === "demo:container-shipping");
  const lanes = flowArcsModel(buildFlowMapModel(shipping.rows, shipping.recipe, { lookup }).ranking.displayed);
  assert.ok(lanes.arcs.every((arc) => arc.points.every((p) => p.every(Number.isFinite))));
  assert.deepEqual(flowArcsModel([]).arcs, []);
});

test("the map controller exposes three.js overlays under the 3D capability", () => {
  assert.equal(FLOW_OVERLAY_ID, "infographic-flows");
  for (const name of ["setThreeOverlay", "clearThreeOverlay"]) {
    assert.ok(MAP_CONTROLLER_METHODS.includes(name), name);
    assert.equal(METHOD_CAPABILITIES[name], "three-3d");
  }
});

test("a world network is centred once, across its widest empty stretch", async () => {
  const { setCenterLongitude } = await import("../js/infographics/flow-map-3d.js");
  assert.ok(close(setCenterLongitude([-10, 0, 10]), 0));
  const pacific = setCenterLongitude([170, -175, 160]);
  assert.ok(pacific > 160 && pacific < 190, `Pacific set centres on the Pacific (${pacific})`);
  const lookup = countryPointLookup();
  const shipping = demoTables().find((table) => table.id === "demo:container-shipping");
  const model = flowArcsModel(buildFlowMapModel(shipping.rows, shipping.recipe, { lookup }).ranking.displayed);
  const width = model.bounds[2] - model.bounds[0];
  assert.ok(width <= 360, `the network spans at most one world (${width.toFixed(0)}°)`);
  const rotterdam = model.endpoints.find((end) => end.id === "Rotterdam");
  const shanghai = model.endpoints.find((end) => end.id === "Shanghai");
  assert.ok(rotterdam && shanghai, "both ports are drawn once");
});
