import assert from "node:assert/strict";
import { test } from "node:test";
import { EXAMPLE_CATEGORIES, POPULAR_SERVICES } from "../js/catalog.js";
import { readFileSync } from "node:fs";
import { mapSpecFromShareParameters, validateMapSpec } from "../js/map-spec.js";
import { parseShareParameters } from "../js/share.js";
import { FIRE_SOURCE, FIRE_STRATA, FIRE_STRATA_LINK } from "../scripts/fire-refinement.mjs";
import { GEOLOGY_AGES, GEOLOGY_SOURCE, GEOLOGY_STRATA, GEOLOGY_STRATA_LINK } from "../scripts/geology-strata.mjs";
import { OAKLAND_CHRISTMAS, OAKLAND_CHRISTMAS_LINK } from "../scripts/oakland-christmas.mjs";
import { normalizeSpatialChart } from "../js/spatial-chart.js";

test("catalog entries have stable, complete discovery metadata", () => {
  const ids = new Set();
  const slugs = new Set();
  const required = ["id", "slug", "provider", "title", "category", "serviceType", "description", "whyUseful", "url", "sourceOrganization", "sourcePage", "licenseOrTerms"];
  for (const item of POPULAR_SERVICES) {
    for (const field of required) assert.ok(item[field], `${item.id || "catalog entry"} is missing ${field}`);
    assert.match(item.id, /^[a-z0-9-]+$/);
    assert.match(item.slug, /^[a-z0-9-]+$/);
    assert.ok(!ids.has(item.id), `duplicate id: ${item.id}`);
    assert.ok(!slugs.has(item.slug), `duplicate slug: ${item.slug}`);
    ids.add(item.id); slugs.add(item.slug);
    assert.ok(EXAMPLE_CATEGORIES.includes(item.category), `unknown category: ${item.category}`);
    assert.match(item.url, /^https:\/\//);
    assert.match(item.sourcePage, /^https:\/\//);
    assert.ok(Array.isArray(item.tags) && item.tags.length > 0);
    assert.ok(item.lastChecked === null || /^\d{4}-\d{2}-\d{2}$/.test(item.lastChecked));
    assert.equal(typeof item.featured, "boolean");
  }
});

test("catalog includes the documented service families", () => {
  const types = new Set(POPULAR_SERVICES.map((item) => item.serviceType));
  for (const type of ["feature", "map-image", "geojson"]) assert.ok(types.has(type), `missing ${type}`);
  assert.ok(POPULAR_SERVICES.some((item) => item.featured), "at least one example must be featured");
});

test("California fire perimeters are a plain data source; the 3D strata view is a Discover map link", () => {
  assert.equal(POPULAR_SERVICES.some((item) => item.slug.startsWith("air-quality-pm25-3d-")), false, "PM2.5 points do not suit 3D; only the PM2.5 data entry stays");
  assert.ok(POPULAR_SERVICES.find((item) => item.slug === "air-quality-pm25"));
  const source = POPULAR_SERVICES.find((item) => item.slug === "california-fire-perimeters");
  assert.equal(source.title, "California Historic Fire Perimeters");
  assert.equal(POPULAR_SERVICES.some((item) => item.spatialChart || item.where), false, "Add from the catalog loads the layer alone, so an entry must not depend on a chart or filter");
  const { valid, issues, spec } = validateMapSpec(FIRE_STRATA);
  assert.ok(valid, JSON.stringify(issues));
  const [layer] = spec.layers;
  assert.equal(layer.url, FIRE_SOURCE);
  assert.equal(layer.where, "GIS_ACRES >= 1000 AND DECADES IS NOT NULL");
  assert.equal(layer.spatialChart.mode, "temporal-strata");
  assert.deepEqual([layer.spatialChart.groups[0], layer.spatialChart.groups.at(-1)], ["1950-1959", "2020-2025"], "earliest decade at the bottom");
  assert.deepEqual(layer.spatialChart.height, { slotMeters: 4000, gapMeters: 500, thicknessMeters: 2500, scale: 1 }, "slabs tall enough to read at regional zoom");
  assert.equal(spec.camera.tilt, 55, "a stack reads best from an angle");
  const examples = readFileSync(new URL("../examples/index.html", import.meta.url), "utf8");
  assert.ok(examples.includes('href="../discover/examples/3d-strata/"'), "the Examples card opens the strata technique page");
  const technique = readFileSync(new URL("../discover/examples/3d-strata/index.html", import.meta.url), "utf8");
  assert.ok(technique.includes(`href="${FIRE_STRATA_LINK.replace("https://gismap.online/", "../../../")}"`), "the technique page opens the same spec");
});

test("Arizona geology stacks rock units in time order, oldest at the bottom", () => {
  const { valid, issues, spec } = validateMapSpec(GEOLOGY_STRATA);
  assert.ok(valid, JSON.stringify(issues));
  const [layer] = spec.layers;
  assert.equal(layer.url, GEOLOGY_SOURCE);
  assert.match(layer.where, /STATE = 'AZ'/);
  assert.equal(layer.spatialChart.order, "listed", "text ages do not sort, so the listed order is kept");
  assert.equal(new Set(GEOLOGY_AGES).size, GEOLOGY_AGES.length);
  assert.ok(GEOLOGY_AGES.length <= 40, "a chart holds 40 groups at most");
  assert.match(GEOLOGY_AGES[0], /Paleoproterozoic/);
  assert.match(GEOLOGY_AGES.at(-1), /Holocene/);
  const chart = normalizeSpatialChart(layer.spatialChart, { fields: [{ name: "AGE_MAX", type: "string" }] });
  assert.deepEqual(chart.groups, GEOLOGY_AGES);
  assert.equal(Object.keys(chart.color.colors).length, GEOLOGY_AGES.length, "every age has its period colour");
  const html = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
  const href = (prefix) => `href="${GEOLOGY_STRATA_LINK.replace("https://gismap.online/", prefix).replaceAll("&", "&amp;")}"`;
  assert.ok(html("../discover/examples/3d-strata/index.html").includes(href("../../../")), "the technique page opens the same spec");
  assert.ok(html("../examples/index.html").includes(href("../")), "the Examples card opens the same spec");
});

test("featured discovery examples carry a deliberate portable visual", () => {
  const examples = ["usa-wildfires", "modis-active-fires", "air-quality-pm25", "usgs-earthquakes"];
  for (const slug of examples) {
    const item = POPULAR_SERVICES.find((entry) => entry.slug === slug);
    assert.ok(item, `${slug} is in the catalog`);
    const layers = item.layers?.length ? item.layers : [item];
    // The styles both engines draw, and that a chart and legend can read classes from.
    assert.ok(layers.every((layer) => ["simple", "unique-value", "class-breaks"].includes((layer.renderer || item.renderer)?.type)), `${slug} has a portable renderer`);
  }
  assert.equal(POPULAR_SERVICES.find((item) => item.slug === "usa-wildfires").layers[0].animatedEffect.type, "fire");
  assert.equal(POPULAR_SERVICES.find((item) => item.slug === "usgs-earthquakes").animatedEffect.type, "pulse");
});

test("example cinematic effects reach the launch map specification", () => {
  const shared = parseShareParameters("?example=usa-wildfires", POPULAR_SERVICES);
  const spec = mapSpecFromShareParameters(shared);
  assert.equal(spec.layers[0].animatedEffect.type, "fire");
  assert.equal(spec.layers[1].animatedEffect, undefined);
});


test("the live examples open with their own skin, legend and linked chart", () => {
  const looks = { "usa-wildfires": ["fire-lookout", "bar"], "air-quality-pm25": ["isobar", "boxplot"], "usgs-earthquakes": ["seismograph", "histogram"] };
  for (const [slug, [skin, chart]] of Object.entries(looks)) {
    const { valid, issues, spec } = validateMapSpec(mapSpecFromShareParameters(parseShareParameters(`?example=${slug}`, POPULAR_SERVICES)));
    assert.ok(valid, JSON.stringify(issues));
    assert.deepEqual(issues, []);
    assert.equal(spec.skin, skin);
    assert.equal(spec.basemap, "skin");
    assert.equal(spec.legend, true);
    assert.equal(spec.charts[0].type, chart);
  }
  const wildfires = POPULAR_SERVICES.find((item) => item.slug === "usa-wildfires");
  assert.deepEqual(wildfires.layers[0].animatedEffect.filter, { field: "IncidentTypeCategory", op: "eq", value: "WF" }, "planned burns are not drawn as wildfires");
});

test("PM2.5 launches a unit-consistent linked chart and decorative air-quality pulses", () => {
  const shared = parseShareParameters("?example=air-quality-pm25", POPULAR_SERVICES);
  const { valid, issues, spec } = validateMapSpec(mapSpecFromShareParameters(shared));
  assert.ok(valid, JSON.stringify(issues));
  assert.deepEqual(issues, []);
  assert.equal(spec.layers[0].where, "unit = 'µg/m³' AND value >= 0");
  assert.equal(spec.layers[0].animatedEffect.type, "air-quality");
  assert.equal(spec.charts[0].type, "boxplot");
  assert.equal(spec.charts[0].dimension, "country_name");
  assert.equal(spec.charts[0].measure.field, "value");
  assert.equal(spec.charts[0].style.topN, 12);
  assert.equal(POPULAR_SERVICES.find((item) => item.slug === "air-quality-pm25").presentation, undefined);
});

test("example charts bind to example layers when a link also supplies other layers", () => {
  const shared = parseShareParameters("?layer=https://example.org/data.geojson&layerType=geojson&example=air-quality-pm25", POPULAR_SERVICES);
  assert.equal(shared.charts[0].layer, 1);
  const { spec, issues } = validateMapSpec(mapSpecFromShareParameters(shared));
  assert.deepEqual(issues, []);
  assert.equal(spec.charts[0].layer, 1);
  shared.charts[0].measure.field = "changed";
  assert.equal(POPULAR_SERVICES.find((item) => item.slug === "air-quality-pm25").charts[0].measure.field, "value");
});

test("the Oakland Christmas trees card opens its spec: every tree, in two layers under the load limit", () => {
  const { valid, issues, spec } = validateMapSpec(OAKLAND_CHRISTMAS);
  assert.ok(valid);
  assert.deepEqual(issues, []);
  assert.deepEqual(spec.layers.map((layer) => layer.renderer.marker), ["christmastree", "christmastree"]);
  assert.deepEqual(spec.layers.map((layer) => layer.where), ["Species___common <> 'Stump' AND DBH >= 12", "Species___common <> 'Stump' AND DBH < 12"], "the split leaves no tree out");
  const examples = readFileSync(new URL("../examples/index.html", import.meta.url), "utf8");
  assert.ok(examples.includes(`href="${OAKLAND_CHRISTMAS_LINK.replace("https://gismap.online/", "../").replaceAll("&", "&amp;")}"`), "the Examples card opens the same spec");
});
