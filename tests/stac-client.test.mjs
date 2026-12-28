import { readFileSync } from "node:fs";
import test from "node:test";
import assert from "node:assert/strict";
import { STAC_SERVERS, bboxFromExtent, datetimeRange, describeStacJson, listStacCollections, openStacApi, parseStacLink, searchStac, stacSearchUrl, validateBbox } from "../js/stac-client.js";
import { classifyLink, detectLink, linkTypeOptions } from "../js/data-link-detect.js";
import { describeSearch } from "../js/stac-search-panel.js";
import { normalizeFeatures } from "../js/engines/maplibre/geojson.js";

const ROOT = "https://stac.example.org/v1";
const ITEM_SEARCH = "https://api.stacspec.org/v1.0.0/item-search";
const landing = (extra = {}) => ({
  type: "Catalog", stac_version: "1.0.0", id: "example", title: "Example Earth",
  conformsTo: [ITEM_SEARCH, `${ITEM_SEARCH}#query`, `${ITEM_SEARCH}#fields`, `${ITEM_SEARCH}#sort`],
  links: [{ rel: "search", href: `${ROOT}/search`, method: "POST" }, { rel: "search", href: `${ROOT}/search`, method: "GET" }, { rel: "data", href: `${ROOT}/collections` }],
  ...extra,
});
const reply = (body, status = 200) => ({ ok: status < 300, status, json: async () => body });
/** A server from a function of the address; keeps what was asked. */
const server = (answer) => {
  const asked = [];
  const fetchImpl = async (url, options) => { asked.push({ url: String(url), options }); return answer(new URL(url), asked.length); };
  return { asked, fetchImpl };
};
const scene = (id, cloud, extra = {}) => ({ type: "Feature", id, collection: "s2", geometry: { type: "Point", coordinates: [0, 0] }, properties: { datetime: "2026-06-01T10:20:30Z", "eo:cloud_cover": cloud }, ...extra });

test("a STAC link gives its server, its kind and its search terms", () => {
  const items = parseStacLink(`${ROOT}/collections/sentinel-2-l2a/items?limit=50&bbox=-122.5,37.6,-122.1,37.9&datetime=2026-06-01T00:00:00Z/2026-08-31T23:59:59Z`);
  assert.deepEqual(items, { root: ROOT, kind: "items", collection: "sentinel-2-l2a", bbox: [-122.5, 37.6, -122.1, 37.9], from: "2026-06-01", to: "2026-08-31", cloud: null });
  const search = parseStacLink(`${ROOT}/search?collections=a,b&datetime=../2026-08-31T00:00:00Z&query=${encodeURIComponent('{"eo:cloud_cover":{"lte":20}}')}`);
  assert.deepEqual([search.root, search.kind, search.collection, search.from, search.to, search.cloud], [ROOT, "search", "a", "", "2026-08-31", 20]);
  assert.equal(parseStacLink(`${ROOT}/search?filter=eo:cloud_cover<=15`).cloud, 15);
  for (const [link, kind] of Object.entries({ [ROOT]: "root", [`${ROOT}/`]: "root", [`${ROOT}/collections`]: "collections", [`${ROOT}/collections/x`]: "collection", [`${ROOT}/collections/x/items/y`]: "item" })) {
    assert.deepEqual([parseStacLink(link).root, parseStacLink(link).kind], [ROOT, kind], link);
  }
  assert.equal(parseStacLink("nonsense"), null);
});

test("areas are checked, and map extents become degrees", () => {
  assert.deepEqual(validateBbox(["-10", "0", "10", "5.5"]), [-10, 0, 10, 5.5]);
  assert.throws(() => validateBbox(["", 0, 1, 1]), /four numbers/);
  assert.throws(() => validateBbox([0, 5, 1, 5]), /South/);
  assert.throws(() => validateBbox([170, -20, -170, -10]), /180°/);
  assert.throws(() => validateBbox([-181, 0, 1, 1]), /Longitudes/);
  assert.deepEqual(bboxFromExtent({ xmin: -122.5, ymin: 37, xmax: -122, ymax: 38, spatialReference: { wkid: 4326 } }), [-122.5, 37, -122, 38]);
  assert.deepEqual(bboxFromExtent({ xmin: -13636637.7, ymin: 4439106.79, xmax: -13580978, ymax: 4579425.81, spatialReference: { wkid: 102100, latestWkid: 3857 } }).map((value) => Math.round(value * 10) / 10), [-122.5, 37, -122, 38]);
  assert.deepEqual(bboxFromExtent({ xmin: 237, ymin: 37, xmax: 238, ymax: 38 }), [-123, 37, -122, 38], "a map panned round the world");
  assert.deepEqual(bboxFromExtent({ xmin: -400, ymin: -95, xmax: 400, ymax: 95 }), [-180, -90, 180, 90]);
  assert.throws(() => bboxFromExtent({ xmin: 170, ymin: -20, xmax: 190, ymax: -10 }), /crosses the 180° line/);
  assert.throws(() => bboxFromExtent({ xmin: 0, ymin: 0, xmax: 1, ymax: 1, spatialReference: { wkid: 27700 } }), /coordinate system/);
  assert.throws(() => bboxFromExtent(null), /not ready/);
});

test("dates cover whole UTC days and may be open at either end", () => {
  assert.equal(datetimeRange("2026-06-01", "2026-06-02"), "2026-06-01T00:00:00Z/2026-06-02T23:59:59Z");
  assert.equal(datetimeRange("2026-06-01", ""), "2026-06-01T00:00:00Z/..");
  assert.equal(datetimeRange("", "2026-06-01"), "../2026-06-01T23:59:59Z");
  assert.equal(datetimeRange("", ""), null);
  assert.throws(() => datetimeRange("2026-06-02", "2026-06-01"), /first date/);
  assert.throws(() => datetimeRange("2026-02-31", ""), /year, month and day/);
});

test("a landing page says whether it can be searched, and how", async () => {
  assert.equal(describeStacJson(landing()).type, "api");
  assert.equal(describeStacJson({ stac_version: "1.0.0", type: "Catalog", id: "files", links: [{ rel: "child", href: "./a.json" }] }).type, "static");
  assert.equal(describeStacJson({ title: "pygeoapi", conformsTo: ["http://www.opengis.net/spec/ogcapi-features-1/1.0/conf/core"], links: [] }), null);
  assert.equal(describeStacJson({ type: "Feature", stac_version: "1.0.0" }), null);

  const { fetchImpl, asked } = server(() => reply(landing()));
  const api = await openStacApi(ROOT, { fetchImpl });
  assert.deepEqual(api, { title: "Example Earth", searchUrl: `${ROOT}/search`, collectionsUrl: `${ROOT}/collections`, fields: true, sort: true, cloud: "query" });
  assert.equal(asked[0].options.credentials, "omit");
  const open = (conformsTo, links = []) => openStacApi(ROOT, { fetchImpl: server(() => reply(landing({ conformsTo, links }))).fetchImpl });
  assert.equal((await open([ITEM_SEARCH, `${ITEM_SEARCH}#filter`, "http://www.opengis.net/spec/cql2/1.0/conf/cql2-text"])).cloud, "filter");
  assert.equal((await open([ITEM_SEARCH, `${ITEM_SEARCH}#filter`])).cloud, null, "GET filters are text, so a JSON-only server has none");
  assert.equal((await open([ITEM_SEARCH, "https://api.stacspec.org/v1.0.0/collection-search#query"])).cloud, null);
  assert.equal((await open([ITEM_SEARCH], [{ rel: "search", href: "http://elsewhere.example/search" }])).searchUrl, `${ROOT}/search`, "an insecure link is not followed");
  await assert.rejects(openStacApi("http://stac.example.org", { fetchImpl }), /https/);
  await assert.rejects(openStacApi(ROOT, { fetchImpl: async () => { throw new TypeError("Failed to fetch"); } }), /CORS/);
  await assert.rejects(openStacApi(ROOT, { fetchImpl: async () => reply({}, 401) }), /sign-in/);
});

const api = { title: "x", searchUrl: `${ROOT}/search`, collectionsUrl: `${ROOT}/collections`, fields: true, sort: true, cloud: "query" };

test("a search is one address that a layer can load again", () => {
  const params = new URL(stacSearchUrl(api, { collection: "s2", bbox: [-1, 0, 1, 2], from: "2026-06-01", cloud: 20, limit: 250 })).searchParams;
  assert.equal(params.get("collections"), "s2");
  assert.equal(params.get("bbox"), "-1,0,1,2");
  assert.equal(params.get("datetime"), "2026-06-01T00:00:00Z/..");
  assert.deepEqual(JSON.parse(params.get("query")), { "eo:cloud_cover": { lte: 20 } });
  assert.equal(params.get("limit"), "250");
  assert.equal(params.get("sortby"), "-properties.datetime");
  assert.match(params.get("fields"), /^id,.*properties.*-assets/, "the properties are named, or some servers drop them");

  const plain = new URL(stacSearchUrl({ ...api, fields: false, sort: false, cloud: "filter" }, { collection: "s2", cloud: 0, limit: 500 })).searchParams;
  assert.equal(plain.get("limit"), "100", "whole items are heavy");
  assert.deepEqual([plain.get("fields"), plain.get("sortby"), plain.get("bbox"), plain.get("datetime")], [null, null, null, null]);
  assert.deepEqual([plain.get("filter"), plain.get("filter-lang")], ['"eo:cloud_cover" <= 0', "cql2-text"]);
  assert.throws(() => stacSearchUrl({ ...api, cloud: null }, { collection: "s2", cloud: 10 }), /can't search by cloud/);
  assert.throws(() => stacSearchUrl(api, { collection: "s2", cloud: 101 }), /percentage/);
  assert.throws(() => stacSearchUrl(api, {}), /collection/);
});

test("results are counted honestly: totals, scenes left out and an ignored cloud limit", async () => {
  const run = (body, criteria = {}) => searchStac(api, { collection: "s2", limit: 100, ...criteria }, { fetchImpl: server(() => reply(body)).fetchImpl });
  const next = [{ rel: "next", href: `${ROOT}/search?page=2` }];
  const some = await run({ type: "FeatureCollection", features: [scene("a", 5), scene("b", 80), scene("c", undefined), scene("d", 1, { geometry: null })], numberMatched: 40, links: next }, { cloud: 20 });
  assert.deepEqual([some.scenes.length, some.total, some.more, some.overCloud], [3, 40, true, 2]);
  assert.match(describeSearch(some, { cloud: 20 }), /newest 3 scenes of 40.*did not apply the cloud limit to 2 scenes/);
  const all = await run({ type: "FeatureCollection", features: [scene("a", 5)], numberMatched: 1, links: next });
  assert.equal(all.more, false, "a next link with nothing behind it");
  assert.equal(describeSearch(all), "1 scene found.");
  assert.match(describeSearch(await run({ type: "FeatureCollection", features: [] }), { cloud: 5 }), /don't record cloud cover/);
  const range = await run({ type: "FeatureCollection", features: [scene("a", 5, { properties: { datetime: null, start_datetime: "2020-01-01T00:00:00Z" } })] });
  assert.equal(range.scenes[0].date, "2020-01-01T00:00:00Z");
  await assert.rejects(run({ message: "hello" }), /did not answer with scenes/);
});

test("a server that can't send so many is asked once more for fewer", async () => {
  const busy = server((url) => (Number(url.searchParams.get("limit")) > 100 ? reply({ message: "Internal server error" }, 502) : reply({ type: "FeatureCollection", features: [scene("a", 1)] })));
  const result = await searchStac(api, { collection: "s2", limit: 500 }, busy);
  assert.equal(result.reduced, true);
  assert.equal(new URL(result.url).searchParams.get("limit"), "100", "the layer loads the address that worked");
  const broken = server(() => reply({ description: "Unknown collection" }, 400));
  await assert.rejects(searchStac(api, { collection: "s2", limit: 100 }, broken), /answered 400\. Unknown collection/);
  assert.equal(broken.asked.length, 1);
});

test("collections are read page by page, on the same server only", async () => {
  const pages = server((url) => {
    const offset = Number(url.searchParams.get("offset") || 0);
    return reply({ collections: [{ id: `c${offset}`, title: offset ? "" : "First", extent: { temporal: { interval: [["2015-06-27T10:25:31Z", null]] } } }], links: offset < 2 ? [{ rel: "next", href: `${ROOT}/collections?offset=${offset + 1}` }] : [] });
  });
  const counts = [];
  const listed = await listStacCollections(api, { ...pages, onPage: (soFar) => counts.push(soFar.length) });
  assert.equal(listed.complete, true);
  assert.deepEqual(listed.collections.map(({ title }) => title), ["First", "c1", "c2"]);
  assert.deepEqual([listed.collections[0].start, listed.collections[0].end], ["2015-06-27", ""]);
  assert.deepEqual(counts, [1, 2, 3]);
  const stray = server(() => reply({ collections: [{ id: "a" }], links: [{ rel: "next", href: "https://elsewhere.example/collections" }] }));
  assert.equal((await listStacCollections(api, stray)).complete, false);
  assert.equal(stray.asked.length, 1);
  // One failure is retried; a page that keeps failing ends the list without losing it.
  const paged = (fails) => server((url, turn) => {
    if (!url.searchParams.has("offset")) return reply({ collections: [{ id: "a" }], links: [{ rel: "next", href: `${ROOT}/collections?offset=1` }] });
    if (fails(turn)) throw new TypeError("Failed to fetch");
    return reply({ collections: [{ id: "b" }] });
  });
  const once = await listStacCollections(api, { ...paged((turn) => turn === 2), retryMs: 0 });
  assert.deepEqual([once.collections.length, once.complete], [2, true]);
  const always = await listStacCollections(api, { ...paged(() => true), retryMs: 0 });
  assert.deepEqual([always.collections.length, always.complete], [1, false]);
  await assert.rejects(listStacCollections(api, { fetchImpl: async () => { throw new TypeError("Failed to fetch"); } }), /CORS/);
  const strict = server((url) => (url.searchParams.has("limit") ? reply({}, 400) : reply({ collections: [{ id: "a" }] })));
  assert.equal((await listStacCollections(api, strict)).collections.length, 1);
});

test("links to STAC servers are recognised, then confirmed by the server", async () => {
  const top = (link) => classifyLink(link).candidates[0]?.type ?? null;
  assert.equal(top("https://planetarycomputer.microsoft.com/api/stac/v1"), "stac");
  assert.equal(top("https://landsatlook.usgs.gov/stac-server/collections/landsat-c2l2-sr"), "stac");
  assert.equal(top("https://earth-search.aws.element84.com/v1"), "stac");
  assert.equal(top("https://api.example.org/v1/search?collections=naip&bbox=1,2,3,4"), "stac");
  assert.equal(top("https://api.example.org/v1/collections/naip/items/one"), "geojson");
  assert.equal(top("https://example.org/search?q=maps"), null);
  assert.equal(top("https://demo.pygeoapi.io/master/collections"), "ogc-api");
  assert.ok(linkTypeOptions().some(({ type }) => type === "stac"));
  assert.ok(!linkTypeOptions().some(({ type }) => type === "stac-files"));

  const stac = server(() => reply(landing()));
  const items = await detectLink("https://api.example.org/v1/collections/naip/items?limit=5", stac);
  assert.equal(stac.asked[0].url, "https://api.example.org/v1", "the server is asked, not the pasted search");
  assert.deepEqual([items.best.type, items.verified, items.details.summary], ["stac", true, "Example Earth"]);
  assert.deepEqual(items.alternatives.map(({ type }) => type), ["ogc-api", "geojson"]);
  assert.equal((await detectLink("https://api.example.org/v1", stac)).best.type, "stac", "nothing in the link says STAC");

  const ogc = await detectLink("https://demo.pygeoapi.io/master/collections/lakes/items", server(() => reply({ title: "pygeoapi", links: [] })));
  assert.deepEqual([ogc.best.type, ogc.verified], ["ogc-api", false]);
  const files = await detectLink("https://example.org/data/catalog.json", server(() => reply({ type: "Catalog", stac_version: "1.0.0", id: "files", links: [] })));
  assert.equal(files.best.type, "stac-files");
  const closed = await detectLink("https://landsatlook.usgs.gov/stac-server", { fetchImpl: async () => { throw new TypeError("Failed to fetch"); } });
  assert.deepEqual([closed.best.type, closed.verified], ["stac", false]);
  assert.match(closed.best.reason, /CORS/);
  const image = server(() => reply({}));
  await detectLink("https://example.org/picture.tif", image);
  assert.equal(image.asked.length, 0, "a file is not asked whether it is a STAC server");
});

test("a scene keeps its name on the map; other GeoJSON is unchanged", () => {
  const [stac] = normalizeFeatures({ type: "FeatureCollection", features: [scene("S2B_10SEG", 4)] });
  assert.deepEqual([stac.properties.id, stac.properties.collection, stac.id], ["S2B_10SEG", "s2", 1]);
  const [quake] = normalizeFeatures({ type: "FeatureCollection", features: [{ type: "Feature", id: "us7000", geometry: null, properties: { mag: 5 } }] });
  assert.equal("id" in quake.properties, false);
});

test("the Tools menu opens the search on the known servers", () => {
  const file = (name) => readFileSync(new URL(`../${name}`, import.meta.url), "utf8");
  assert.match(file("index.html"), /data-action="tools-stac-search">Search STAC catalogs…</);
  assert.match(file("js/ui.js"), /case "tools-stac-search": \{[\s\S]{0,160}openStacSearch\(this\);/);
  for (const { title, url } of STAC_SERVERS) {
    assert.ok(title);
    // The panel matches a link's server to this list by its root.
    assert.equal(parseStacLink(url).root, url);
    assert.equal(parseStacLink(`${url}/collections/a/items?limit=1`).root, url);
  }
});
