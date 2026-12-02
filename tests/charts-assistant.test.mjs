import assert from "node:assert/strict";
import test from "node:test";
import { CHART_ASSISTANT_TOOLS, CHARTS_ASSISTANT_PROFILE, buildChartsInstructions, chartAggregation, chartInput, chartNumbers, chartType, createChartsTools } from "../js/charts-assistant.js";
import { aggregateChart, createChartSpec } from "../js/charting-tools.js";

const FIELDS = [
  { name: "OBJECTID", type: "esriFieldTypeOID" },
  { name: "STATE", type: "esriFieldTypeString" },
  { name: "SALES", type: "esriFieldTypeDouble", alias: "Corn sales ($)" },
  { name: "YEAR", type: "esriFieldTypeInteger" },
];
const RECORDS = [
  { attributes: { OBJECTID: 1, STATE: "IA", SALES: 30, YEAR: 2020 } },
  { attributes: { OBJECTID: 2, STATE: "IA", SALES: 10, YEAR: 2021 } },
  { attributes: { OBJECTID: 3, STATE: "NE", SALES: 25, YEAR: 2020 } },
  { attributes: { OBJECTID: 4, STATE: "IL", SALES: 5, YEAR: 2021 } },
];
const api = { describe: () => ({ state: { layers: [{ id: "corn", title: "Corn sales" }] } }), layers: { metadata: () => ({ fields: FIELDS }) } };

function fakeCharts() {
  const open = [];
  return {
    open,
    layer: (uid) => (uid === "corn" ? { uid, title: "Corn sales", fields: FIELDS, queryable: true } : null),
    compute: async (input) => aggregateChart(RECORDS, createChartSpec(input)),
    add: async (input) => { const chart = createChartSpec(input); open.push({ instanceId: `charts-${open.length + 1}`, chart }); return chart; },
    list: () => open,
    update: async (instanceId, input) => { const item = open.find((entry) => entry.instanceId === instanceId); item.chart = createChartSpec({ ...input, id: item.chart.id }); return item.chart; },
    remove: async (instanceId) => { open.splice(open.findIndex((entry) => entry.instanceId === instanceId), 1); },
  };
}

test("every Charts tool is a valid function definition with a handler", () => {
  const handlers = createChartsTools({ api, charts: fakeCharts() });
  for (const tool of CHART_ASSISTANT_TOOLS) {
    assert.match(tool.name, /^[a-z_]+$/);
    assert.equal(tool.parameters.type, "object");
    assert.ok(tool.description.length > 20, tool.name);
    assert.equal(typeof handlers[tool.name], "function", tool.name);
  }
  assert.equal(Object.keys(handlers).length, CHART_ASSISTANT_TOOLS.length);
});

test("the instructions teach chart choice and checking numbers, and carry the map and its charts", () => {
  const text = buildChartsInstructions({ state: { layers: [{ id: "corn" }] }, charts: [{ id: "c1", title: "Sales" }] });
  assert.match(text, /change over time → line or area/);
  assert.match(text, /must not be summed/);
  assert.match(text, /real numbers/);
  assert.match(text, /"title":"Sales"/);
  assert.match(text, /"id":"corn"/);
  const profile = CHARTS_ASSISTANT_PROFILE.instructions({ state: { map: { layers: [] }, charts: [] }, textTools: true });
  for (const tool of CHART_ASSISTANT_TOOLS) assert.match(profile, new RegExp(`- ${tool.name}:`));
});

test("chart words map to the app's types and aggregations, and unknown ones fail with the choices", () => {
  assert.equal(chartType("pie"), "donut");
  assert.equal(chartType("Bar"), "bar");
  assert.equal(chartAggregation("mean"), "avg");
  assert.throws(() => chartType("radar"), (error) => /bar, column/.test(error.hint));
  assert.throws(() => chartAggregation("median"), (error) => /count, sum/.test(error.hint));
});

test("a chart request is checked against the layer's fields", () => {
  const input = chartInput({ type: "pie", dimension: "state", measure: "sales" }, { layerId: "corn", fields: FIELDS });
  assert.equal(input.type, "donut");
  assert.equal(input.dimension, "STATE", "field names are matched as the layer spells them");
  assert.deepEqual(input.measure, { field: "SALES", aggregation: "sum" });
  assert.equal(input.presentation.placement, "bottom");
  assert.equal(chartInput({ type: "line", dimension: "YEAR", measure: "SALES" }, { layerId: "corn", fields: FIELDS }).preset, "trend-line");
  assert.throws(() => chartInput({ type: "bar", dimension: "COUNTY" }, { layerId: "corn", fields: FIELDS }), (error) => /no field "COUNTY"/.test(error.message) && /STATE/.test(error.hint));
  assert.throws(() => chartInput({ type: "bar" }, { layerId: "corn", fields: FIELDS }), /needs a dimension/);
  assert.throws(() => chartInput({ type: "bar", dimension: "STATE", measure: "STATE", aggregation: "sum" }, { layerId: "corn", fields: FIELDS }), /not a numeric field/);
  assert.throws(() => chartInput({ type: "histogram" }, { layerId: "corn", fields: FIELDS }), /numeric measure/);
  assert.equal(chartInput({ type: "bar", dimension: "STATE" }, { layerId: "corn", fields: FIELDS }).measure.aggregation, "count");
});

test("create_chart returns the chart's real numbers; preview adds nothing", async () => {
  const charts = fakeCharts();
  const tools = createChartsTools({ api, charts });
  const preview = await tools.create_chart({ layer: "Corn sales", type: "bar", dimension: "STATE", measure: "SALES", aggregation: "sum", preview: true });
  assert.equal(preview.preview, true);
  assert.equal(charts.open.length, 0);
  const made = await tools.create_chart({ layer: "corn", type: "bar", dimension: "STATE", measure: "SALES", aggregation: "sum", title: "Sales by state" });
  assert.equal(charts.open.length, 1);
  assert.equal(made.chart.title, "Sales by state");
  assert.equal(made.records, 4);
  assert.equal(made.total, 70);
  assert.deepEqual(made.top, { label: "IA", value: 40, share: 0.571 });
  assert.deepEqual(made.rows.map((row) => row.label), ["IA", "NE", "IL"]);
});

test("charts are listed, changed and removed by title", async () => {
  const charts = fakeCharts();
  const tools = createChartsTools({ api, charts });
  await tools.create_chart({ layer: "corn", type: "bar", dimension: "STATE", title: "Fields by state" });
  assert.deepEqual(tools.list_charts().map((chart) => chart.title), ["Fields by state"]);
  const updated = await tools.update_chart({ chart: "fields by", type: "column", measure: "SALES", aggregation: "max" });
  assert.equal(updated.chart.type, "column");
  assert.equal(updated.chart.dimension, "STATE", "unchanged settings are kept");
  assert.equal(updated.chart.aggregation, "max");
  assert.deepEqual(updated.rows.find((row) => row.label === "IA"), { label: "IA", value: 30 });
  await assert.rejects(() => tools.update_chart({ chart: "nope" }), (error) => /Fields by state/.test(error.hint));
  assert.deepEqual(await tools.remove_chart({ chart: "Fields by state" }), { removed: "Fields by state" });
  assert.equal(charts.open.length, 0);
});

test("chart_fields sorts a layer's fields for charting and suggests charts", () => {
  const result = createChartsTools({ api, charts: fakeCharts() }).chart_fields({ layer: "corn" });
  assert.deepEqual(result.numeric, ["SALES (Corn sales ($))"]);
  assert.ok(result.categorical.includes("STATE"));
  assert.ok(!JSON.stringify(result).includes("OBJECTID"), "object IDs are not chart fields");
  assert.ok(result.suggestions.some((suggestion) => suggestion.type === "bar"));
});

test("chart numbers are capped for the model", () => {
  const records = Array.from({ length: 30 }, (_, index) => ({ attributes: { STATE: `S${index}`, SALES: index } }));
  const numbers = chartNumbers(aggregateChart(records, createChartSpec({ type: "bar", dimension: "STATE", measure: { field: "SALES", aggregation: "sum" }, style: { topN: 0 } })));
  assert.equal(numbers.rows.length, 15);
  assert.equal(numbers.rowsShown, 15);
  assert.equal(numbers.groups, 30);
});
