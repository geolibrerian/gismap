import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { loadUmdLibrary } from "../js/umd-loader.js";
import { ECHARTS_URL, loadECharts } from "../js/charting-tools.js";
import { loadDeck } from "../js/engines/deck/deck-host.js";
import { loadMaplibre } from "../js/engines/maplibre/maplibre-loader.js";
import { loadProj4 } from "../js/geo-frame.js";
import { loadD3 } from "../js/infographics/d3-loader.js";
import { loadH3, loadTurf } from "../js/spatial-analysis.js";

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

test("Turf and H3 loading together never register with the ArcGIS SDK's AMD loader", async () => {
  const registered = [];
  const define = (...args) => { registered.push(args); };
  const amd = { vendor: "dojotoolkit.org" };
  define.amd = amd;
  const fetchBefore = globalThis.fetch;
  // Turf first, H3 later: the order that used to hand H3 to the SDK.
  globalThis.fetch = async (url) => {
    const body = await readFile(new URL(url), "utf8");
    await wait(/h3-js/.test(url) ? 30 : 0);
    return new Response(body);
  };
  globalThis.define = define;
  try {
    const [turf, h3] = await Promise.all([loadTurf(), loadH3()]);
    assert.equal(registered.length, 0, "no library was handed to the SDK's loader");
    assert.equal(globalThis.define, define);
    assert.equal(define.amd, amd, "the SDK's loader is left as it was");
    assert.equal(globalThis.turf, turf);
    assert.equal(globalThis.h3, h3);
    assert.equal(turf.point([1, 2]).geometry.type, "Point");
    assert.match(h3.latLngToCell(34.2, -119.2, 8), /^88/);
  } finally {
    globalThis.fetch = fetchBefore;
    delete globalThis.define;
    delete globalThis.turf;
    delete globalThis.h3;
  }
});

test("a library loads once, and a failed load can be tried again", async () => {
  const requests = [];
  const answers = [() => new Response("", { status: 503 }), () => new Response("module.exports = { ok: true };")];
  const options = {
    url: "https://example.com/lib.js", name: "umdLoaderTest", ready: (value) => Boolean(value?.ok), failure: "The library could not load.",
    fetchImpl: async (url) => { requests.push(url); return answers[requests.length - 1](); },
  };
  try {
    await assert.rejects(loadUmdLibrary(options), { message: "The library could not load." });
    const [first, second] = await Promise.all([loadUmdLibrary(options), loadUmdLibrary(options)]);
    assert.equal(first, second);
    assert.equal(await loadUmdLibrary(options), first);
    assert.equal(requests.length, 2);
  } finally {
    delete globalThis.umdLoaderTest;
  }
});

/** A small UMD file with the same header as the real library. */
const umd = (name, body) => `(function (root, factory) {
  if (typeof exports === "object" && typeof module !== "undefined") module.exports = factory();
  else if (typeof define === "function" && define.amd) define(factory);
  else root.${name} = factory();
})(this, function () { return ${body}; });`;

test("charts, MapLibre, deck.gl, proj4 and D3 load beside the ArcGIS SDK's AMD loader without touching it", async () => {
  const registered = [];
  const define = (...args) => { registered.push(args); };
  const amd = { vendor: "dojotoolkit.org" };
  define.amd = amd;
  const cdn = [
    [/echarts/, umd("echarts", "{ init() {} }")],
    [/maplibre-gl/, umd("maplibregl", "{ Map: class {} }")],
    [/deck\.gl/, umd("deck", "{ MapLibreOverlay: class {} }")],
    [/proj4/, umd("proj4", "function proj4() {}")],
  ];
  const requests = new Map();
  const seen = [];
  const before = { fetch: globalThis.fetch, document: globalThis.document };
  globalThis.define = define;
  globalThis.document = { querySelector: () => ({}) };
  globalThis.fetch = async (url, options) => {
    requests.set(String(url), options);
    const body = String(url).startsWith("file:") ? await readFile(new URL(url), "utf8") : cdn.find(([pattern]) => pattern.test(url))[1];
    // Uneven delays, so the loads overlap; the SDK's own files need `define` all along.
    await wait(requests.size * 5);
    seen.push(globalThis.define === define && define.amd === amd);
    return new Response(body);
  };
  try {
    const [echarts, sameECharts, maplibre, deck, proj4, d3] = await Promise.all([loadECharts(), loadECharts(), loadMaplibre(), loadDeck(), loadProj4(), loadD3()]);
    assert.equal(registered.length, 0, "no library was handed to the SDK's loader");
    assert.ok(seen.every(Boolean), "the SDK's loader stayed in place during every load");
    assert.equal(globalThis.define, define);
    assert.equal(define.amd, amd);
    assert.equal(typeof echarts.init, "function");
    assert.equal(sameECharts, echarts);
    assert.ok(requests.has(ECHARTS_URL));
    assert.equal(globalThis.echarts, echarts);
    assert.equal(globalThis.maplibregl, maplibre);
    assert.equal(globalThis.deck, deck);
    assert.equal(globalThis.proj4, proj4);
    assert.equal(globalThis.d3, d3);
    assert.equal(typeof d3.geoPath, "function");
    assert.equal(typeof d3.sankey, "function", "d3-sankey added itself to D3");
    const deckRequest = [...requests].find(([url]) => /deck\.gl/.test(url));
    assert.match(deckRequest[1].integrity, /^sha384-/, "deck.gl keeps its integrity check");
  } finally {
    globalThis.fetch = before.fetch;
    if (before.document === undefined) delete globalThis.document; else globalThis.document = before.document;
    for (const name of ["define", "echarts", "maplibregl", "deck", "proj4", "d3"]) delete globalThis[name];
  }
});
