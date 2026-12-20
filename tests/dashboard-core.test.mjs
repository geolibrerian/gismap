import test from "node:test";
import assert from "node:assert/strict";
import { createWidgetRegistry } from "../js/dashboard/widgets.js";
import { createDashboard, parseDashboard, serializeDashboard, validateDashboard } from "../js/dashboard/schema.js";
import { DashboardSession, DASHBOARD_COMMANDS, widgetNeedsSetup } from "../js/dashboard/commands.js";
import { compact, findFreeCell, mobileLayout, resolveCollisions } from "../js/dashboard/layout.js";
import { normalizeFilter, whereFor } from "../js/dashboard/filters.js";
import { suggestFields } from "../js/dashboard/templates.js";

const registry = createWidgetRegistry();
const fires = {
  uid: "layer-1", title: "Fire perimeters", url: "https://example.com/arcgis/rest/services/Fires/FeatureServer/0", queryable: true,
  fields: [
    { name: "OBJECTID", type: "oid" },
    { name: "FIRE_NAME", alias: "Fire name", type: "string" },
    { name: "CAUSE", type: "string" },
    { name: "YEAR_", alias: "Fire year", type: "integer" },
    { name: "GIS_ACRES", alias: "Acres", type: "double" },
  ],
};
const session = (options = {}) => new DashboardSession({ registry, layers: () => [fires], mapState: () => ({ view: { zoom: 5, center: [-120, 37] }, basemap: "streets", projectName: "California fires" }), ...options });

test("a new dashboard needs no account, title or data, and is valid", () => {
  const result = validateDashboard(createDashboard(), { registry });
  assert.equal(result.ok, true);
  assert.equal(result.dashboard.widgets.length, 0);
});

test("from current map makes linked map, metrics, charts and table for the first queryable layer", () => {
  const s = session();
  const created = s.dispatch("dashboard.create", { fromMap: true });
  assert.equal(created.ok, true, created.error);
  const doc = s.dashboard;
  assert.equal(doc.title, "California fires dashboard");
  assert.deepEqual(doc.map.view, { zoom: 5, center: [-120, 37] });
  assert.equal(doc.dataSources.length, 1);
  const types = doc.widgets.map((widget) => widget.type);
  for (const type of ["map", "metric", "bar-chart", "line-chart", "table", "filter"]) assert.ok(types.includes(type), type);
  const bars = doc.widgets.find((widget) => widget.type === "bar-chart");
  assert.equal(bars.config.category, "CAUSE", "a category role prefers a descriptive text field");
  assert.equal(doc.widgets.find((widget) => widget.type === "line-chart").config.category, "YEAR_");
  assert.equal(doc.widgets.filter((widget) => widget.dataSourceId).every((widget) => widget.dataSourceId === doc.dataSources[0].id), true);
  assert.equal(s.canUndo, false, "a new dashboard starts with empty history");
});

test("widgets are added, moved, resized and removed through commands, with undo and redo", () => {
  const s = session();
  s.dispatch("dashboard.create", {});
  const added = s.dispatch("dashboard.addWidget", { type: "metric", layer: "Fire perimeters" });
  assert.equal(added.ok, true, added.error);
  const id = added.result.widgetId;
  assert.deepEqual(s.dashboard.pages[0].layouts.desktop[id], { x: 0, y: 0, w: 3, h: 2 });
  assert.equal(s.dispatch("dashboard.setLayout", { widgetId: id, cell: { x: 6, y: 1, w: 4, h: 3 } }).ok, true);
  assert.deepEqual(s.dashboard.pages[0].layouts.desktop[id], { x: 6, y: 1, w: 4, h: 3 });
  s.undo();
  assert.deepEqual(s.dashboard.pages[0].layouts.desktop[id], { x: 0, y: 0, w: 3, h: 2 });
  s.redo();
  assert.equal(s.dashboard.pages[0].layouts.desktop[id].x, 6);
  assert.equal(s.dispatch("dashboard.removeWidget", { widgetId: id }).ok, true);
  assert.equal(s.dashboard.widgets.length, 0);
  assert.equal(s.dashboard.pages[0].layouts.desktop[id], undefined);
  s.undo();
  assert.equal(s.dashboard.widgets.length, 1);
});

test("invalid commands change nothing and say how to fix them", () => {
  const s = session();
  s.dispatch("dashboard.create", {});
  const before = JSON.stringify(s.dashboard);
  const cases = [
    ["dashboard.addWidget", { type: "sparkle" }, /no “sparkle” widget/, /Widget types: map/],
    ["dashboard.addWidget", { type: "metric", colour: "red" }, /doesn't take: colour/, /It takes:/],
    ["dashboard.updateWidget", { widgetId: "nope", config: {} }, /no widget “nope”.*dashboard\.describe/],
    ["dashboard.addWidget", { type: "metric", layer: "Roads" }, /No map layer “Roads”.*Fire perimeters/],
    ["dashboard.frobnicate", {}, /Unknown command/, /dashboard\.create/],
    ["dashboard.setLayout", {}, /needs: widgetId/],
  ];
  for (const [name, args, error, hint] of cases) {
    const result = s.dispatch(name, args);
    assert.equal(result.ok, false, name);
    assert.match(result.error, error);
    if (hint) assert.match(result.hint, hint);
  }
  const added = s.dispatch("dashboard.addWidget", { type: "image" });
  assert.equal(s.dispatch("dashboard.updateWidget", { widgetId: added.result.widgetId, config: { url: "javascript:alert(1)" } }).ok, false, "image addresses must be http(s)");
  const metric = s.dispatch("dashboard.addWidget", { type: "metric", layer: "layer-1" }).result.widgetId;
  const bad = s.dispatch("dashboard.updateWidget", { widgetId: metric, config: { field: "MISSING" } });
  assert.match(bad.error, /no field “MISSING”/);
  assert.match(bad.hint, /GIS_ACRES/);
  assert.notEqual(before, JSON.stringify(s.dashboard));
  assert.equal(s.dashboard.widgets.length, 2, "only the valid adds took effect");
});

test("one map widget per dashboard in this version", () => {
  const s = session();
  s.dispatch("dashboard.create", {});
  assert.equal(s.dispatch("dashboard.addWidget", { type: "map" }).ok, true);
  assert.match(s.dispatch("dashboard.addWidget", { type: "map" }).error, /one Map widget/);
});

test("widgets that lack data or fields say so instead of showing a number", () => {
  assert.match(widgetNeedsSetup({ type: "metric", config: { aggregation: "count" } }, registry), /Choose the data/);
  assert.match(widgetNeedsSetup({ type: "metric", dataSourceId: "s", config: { aggregation: "sum" } }, registry), /field to calculate/);
  assert.equal(widgetNeedsSetup({ type: "metric", dataSourceId: "s", config: { aggregation: "count" } }, registry), null);
  const s = session({ layers: () => [{ ...fires, fields: [{ name: "OBJECTID", type: "oid" }, { name: "FIRE_NAME", type: "string" }] }] });
  const created = s.dispatch("dashboard.create", { templateId: "spatial-analytics", layer: "Fire perimeters" });
  assert.ok(created.result.unresolved.some((item) => item.role === "measure"), "no numeric field is reported, not invented");
  const total = s.dashboard.widgets.find((widget) => widget.config.title === "Total");
  assert.equal(total.config.field, undefined);
  assert.match(widgetNeedsSetup(total, registry), /field to calculate/);
});

test("filters are structured, compile to safe SQL, and skip the widget that set them", () => {
  const { filter } = normalizeFilter({ sourceId: "s1", field: "CAUSE", op: "in", values: ["Lightning", "O'Brien"], owner: "chart-a" });
  assert.equal(whereFor([filter], "s1"), "CAUSE IN ('Lightning', 'O''Brien')");
  assert.equal(whereFor([filter], "s1", { exceptOwner: "chart-a" }), null);
  assert.equal(whereFor([filter], "other"), null);
  const range = normalizeFilter({ sourceId: "s1", field: "GIS_ACRES", op: "between", min: 10, max: 100 }).filter;
  assert.equal(whereFor([filter, range], "s1"), "(CAUSE IN ('Lightning', 'O''Brien')) AND (GIS_ACRES >= 10 AND GIS_ACRES <= 100)");
  assert.match(normalizeFilter({ sourceId: "s1", field: "x; DROP TABLE", op: "in", values: [1] }).error, /not a field name/);

  const s = session();
  s.dispatch("dashboard.create", { fromMap: true });
  const sourceId = s.dashboard.dataSources[0].id;
  assert.equal(s.dispatch("dashboard.setFilter", { sourceId, field: "CAUSE", op: "in", values: ["Lightning"] }).ok, true);
  const chart = s.dashboard.widgets.find((widget) => widget.type === "bar-chart");
  const fromChart = s.dispatch("dashboard.setFilter", { id: `${chart.id}:selection`, sourceId, field: "CAUSE", op: "in", values: ["Arson"], owner: chart.id, label: "Arson" });
  assert.equal(fromChart.ok, true, fromChart.error);
  assert.equal(s.dashboard.filters.find((filter) => filter.owner === chart.id).label, "Arson");
  assert.equal(s.dashboard.filters.length, 2);
  assert.equal(s.canUndo, false, "filtering is viewing, not editing");
  s.dispatch("dashboard.clearFilters", { owner: chart.id });
  assert.equal(s.dashboard.filters.length, 1, "clearing one widget's filter keeps the others");
  s.dispatch("dashboard.clearFilters", {});
  assert.equal(s.dashboard.filters.length, 0);
});

test("export strips credentials and the file round-trips without losing configuration", () => {
  const s = session({ layers: () => [{ ...fires, url: "https://user:pw@example.com/FeatureServer/0?token=SECRET&f=json" }] });
  s.dispatch("dashboard.create", { fromMap: true });
  const exported = s.dispatch("dashboard.export", {});
  assert.equal(exported.ok, true);
  assert.match(exported.result.fileName, /\.gisdashboard$/);
  assert.doesNotMatch(exported.result.text, /SECRET|user:pw/);
  const parsed = parseDashboard(exported.result.text, { registry });
  assert.equal(parsed.ok, true, JSON.stringify(parsed.errors));
  const original = s.dashboard;
  assert.deepEqual(parsed.dashboard.widgets, original.widgets);
  assert.deepEqual(parsed.dashboard.pages, original.pages);
  assert.equal(parsed.dashboard.dataSources[0].layer.url, "https://example.com/FeatureServer/0?f=json");
});

test("invalid files are rejected safely; unknown widgets are kept, not dropped", () => {
  assert.equal(parseDashboard("{nope", { registry }).ok, false);
  assert.match(parseDashboard("[]", { registry }).errors[0].message, /JSON object/);
  assert.match(parseDashboard(JSON.stringify({ format: "gisatlas" }), { registry }).errors[0].message, /not a GISMap dashboard/);
  assert.match(parseDashboard(JSON.stringify({ ...createDashboard(), schemaVersion: 99 }), { registry }).errors[0].message, /newer GISMap Online/);
  const evil = { ...createDashboard(), dataSources: [{ id: "s1", kind: "map-layer", layer: { url: "javascript:alert(1)" } }] };
  assert.equal(validateDashboard(evil, { registry }).ok, false);
  const doc = createDashboard();
  doc.widgets = [{ id: "future", type: "sankey", config: { links: [1, 2] } }, { id: "m1", type: "metric", config: { precision: 99 } }];
  assert.equal(validateDashboard(doc, { registry }).ok, false, "a known widget with bad settings rejects the file");
  doc.widgets.pop();
  const result = validateDashboard(doc, { registry });
  assert.equal(result.ok, true);
  assert.equal(result.dashboard.widgets[0].unsupported, true);
  assert.deepEqual(result.dashboard.widgets[0].config, { links: [1, 2] });
  assert.ok(result.dashboard.pages[0].layouts.desktop.future, "an unplaced widget is given a place");
  assert.ok(result.warnings.some((warning) => /sankey/.test(warning.message)));
  const again = validateDashboard(JSON.parse(serializeDashboard(result.dashboard)), { registry });
  assert.deepEqual(again.dashboard.widgets, result.dashboard.widgets);
});

test("layout: free cells, collisions push down, gaps close, mobile follows reading order", () => {
  const layout = { a: { x: 0, y: 0, w: 6, h: 2 }, b: { x: 6, y: 0, w: 6, h: 2 } };
  assert.deepEqual(findFreeCell(layout, { w: 4, h: 2 }), { x: 0, y: 2, w: 4, h: 2 });
  const moved = resolveCollisions({ ...layout, c: { x: 0, y: 0, w: 12, h: 1 } }, "c");
  assert.deepEqual(moved.c, { x: 0, y: 0, w: 12, h: 1 });
  assert.equal(moved.a.y, 1);
  assert.equal(moved.b.y, 1);
  assert.deepEqual(compact({ a: { x: 0, y: 5, w: 3, h: 1 } }).a.y, 0);
  const mobile = mobileLayout({ top: { x: 4, y: 0, w: 2, h: 2 }, left: { x: 0, y: 3, w: 2, h: 12 }, first: { x: 0, y: 0, w: 2, h: 2 } }, { left: { hidden: true } });
  assert.deepEqual(Object.keys(mobile), ["first", "top", "left"]);
  assert.equal(mobile.left.hidden, true);
  assert.equal(mobile.left.h, 8, "tall desktop widgets are capped on phones");
  const followed = mobileLayout({ first: { x: 0, y: 5, w: 2, h: 2 }, top: { x: 4, y: 0, w: 2, h: 2 } }, mobileLayout({ first: { x: 0, y: 0, w: 2, h: 2 }, top: { x: 4, y: 0, w: 2, h: 2 } }));
  assert.deepEqual(Object.keys(followed), ["top", "first"], "until the user orders the phone layout, it follows desktop moves");
  const pinned = mobileLayout({ first: { x: 0, y: 5, w: 2, h: 2 }, top: { x: 4, y: 0, w: 2, h: 2 } }, { first: { order: 0, custom: true }, top: { order: 1, custom: true } });
  assert.deepEqual(Object.keys(pinned), ["first", "top"], "a phone order the user chose is kept");
});

test("mobile order and visibility are set independently of desktop", () => {
  const s = session();
  s.dispatch("dashboard.create", { fromMap: true });
  const table = s.dashboard.widgets.find((widget) => widget.type === "table").id;
  assert.equal(s.dispatch("dashboard.setLayout", { widgetId: table, device: "mobile", order: 0, hidden: false }).ok, true);
  const mobile = s.dashboard.pages[0].layouts.mobile;
  assert.equal(mobile[table].order, 0);
  const desktopBefore = s.dashboard.pages[0].layouts.desktop[table];
  assert.ok(desktopBefore.y > 0, "desktop placement is unchanged");
});

test("semantic field suggestions skip ids and match roles", () => {
  assert.deepEqual(suggestFields(fires.fields, "measure"), ["GIS_ACRES", "YEAR_"]);
  assert.equal(suggestFields(fires.fields, "timestamp")[0], "YEAR_");
  assert.ok(!suggestFields(fires.fields, "category").includes("OBJECTID"));
});

test("describe lists commands with schemas, widget types and layers for agents", () => {
  const s = session();
  const { result } = s.dispatch("dashboard.describe", {});
  assert.ok(result.widgetTypes.some((type) => type.type === "bar-chart" && type.configSchema.properties.category));
  assert.equal(result.layers[0].title, "Fire perimeters");
  assert.deepEqual(Object.keys(result.commands), Object.keys(DASHBOARD_COMMANDS));
  for (const spec of Object.values(DASHBOARD_COMMANDS)) assert.equal(spec.input.type, "object");
});

test("data added later connects every waiting widget in one undo step", () => {
  const s = session();
  s.dispatch("dashboard.create", { templateId: "spatial-analytics" });
  assert.equal(s.dashboard.dataSources.length, 0);
  const result = s.dispatch("dashboard.connectWaiting", { layer: "Fire perimeters" });
  assert.equal(result.ok, true, result.error);
  assert.deepEqual([result.result.connected, result.result.needsSetup], [6, 0]);
  const fresh = session();
  fresh.dispatch("dashboard.create", { templateId: "spatial-analytics", layer: "Fire perimeters" });
  const settings = (dashboard) => dashboard.widgets.map(({ type, config }) => ({ type, config }));
  assert.deepEqual(settings(s.dashboard), settings(fresh.dashboard), "the same fields as choosing the template with data on the map");
  assert.match(s.dispatch("dashboard.connectWaiting", { layer: "Fire perimeters" }).error, /has some/);
  s.undo();
  assert.equal(s.dashboard.widgets.filter((widget) => widget.dataSourceId).length, 0);
});
