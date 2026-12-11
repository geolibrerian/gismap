import test from "node:test";
import assert from "node:assert/strict";
import { createWidgetRegistry } from "../js/dashboard/widgets.js";
import { parseDashboard, serializeDashboard, validateDashboard } from "../js/dashboard/schema.js";
import { DashboardSession, widgetNeedsSetup } from "../js/dashboard/commands.js";
import { bookmarkFromView, briefingStops, goToStop, layerKey, normalizeView, projectStories, restoreMapSnapshot, mapSnapshot, tourStops } from "../js/dashboard/story.js";

const registry = createWidgetRegistry();
const fires = { uid: "layer-1", title: "Fire perimeters", url: "https://example.com/arcgis/rest/services/Fires/FeatureServer/0", queryable: true, fields: [{ name: "OBJECTID", type: "oid" }, { name: "CAUSE", type: "string" }] };

// A project as GISMap's Bookmarks panel, tour editor and Briefing save it.
const project = () => ({
  id: "proj_1",
  bookmarks: [{ id: "bm1", name: "Sacramento", description: "", longitude: -121.5, latitude: 38.6, reverseAddress: "Sacramento, CA", viewpoint: { type: "map", camera: null, center: [-121.5, 38.6], zoom: 10, heading: 0, tilt: 0 }, basemapId: "open-dark", lingerSeconds: 4, layerVisibility: [{ key: "url:https://example.com/arcgis/rest/services/fires/featureserver/0?token=secret", visible: false }] }],
  presentation: {
    playbackMode: "manual",
    chapters: [
      { id: "c1", title: "North", body: "Where it began.", mediaUrl: "https://img.example.com/a.jpg", viewState: { type: "scene", camera: { position: { x: -120, y: 39, z: 5000, spatialReference: { wkid: 4326 } }, heading: 10, tilt: 60 }, center: [-120, 39], zoom: 9, heading: 10, tilt: 60 }, transitionMode: "instant", lingerSeconds: 6 },
      { id: "c2", title: "South", mediaUrl: "javascript:alert(1)", viewpoint: null },
    ],
    briefing: {
      title: "Fire season", layerId: "https://example.com/arcgis/rest/services/Fires/FeatureServer/0", transition: "cut",
      slides: [
        { id: "s1", template: "feature", title: "Fire 57", featureId: "57", camera: { center: [-119, 37], zoom: 11, heading: 0, tilt: 0 }, fit: null, blocks: [{ id: "b1", type: "facts", fields: ["CAUSE", "bad field;"] }, { id: "b2", type: "stat", stat: "count", queryRef: "q1", label: "Lightning fires", pinned: { value: 12, computedAt: "2026-11-01T00:00:00Z" } }, { id: "b3", type: "links", links: [{ label: "Report", url: "https://user:pw@example.com/r?token=abc" }] }, { id: "b4", type: "chart-of-the-future" }] },
        { id: "s2", template: "map-narrative", title: "Hidden", hidden: true },
        { id: "s3", template: "cinematic", title: "Flyover" },
      ],
    },
  },
});

const session = (current = project()) => new DashboardSession({ registry, layers: () => [fires], mapState: () => ({ view: null }), stories: () => current ? { ...projectStories(current), briefingLayerUid: "layer-1" } : null });

test("bookmarks, tour chapters and briefing slides become stops with their views", () => {
  const stories = projectStories(project());
  assert.equal(stories.bookmarks[0].title, "Sacramento");
  assert.deepEqual(stories.bookmarks[0].view.center, [-121.5, 38.6]);
  assert.equal(stories.bookmarks[0].basemapId, "open-dark");
  // A 3D tour chapter keeps its camera; an unsafe picture address is dropped.
  assert.equal(stories.tour[0].view.camera.position.z, 5000);
  assert.equal(stories.tour[0].instant, true);
  assert.equal(stories.tour[0].lingerSeconds, 6);
  assert.equal(stories.tour[1].image, null);
  // Hidden slides are left out; the feature slide keeps its feature and camera; cinematic is labelled.
  assert.deepEqual(stories.briefing.map((stop) => stop.id), ["s1", "s3"]);
  const [slide, cinematic] = stories.briefing;
  assert.equal(slide.featureId, "57");
  assert.deepEqual(slide.view.center, [-119, 37]);
  assert.equal(cinematic.unsupported, "cinematic");
  assert.deepEqual(slide.blocks[0].fields, ["CAUSE"]);
  assert.deepEqual(slide.blocks[1], { type: "stat", stat: "count", field: null, label: "Lightning fires", query: true, pinned: { value: 12, computedAt: "2026-11-01T00:00:00Z" } });
  assert.equal(slide.blocks[3].type, "unsupported");
  assert.equal(stories.autoplay, false);
});

test("stops never carry credentials", () => {
  const stories = projectStories(project());
  assert.equal(stories.bookmarks[0].layerVisibility[0].key.includes("secret"), false);
  const link = stories.briefing[0].blocks[2].links[0].url;
  assert.equal(/pw|abc/.test(link), false, link);
  const key = layerKey({ getLayerConfig: () => ({ url: "https://example.com/arcgis/rest/services/Fires/FeatureServer/0/?token=secret" }) }, {});
  assert.equal(key, stories.bookmarks[0].layerVisibility[0].key, "the live key matches the stored one");
});

test("a view without a usable centre or camera is null", () => {
  assert.equal(normalizeView({ center: [500, 0] }), null);
  assert.equal(normalizeView(null), null);
  assert.deepEqual(normalizeView({ center: [1, 2], zoom: 99 }), { center: [1, 2], zoom: 24, heading: 0, tilt: 0 });
});

test("from current map adds Briefing, Tour and Bookmarks widgets with the project's places", () => {
  const s = session();
  assert.equal(s.dispatch("dashboard.create", { fromMap: true }).ok, true);
  const doc = s.dashboard;
  const byType = Object.fromEntries(doc.widgets.map((widget) => [widget.type, widget]));
  assert.equal(byType.briefing.config.stops.length, 2);
  assert.equal(byType.tour.config.stops.length, 2);
  assert.equal(byType.bookmarks.config.stops.length, 1);
  assert.ok(byType.briefing.dataSourceId, "the briefing is connected to its layer");
  assert.equal(widgetNeedsSetup(byType.briefing, registry), null);
  // Every widget has a place on the grid.
  for (const widget of doc.widgets) assert.ok(doc.pages[0].layouts.desktop[widget.id], widget.type);
});

test("syncStory follows the project, without an undo step, and keeps an imported copy", () => {
  const current = project();
  const s = session(current);
  s.dispatch("dashboard.create", {});
  s.dispatch("dashboard.addWidget", { type: "bookmarks" });
  const id = s.dashboard.widgets[0].id;
  current.bookmarks.push({ id: "bm2", name: "Fresno", viewpoint: { center: [-119.8, 36.7], zoom: 11 } });
  const synced = s.dispatch("dashboard.syncStory", {});
  assert.deepEqual(synced.result.changed, [id]);
  assert.equal(s.dashboard.widgets[0].config.stops.length, 2);
  assert.equal(s.canUndo, true, "only the addWidget is undoable");
  s.undo();
  assert.equal(s.dashboard.widgets.length, 0);

  // Imported into a project with no bookmarks: the dashboard's copy stays.
  const exported = (() => { const t = session(current); t.dispatch("dashboard.create", {}); t.dispatch("dashboard.addWidget", { type: "bookmarks" }); return t.dispatch("dashboard.export", {}).result.text; })();
  const other = session({ id: "proj_2", bookmarks: [], presentation: {} });
  assert.equal(other.dispatch("dashboard.open", { dashboard: parseDashboard(exported, { registry }).dashboard }).ok, true);
  other.dispatch("dashboard.syncStory", {});
  assert.equal(other.dashboard.widgets[0].config.stops.length, 2);

  // In the same project, removing every bookmark empties the list.
  const same = session(current);
  same.dispatch("dashboard.create", {});
  same.dispatch("dashboard.addWidget", { type: "bookmarks" });
  current.bookmarks = [];
  same.dispatch("dashboard.syncStory", {});
  assert.equal(same.dashboard.widgets[0].config.stops.length, 0);
});

test("a widget that doesn't follow the project keeps its places", () => {
  const current = project();
  const s = session(current);
  s.dispatch("dashboard.create", {});
  s.dispatch("dashboard.addWidget", { type: "tour", config: { follow: false } });
  current.presentation.chapters = [];
  s.dispatch("dashboard.syncStory", {});
  assert.equal(s.dashboard.widgets[0].config.stops.length, 2);
});

test("an empty tour or briefing needs setup; the Map Story template uses all three", () => {
  const s = session({ id: "p", bookmarks: [], presentation: {} });
  s.dispatch("dashboard.create", { templateId: "map-story", layer: "layer-1" });
  const doc = s.dashboard;
  const types = doc.widgets.map((widget) => widget.type);
  for (const type of ["map", "briefing", "tour", "bookmarks", "table"]) assert.ok(types.includes(type), type);
  assert.match(widgetNeedsSetup(doc.widgets.find((widget) => widget.type === "tour"), registry), /no tour yet/);
  assert.match(widgetNeedsSetup(doc.widgets.find((widget) => widget.type === "briefing"), registry), /no briefing yet/);
  assert.equal(widgetNeedsSetup(doc.widgets.find((widget) => widget.type === "bookmarks"), registry), null);
});

test("stored stops are checked on import and exported without credentials", () => {
  const doc = { format: "gisdashboard", schemaVersion: 1, id: "d1", title: "T", dataSources: [], widgets: [{ id: "w1", type: "tour", config: { stops: [{ id: "x", title: "A", image: "https://u:p@img.example.com/a.jpg?api_key=1", view: { center: [1, 2] }, extra: "dropped" }, "junk"] } }], pages: [] };
  const checked = validateDashboard(doc, { registry });
  assert.equal(checked.ok, true);
  const [stop] = checked.dashboard.widgets[0].config.stops;
  assert.equal(checked.dashboard.widgets[0].config.stops.length, 1);
  assert.equal("extra" in stop, false);
  assert.equal(/u:p|api_key/.test(stop.image), false, stop.image);
  assert.equal(/u:p|api_key/.test(serializeDashboard(checked.dashboard)), false);
  const tooMany = structuredClone(doc);
  tooMany.widgets[0].config.stops = Array.from({ length: 101 }, (_, i) => ({ id: `s${i}` }));
  assert.equal(validateDashboard(tooMany, { registry }).ok, false);
});

test("goToStop sets basemap, layers and view, finds the slide's feature, and the snapshot puts the map back", async () => {
  const calls = [];
  const layers = [{ uid: "layer-1", title: "Fires", visible: true, queryable: true }];
  let basemap = "liberty";
  const map = {
    getBasemapId: () => basemap,
    setBasemap: (id) => { basemap = id; calls.push(["basemap", id]); },
    getLayers: () => layers,
    getLayerConfig: () => ({ url: "https://example.com/arcgis/rest/services/Fires/FeatureServer/0" }),
    setVisibility: (uid, visible) => { layers.find((layer) => layer.uid === uid).visible = visible; calls.push(["visible", uid, visible]); },
    getCapabilities: () => [],
    queryFeatures: async (uid, query) => { calls.push(["query", query.where]); return { features: [{ attributes: { OBJECTID: 57 }, geometry: { type: "Point", coordinates: [1, 2] } }] }; },
    highlightFeature: async () => calls.push(["highlight"]),
    goToFeature: async () => calls.push(["goToFeature"]),
    setView: async (target) => calls.push(["view", target.camera ? "camera" : target.center]),
  };
  const snapshot = mapSnapshot(map);
  const [bookmark] = projectStories(project()).bookmarks;
  await goToStop({ mapController: map, stop: bookmark, basemapIds: new Set(["open-dark", "liberty"]) });
  assert.deepEqual(calls.slice(0, 3), [["basemap", "open-dark"], ["visible", "layer-1", false], ["view", [-121.5, 38.6]]]);
  // A basemap this app doesn't know is skipped.
  calls.length = 0;
  await goToStop({ mapController: map, stop: { ...bookmark, basemapId: "nope", layerVisibility: null }, basemapIds: new Set(["liberty"]) });
  assert.equal(calls.some(([kind]) => kind === "basemap"), false);
  // A 3D chapter on a flat map goes to its centre.
  calls.length = 0;
  await goToStop({ mapController: map, stop: projectStories(project()).tour[0] });
  assert.deepEqual(calls.at(-1), ["view", [-120, 39]]);
  // A briefing slide finds its feature by object id.
  calls.length = 0;
  const { feature } = await goToStop({ mapController: map, stop: projectStories(project()).briefing[0], layer: { uid: "layer-1", title: "Fires", objectIdField: "OBJECTID" } });
  assert.equal(feature.attributes.OBJECTID, 57);
  assert.deepEqual(calls.slice(0, 2), [["query", "OBJECTID = 57"], ["highlight"]]);
  assert.equal(calls.some(([kind]) => kind === "goToFeature"), false, "the slide's own camera wins");
  restoreMapSnapshot(map, snapshot);
  assert.equal(basemap, "liberty");
  assert.equal(layers[0].visible, true);
});

test("a bookmark from the dashboard has the shape the Bookmarks panel saves", () => {
  const map = { getViewState: () => ({ type: "map", center: [-120, 37], zoom: 8, heading: 0, tilt: 0 }), getBasemapId: () => "liberty", getLayers: () => [{ uid: "a", title: "Fires", visible: true }], getLayerConfig: () => ({}) };
  const bookmark = bookmarkFromView(map, "  ");
  assert.equal(bookmark.name, "View at 37.000, -120.000");
  assert.deepEqual(Object.keys(bookmark).sort(), ["basemapId", "description", "latitude", "layerVisibility", "lingerSeconds", "longitude", "name", "reverseAddress", "viewpoint"]);
  assert.deepEqual(bookmark.layerVisibility, [{ key: "title:fires", visible: true }]);
  assert.deepEqual(tourStops([]), []);
  assert.deepEqual(briefingStops(null), []);
});

test("a copy from another project is kept until an update is asked for", () => {
  const exporter = session(project());
  exporter.dispatch("dashboard.create", {});
  exporter.dispatch("dashboard.addWidget", { type: "bookmarks" });
  const text = exporter.dispatch("dashboard.export", {}).result.text;
  const mine = { id: "proj_mine", bookmarks: [{ id: "m1", name: "Mine", viewpoint: { center: [0, 0], zoom: 3 } }], presentation: {} };
  const other = session(mine);
  other.dispatch("dashboard.open", { dashboard: parseDashboard(text, { registry }).dashboard });
  const id = other.dashboard.widgets[0].id;
  other.dispatch("dashboard.syncStory", {});
  assert.equal(other.dashboard.widgets[0].config.stops[0].title, "Sacramento");
  other.dispatch("dashboard.syncStory", { widgetId: id });
  assert.equal(other.dashboard.widgets[0].config.stops[0].title, "Mine");
  // Now it belongs to this project and follows it.
  mine.bookmarks.push({ id: "m2", name: "Also mine", viewpoint: { center: [1, 1], zoom: 3 } });
  other.dispatch("dashboard.syncStory", {});
  assert.equal(other.dashboard.widgets[0].config.stops.length, 2);
});
