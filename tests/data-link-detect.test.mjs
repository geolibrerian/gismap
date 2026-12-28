import test from "node:test";
import assert from "node:assert/strict";
import { LINK_TYPES, classifyLink, describeArcGisJson, detectLink, linkTypeOptions, normalizeLink, probeArcGis } from "../js/data-link-detect.js";

const top = (link) => classifyLink(link).candidates[0]?.type ?? null;

test("links are tidied: scheme added, storage links rewritten, tile braces kept", () => {
  assert.equal(normalizeLink("example.org/data/a.geojson").url, "https://example.org/data/a.geojson");
  const s3 = normalizeLink("s3://my-bucket/path/places.parquet");
  assert.equal(s3.url, "https://my-bucket.s3.amazonaws.com/path/places.parquet");
  assert.equal(s3.notes.length, 1);
  assert.equal(normalizeLink("https://github.com/org/repo/blob/main/data/x.geojson").url, "https://raw.githubusercontent.com/org/repo/main/data/x.geojson");
  assert.equal(normalizeLink("https://source.coop/cholmes/overture/places.parquet").url, "https://data.source.coop/cholmes/overture/places.parquet");
  assert.equal(normalizeLink("https://tiles.example.org/roads/{z}/{x}/{y}.pbf").url, "https://tiles.example.org/roads/{z}/{x}/{y}.pbf");
  assert.match(normalizeLink("ftp://example.org/a.csv").error, /http and https/);
  assert.match(normalizeLink("not a link").error, /full link/);
  assert.equal(normalizeLink("   ").error, "");
});

test("stage 1 recognises each type GISMap loads from the link alone", () => {
  const cases = {
    "https://docs.google.com/spreadsheets/d/1AbC/edit#gid=0": "google-sheet",
    "https://services9.arcgis.com/RHVPKKiFTONKtxq3/ArcGIS/rest/services/USA_Wildfires_v1/FeatureServer": "arcgis-service",
    "https://services9.arcgis.com/x/ArcGIS/rest/services/USA_Wildfires_v1/FeatureServer/0": "arcgis-service",
    "https://imagery.geoplatform.gov/iipp/rest/services/Forest_Management/X/MapServer/3": "arcgis-service",
    "https://sampleserver6.arcgisonline.com/arcgis/rest/services": "arcgis-directory",
    "https://gis.example.gov/arcgis/rest/services/Transportation": "arcgis-directory",
    "https://ahocevar.com/geoserver/wms?SERVICE=WMS&REQUEST=GetCapabilities": "wms",
    "https://server.example/geoserver/wfs?service=WFS&request=GetFeature&typeNames=topp:states": "wfs",
    "https://server.example/geoserver/ows?service=wfs&request=GetFeature&typeName=a:b&outputFormat=application/json": "wfs",
    "https://demo.pygeoapi.io/master/collections/lakes/items": "ogc-api",
    "https://demo.pygeoapi.io/master/collections": "ogc-api",
    "https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/all_week.geojson": "geojson",
    "https://source.coop/cholmes/overture/places.parquet": "geoparquet",
    "https://example.org/basemaps/protomaps.pmtiles": "pmtiles",
    "https://tiles.example.org/roads/{z}/{x}/{y}.pbf": "vector-tiles",
    "https://tile.openstreetmap.org/{z}/{x}/{y}.png": "raster-tiles",
    "https://martin.example.org/roads/tile.json": "vector-tiles",
    "https://example.org/data/trade-flows.csv": "csv",
    "https://example.org/captures/bridge.spz": "splat",
    "https://example.org/models/bridge.ply": "model",
  };
  for (const [link, type] of Object.entries(cases)) assert.equal(top(link), type, link);
});

test("an ambiguous .json offers GeoJSON first and TileJSON as an alternative; an unknown link offers nothing", () => {
  const { candidates } = classifyLink("https://example.org/api/layer.json");
  assert.deepEqual(candidates.map((candidate) => candidate.type), ["geojson", "vector-tiles"]);
  assert.ok(candidates[0].score < 0.5, "an extension alone is a weak guess");
  assert.deepEqual(classifyLink("https://example.org/some/page").candidates, []);
});

test("every candidate names a known type and explains itself", () => {
  for (const link of ["https://a.org/x.geojson", "https://a.org/rest/services", "https://a.org/wms", "https://a.org/x.pmtiles", "https://a.org/x.json"]) {
    for (const candidate of classifyLink(link).candidates) {
      assert.ok(LINK_TYPES[candidate.type], candidate.type);
      assert.ok(candidate.reason.length > 10);
    }
  }
  assert.ok(!linkTypeOptions().some((option) => option.type === "raster-tiles"), "types GISMap cannot add are not offered");
});

test("ArcGIS ?f=json responses say what the address is", () => {
  assert.deepEqual(describeArcGisJson({ currentVersion: 11.3, folders: ["Hydro"], services: [{ name: "A", type: "MapServer" }, { name: "B", type: "FeatureServer" }] }), { type: "arcgis-directory", summary: "2 services, 1 folder", evidence: "The server listed its folders and services (version 11.3)." });
  const service = describeArcGisJson({ currentVersion: 11.3, serviceDescription: "", layers: [{ id: 0, name: "Current incidents", geometryType: "esriGeometryPoint" }, { id: 1, name: "Current perimeters", geometryType: "esriGeometryPolygon" }] });
  assert.equal(service.type, "arcgis-service");
  assert.equal(service.summary, "Feature service · 2 layers");
  assert.equal(service.layers[1].name, "Current perimeters");
  assert.equal(describeArcGisJson({ currentVersion: 10.9, mapName: "Layers", layers: [{ id: 3, name: "Risk" }] }).summary, "Map service · 1 layer");
  assert.equal(describeArcGisJson({ type: "Feature Layer", name: "Quakes", geometryType: "esriGeometryPoint" }).summary, "Feature Layer: Quakes · points");
  assert.equal(describeArcGisJson({ serviceDataType: "esriImageServiceDataTypeElevation", pixelType: "F32" }).summary, "Image service");
  assert.equal(describeArcGisJson({ error: { code: 499 } }), null);
  assert.equal(describeArcGisJson({ type: "FeatureCollection", features: [] }), null);
});

const respond = (status, body) => async () => ({ ok: status >= 200 && status < 300, status, json: async () => body });

test("stage 2 confirms ArcGIS, reports sign-in and CORS failures, and never sends credentials", async () => {
  let seen;
  const fetchImpl = async (url, options) => { seen = { url, options }; return respond(200, { currentVersion: 11.3, layers: [{ id: 0, name: "A", geometryType: "esriGeometryPoint" }] })(); };
  const result = await detectLink("https://services9.arcgis.com/x/ArcGIS/rest/services/Fires/FeatureServer?token=abc", { fetchImpl });
  assert.equal(seen.url, "https://services9.arcgis.com/x/ArcGIS/rest/services/Fires/FeatureServer?token=abc&f=json");
  assert.equal(seen.options.credentials, "omit");
  assert.equal(result.verified, true);
  assert.equal(result.best.type, "arcgis-service");
  assert.equal(result.best.score, 1);
  assert.equal(result.details.summary, "Feature service · 1 layer");

  const auth = await probeArcGis("https://a.org/arcgis/rest/services/X/FeatureServer", { fetchImpl: respond(403, {}) });
  assert.equal(auth.blocked, "auth");
  const cors = await detectLink("https://a.org/arcgis/rest/services/X/FeatureServer", { fetchImpl: async () => { throw new TypeError("Failed to fetch"); } });
  assert.equal(cors.verified, false);
  assert.equal(cors.best.type, "arcgis-service", "the stage 1 guess stands, unverified");
  assert.match(cors.best.reason, /CORS/);

  // A directory found on an /arcgis/ path replaces the weak guess.
  const directory = await detectLink("https://gis.example.gov/arcgis/rest/services", { fetchImpl: respond(200, { folders: [], services: [{ name: "Roads", type: "MapServer" }] }) });
  assert.equal(directory.best.type, "arcgis-directory");
});

test("a link its own ending explains is not probed; an unknown one is asked once whether it is a STAC server", async () => {
  let calls = 0;
  const result = await detectLink("https://earthquake.usgs.gov/feed/all_week.geojson", { fetchImpl: async () => { calls += 1; throw new Error("no"); } });
  assert.equal(calls, 0);
  assert.equal(result.best.type, "geojson");
  assert.equal(result.verified, false);
  const unknown = await detectLink("https://example.org/page", { fetchImpl: async () => { calls += 1; } });
  assert.equal(calls, 1);
  assert.equal(unknown.best, null);
  assert.equal(unknown.details, null, "a page that can't be read stays simply unknown");
});

test("a superseded detection can be cancelled", async () => {
  const controller = new AbortController();
  const slow = (url, { signal }) => new Promise((_, reject) => signal.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError"))));
  const pending = detectLink("https://a.org/arcgis/rest/services/X/MapServer", { fetchImpl: slow, signal: controller.signal });
  controller.abort();
  await assert.rejects(pending, /Abort/);
});
