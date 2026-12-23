import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { loadUmdLibrary } from "../js/umd-loader.js";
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
