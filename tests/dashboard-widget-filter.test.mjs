import test from "node:test";
import assert from "node:assert/strict";
import { createWidgetRegistry } from "../js/dashboard/widgets.js";
import { parseDashboard, serializeDashboard, validateDashboard } from "../js/dashboard/schema.js";
import { DashboardSession } from "../js/dashboard/commands.js";
import { joinWhere, normalizeWidgetFilter, widgetFilterLabel, widgetFilterWhere } from "../js/dashboard/filters.js";
import { packDashboard, unpackDashboard } from "../js/dashboard/share.js";

const registry = createWidgetRegistry();
const fires = {
  uid: "layer-1", title: "Fire perimeters", url: "https://example.com/arcgis/rest/services/Fires/FeatureServer/0", queryable: true,
  fields: [
    { name: "OBJECTID", type: "oid" },
    { name: "STATE", type: "string" },
    { name: "YEAR_", alias: "Fire year", type: "integer" },
    { name: "GIS_ACRES", alias: "Acres", type: "double" },
  ],
};
const session = () => new DashboardSession({ registry, layers: () => [fires] });
const sixties = [{ field: "YEAR_", op: "between", value: "1960", value2: "1969" }, { field: "STATE", op: "eq", value: "CA" }];

function withMetric() {
  const s = session();
  s.dispatch("dashboard.create", {});
  const added = s.dispatch("dashboard.addWidget", { type: "metric", layer: "Fire perimeters", config: { field: "GIS_ACRES" } });
  return { s, id: added.result.widgetId };
}

test("a widget filter is set, undone and cleared through one command", () => {
  const { s, id } = withMetric();
  const set = s.dispatch("dashboard.setWidgetFilter", { widgetId: id, conditions: sixties, logic: "and" });
  assert.equal(set.ok, true, set.error);
  assert.deepEqual(s.dashboard.widgets[0].filter, { conditions: sixties, logic: "and" });
  assert.equal(s.dashboard.filters.length, 0, "a widget filter is not a dashboard filter");
  s.undo();
  assert.equal(s.dashboard.widgets[0].filter, undefined);
  s.redo();
  assert.ok(s.dashboard.widgets[0].filter);
  assert.equal(s.dispatch("dashboard.setWidgetFilter", { widgetId: id, conditions: [] }).ok, true);
  assert.equal(s.dashboard.widgets[0].filter, undefined);
});

test("unknown fields, bad operators, unfinished conditions and widgets without records are refused", () => {
  const { s, id } = withMetric();
  assert.match(s.dispatch("dashboard.setWidgetFilter", { widgetId: id, conditions: [{ field: "NOPE", op: "eq", value: "x" }] }).error, /no field “NOPE”/);
  assert.match(s.dispatch("dashboard.setWidgetFilter", { widgetId: id, conditions: [{ field: "STATE", op: "drop table", value: "x" }] }).error, /operator/);
  assert.match(s.dispatch("dashboard.setWidgetFilter", { widgetId: id, conditions: [{ field: "YEAR_", op: "gte", value: "" }] }).error, /Complete a condition/);
  assert.match(s.dispatch("dashboard.setWidgetFilter", { widgetId: id, conditions: [{ field: "x;--", op: "eq", value: "1" }] }).error, /not a field name/);
  const text = s.dispatch("dashboard.addWidget", { type: "text" }).result.widgetId;
  assert.equal(s.dispatch("dashboard.setWidgetFilter", { widgetId: text, conditions: sixties }).ok, false);
  assert.equal(s.dashboard.widgets[0].filter, undefined);
});

test("a widget filter becomes safe SQL, joined with the other filters, with a readable label", () => {
  const filter = normalizeWidgetFilter({ conditions: [...sixties, { field: "STATE", op: "eq", value: "O'Brien" }] }, fires.fields).filter;
  const { where, label } = widgetFilterWhere(filter, fires.fields);
  assert.equal(where, "((YEAR_ >= 1960 AND YEAR_ <= 1969) AND STATE = 'CA' AND STATE = 'O''Brien')");
  assert.ok(where.includes("'O''Brien'"), "values are quoted literals");
  assert.match(label, /Fire year/);
  assert.equal(widgetFilterLabel({ conditions: sixties, logic: "or" }, fires.fields).includes(" or "), true);
  assert.match(widgetFilterWhere(filter, [{ name: "OTHER", type: "string" }]).error, /doesn't fit its data/);
  assert.equal(joinWhere("A = 1", null, "B = 2"), "(A = 1) AND (B = 2)");
  assert.equal(joinWhere(null, "B = 2"), "B = 2");
  assert.equal(joinWhere(), null);
});

test("binding other data drops the widget filter; files and links keep it", () => {
  const { s, id } = withMetric();
  s.dispatch("dashboard.setWidgetFilter", { widgetId: id, conditions: sixties });
  const file = parseDashboard(serializeDashboard(s.dashboard), { registry });
  assert.equal(file.ok, true);
  assert.deepEqual(file.dashboard.widgets[0].filter, { conditions: sixties, logic: "and" });
  const packed = packDashboard(s.dashboard, [{ url: fires.url, title: fires.title, sourceType: "feature", visible: true }], registry);
  const opened = validateDashboard(unpackDashboard(packed.dashboard, [{ title: fires.title, url: fires.url }]), { registry });
  assert.deepEqual(opened.dashboard.widgets[0].filter, { conditions: sixties, logic: "and" });
  const bad = validateDashboard({ ...structuredClone(s.dashboard), widgets: [{ ...s.dashboard.widgets[0], filter: { conditions: [{ field: "1 OR 1=1", op: "eq" }] } }] }, { registry });
  assert.equal(bad.dashboard.widgets[0].filter, undefined);
  assert.ok(bad.warnings.some((warning) => /filter was left out/.test(warning.message)));
  s.dispatch("dashboard.bindData", { widgetId: id, layer: "Fire perimeters" });
  assert.ok(s.dashboard.widgets[0].filter, "same data keeps it");
});
