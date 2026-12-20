import test from "node:test";
import assert from "node:assert/strict";
import { DashboardSession } from "../js/dashboard/commands.js";
import { packDashboard, unpackDashboard } from "../js/dashboard/share.js";
import { createWidgetRegistry } from "../js/dashboard/widgets.js";
import { createShareLink, readShareLocation } from "../js/map-share.js";

const registry = createWidgetRegistry();
const url = "https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/2.5_week.geojson";
const fields = [{ name: "mag", type: "double" }, { name: "status", type: "string" }, { name: "time", type: "date" }];
const quakes = { uid: "q", title: "Earthquakes", url, queryable: true, fields };
const local = { uid: "l", title: "My file", url: null, fileName: "mine.csv", queryable: true, fields };
const session = (layers = [quakes]) => new DashboardSession({ registry, layers: () => layers });
const configs = [{ url, title: "Earthquakes", sourceType: "geojson", visible: true }];

async function roundTrip(doc, layerConfigs = configs) {
  const parts = packDashboard(doc, layerConfigs, registry);
  const link = await createShareLink({ baseUrl: "https://gismap.online/?x=1", kind: "dashboard", title: doc.title, basemap: "open-dark", camera: { center: [1, 2], zoom: 3 }, layers: parts.layers, dashboard: parts.dashboard });
  const shared = await readShareLocation(new URL(link.url));
  const opened = session();
  const result = opened.dispatch("dashboard.open", { dashboard: unpackDashboard(shared.dashboard, shared.layers) });
  return { parts, link, shared, opened, result };
}
const shape = (doc) => {
  const index = (id) => doc.widgets.findIndex((widget) => widget.id === id);
  const cells = (layout) => doc.widgets.map((widget) => layout[widget.id]);
  return { title: doc.title, theme: doc.theme.mode, widgets: doc.widgets.map(({ type, config, dataSourceId }) => ({ type, config, bound: Boolean(dataSourceId) })), desktop: cells(doc.pages[0].layouts.desktop), mobile: cells(doc.pages[0].layouts.mobile), filters: doc.filters.map(({ field, op, values, label, owner }) => ({ field, op, values, label, owner: index(owner) })), off: doc.interactions.map((item) => item.enabled !== false) };
};

test("a dashboard survives its link, and a template's link fits in a QR code", async () => {
  const s = session();
  s.dispatch("dashboard.create", { templateId: "spatial-analytics", layer: "Earthquakes", title: "Quakes" });
  const bars = s.dashboard.widgets.find((widget) => widget.type === "bar-chart").id;
  const metric = s.dashboard.widgets.find((widget) => widget.type === "metric").id;
  s.dispatch("dashboard.updateMetadata", { theme: "dark" });
  s.dispatch("dashboard.setFilter", { sourceId: s.dashboard.dataSources[0].id, field: "status", op: "in", values: ["reviewed"], owner: bars });
  s.dispatch("dashboard.setLayout", { widgetId: metric, device: "mobile", hidden: true });
  const { link, shared, opened, result } = await roundTrip(s.dashboard);
  assert.equal(result.ok, true, result.error);
  assert.match(link.url, /^https:\/\/gismap\.online\/#dashboard=z/);
  assert.equal(link.qr, true, `${link.url.length} characters`);
  assert.equal(shared.kind, "dashboard");
  assert.deepEqual(shape(opened.dashboard), shape(s.dashboard));
  assert.equal(opened.dashboard.dataSources[0].layer.url, url);
});

test("a setting turned off or emptied stays that way", async () => {
  const s = session();
  s.dispatch("dashboard.create", { templateId: "spatial-explorer", layer: "Earthquakes" });
  s.dispatch("dashboard.setInteraction", { id: "crossfilter", enabled: false });
  const { opened } = await roundTrip(s.dashboard);
  assert.deepEqual(shape(opened.dashboard), shape(s.dashboard));
});

test("files on this device are named as missing, not silently dropped", async () => {
  const s = session([quakes, local]);
  s.dispatch("dashboard.create", {});
  s.dispatch("dashboard.addWidget", { type: "table", layer: "My file" });
  const { parts, opened } = await roundTrip(s.dashboard, [...configs, { title: "My file", fileName: "mine.csv", local: true, visible: true }]);
  assert.deepEqual(parts.missing, ["My file"]);
  assert.equal(parts.layers.length, 1);
  assert.equal(opened.dashboard.dataSources[0].title, "My file");
});

test("a dashboard of text needs no layer, and damaged links are refused", async () => {
  const s = session([]);
  s.dispatch("dashboard.create", {});
  s.dispatch("dashboard.addWidget", { type: "text", config: { title: "Hi", markdown: "Hello" } });
  const { result } = await roundTrip(s.dashboard, []);
  assert.equal(result.ok, true);
  assert.throws(() => unpackDashboard({ W: "no" }), /damaged/);
  await assert.rejects(createShareLink({ baseUrl: "https://gismap.online/", kind: "dashboard", layers: [] }), /no dashboard/);
});
