import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { loadD3ForNode } from "../js/infographics/d3-loader.js";
import { countryPointLookup } from "../js/infographics/country-points.js";
import { demoTables } from "../js/infographics/flow-datasets.js";
import { beverageFixtureRecipe, beverageFixtureRows } from "../js/infographics/flow-fixtures.js";
import { VIEWS, buildFlowMapModel, normalizeFlowRecipe, resolveFlows, validateFlowRecipe } from "../js/infographics/flow-map.js";
import { renderFlowMapSvg } from "../js/infographics/flow-map-svg.js";
import { flowViewFootnote, hasCycle, pairTotals, placeTotals, sankeyArrangement } from "../js/infographics/flow-views.js";
import { flowReportSections } from "../js/infographics/flow-map-pdf.js";

const d3 = await loadD3ForNode();
const lookup = countryPointLookup();
const plainGeo = { credit: "Test boundaries", create: (box) => ({ project: ([lon, lat]) => [box.x + ((lon + 180) / 360) * box.width, box.y + ((90 - lat) / 180) * box.height] }) };
const beverage = (design = {}) => buildFlowMapModel(beverageFixtureRows(), { ...beverageFixtureRecipe(), design: { ...beverageFixtureRecipe().design, ...design } }, { lookup });
const energy = () => { const table = demoTables().find((item) => item.id === "demo:energy-flows"); return buildFlowMapModel(table.rows, table.recipe, { lookup }); };
const point = (id) => ({ id, name: id, lon: null, lat: null });
const flow = (from, to, weight = 1, category = "") => ({ key: `${from}>${to}${category ? `|${category}` : ""}`, origin: point(from), destination: point(to), weight, category });

test("the vendored D3 is 7.9.0 with d3-sankey, and both licences ship beside it", () => {
  assert.equal(d3.version, "7.9.0");
  for (const name of ["sankey", "sankeyLinkHorizontal", "chordDirected", "ribbonArrow", "geoEqualEarth", "interpolateYlOrBr", "timer"]) assert.equal(typeof d3[name], "function", name);
  assert.match(fs.readFileSync(new URL("../js/vendor/LICENSE-d3.txt", import.meta.url), "utf8"), /Mike Bostock/);
  assert.match(fs.readFileSync(new URL("../js/vendor/LICENSE-d3-sankey.txt", import.meta.url), "utf8"), /Redistribution and use/);
});

test("names mode needs only the two name fields, keeps every pair and has no map", () => {
  const recipe = normalizeFlowRecipe({ bindings: { mode: "names", origin: { idField: "from" }, destination: { idField: "to" }, weight: { field: "w", unit: "PJ" } } });
  assert.equal(validateFlowRecipe(recipe).valid, true);
  assert.equal(recipe.design.view, "sankey", "names data opens as a Sankey");
  const resolved = resolveFlows([{ from: "Coal", to: "Power", w: 5 }, { from: "Coal", to: "Power", w: 2 }, { from: "Power", to: "Power", w: 1 }, { from: "", to: "Homes", w: 3 }], recipe);
  assert.equal(resolved.flows.length, 1);
  assert.equal(resolved.flows[0].weight, 7);
  assert.equal(resolved.summary.byReason["same-location"], 1);
  assert.equal(resolved.summary.byReason["missing-origin"], 1);
  const model = energy();
  assert.equal(model.geographic, false);
  const { svg } = renderFlowMapSvg({ ...model, recipe: { ...model.recipe, design: { ...model.recipe.design, view: "map" } } }, { geo: plainGeo, d3 });
  assert.match(svg, /has no locations\. Choose the Sankey, chord or matrix view/);
  assert.ok(!/NaN/.test(svg));
});

test("Sankey arrangement: stages for acyclic chains, origins and destinations apart for trade with reciprocal pairs", () => {
  assert.equal(hasCycle([flow("A", "B"), flow("B", "C")]), false);
  assert.equal(hasCycle([flow("A", "B"), flow("B", "A")]), true);
  assert.equal(sankeyArrangement([flow("Coal", "Power"), flow("Power", "Homes")]).layout, "network");
  assert.equal(sankeyArrangement([flow("BRA", "USA"), flow("VNM", "DEU")]).layout, "bipartite", "no node is both a start and an end");
  assert.deepEqual(sankeyArrangement([flow("USA", "DEU"), flow("DEU", "USA")], "network"), { layout: "bipartite", cyclic: true, fellBack: true });
  assert.match(flowViewFootnote("sankey", energy()), /Shared nodes read as stages/);
  const trade = beverage({ view: "sankey", sankeyLayout: "network" });
  assert.match(flowViewFootnote("sankey", trade), /has a cycle/);
});

test("the Sankey draws one band per drawn flow, with category colours and labelled nodes", () => {
  const model = energy();
  const { svg } = renderFlowMapSvg(model, { d3, selectedKey: "Electricity>Conversion losses" });
  const bands = svg.match(/<g class="flow(?: is-selected)?" data-flow-key=/g) || [];
  assert.equal(bands.length, model.ranking.displayedCount);
  assert.match(svg, /<path d="M[\d.,-]+C/, "bands are d3-shape horizontal links");
  for (const name of ["Coal", "Electricity", "Transport", "Conversion losses"]) assert.ok(svg.includes(`>${name} <tspan`), name);
  assert.match(svg, /class="flow is-selected" data-flow-key="Electricity&gt;Conversion losses"/);
  assert.match(svg, /class="annotation"/, "the note anchors to its band");
  assert.ok(!svg.includes("WIDTH ·"), "no map width legend");
  assert.ok(!svg.includes("Connections are schematic"));
});

test("the chord diagram combines categories per directed pair and keeps both directions", () => {
  const model = beverage({ view: "chord" });
  const pairs = pairTotals(model.ranking.displayed);
  assert.equal(pairs.get("DEU>USA").weight, 40);
  assert.equal(pairs.get("USA>DEU").weight, 15);
  const { svg } = renderFlowMapSvg(model, { d3 });
  const ribbons = svg.match(/<g class="flow" data-flow-key=/g) || [];
  assert.equal(ribbons.length, pairs.size);
  assert.match(svg, /data-flow-key="DEU&gt;USA\|coffee"/);
  assert.match(svg, /data-flow-key="USA&gt;DEU\|coffee"/);
  assert.match(svg, /<title>Brazil: 1,330 kt out, 0 kt in<\/title>/);
  assert.match(svg, /arrow at the destination/);
  assert.ok(placeTotals(model.ranking.displayed).length <= 30);
});

test("the matrix colours each origin–destination cell from zero and adds a ramp legend", () => {
  const model = beverage({ view: "matrix" });
  const { svg } = renderFlowMapSvg(model, { d3 });
  assert.match(svg, /<linearGradient id="flow-matrix-ramp"/);
  assert.match(svg, /WEIGHT · KT/);
  assert.match(svg, /fill="url\(#flow-matrix-ramp\)"/);
  assert.match(svg, /<title>Côte d&#39;Ivoire → Netherlands: 560 kt<\/title>/);
  assert.match(svg, /blank cells have no flow/);
  const dark = renderFlowMapSvg(beverage({ view: "matrix", theme: "editorial-dark" }), { d3 }).svg;
  assert.notEqual(dark.match(/<stop offset="100%" stop-color="([^"]+)"/)[1], svg.match(/<stop offset="100%" stop-color="([^"]+)"/)[1], "dark theme uses its own ramp");
});

test("every demo renders in every view it supports, without NaN or raw markup", () => {
  for (const table of demoTables()) {
    const recipe = normalizeFlowRecipe(table.recipe);
    for (const view of VIEWS) {
      const model = buildFlowMapModel(table.rows, { ...recipe, design: { ...recipe.design, view } }, { lookup });
      if (view === "map" && !model.geographic) continue;
      const { svg } = renderFlowMapSvg(model, { geo: plainGeo, d3 });
      assert.ok(!/NaN|undefined/.test(svg), `${table.id} ${view}`);
      assert.ok(svg.includes(`Showing ${model.ranking.displayedCount} of`), `${table.id} ${view} discloses its count`);
    }
  }
  const ids = demoTables().map((table) => table.id);
  assert.deepEqual(ids, ["fixture:beverage-trade", "demo:migration", "demo:container-shipping", "demo:randstad-commutes", "demo:pacific-air", "demo:energy-flows"]);
  const shipping = demoTables().find((table) => table.id === "demo:container-shipping");
  assert.equal(normalizeFlowRecipe(shipping.recipe).design.particles, true);
});

test("the report names the view and the names-only endpoints", () => {
  const facts = Object.fromEntries(flowReportSections(energy()).facts);
  assert.equal(facts.View, "Sankey, drawn with D3");
  assert.equal(facts.Locations, "Names only; the table has no locations");
  assert.equal(facts.Endpoints, "Names: from from to to");
});
