// The trust layer: a translation is shown only at or above its namespace's
// trust level, only while the English it came from is unchanged, and only
// from a pack whose bytes match the manifest.
import assert from "node:assert/strict";
import test from "node:test";
import { applyTrustPolicy, DEFAULT_POLICY, fetchVerifiedJson, loadTrustedLocale, minimumTrust, packUrl, sha256Hex, sourceHash, sourceKeyFor, TRUST } from "../js/i18n/trust.js";

const english = { buffer: { title: "Buffer", run: "Run buffer" }, layers: { count_one: "{{count}} layer", count_other: "{{count}} layers" } };

async function record(status, text) {
  return { status, src: await sourceHash(text) };
}

test("analysis, tools, errors and exports need a person's review; everything else needs the automated checks", () => {
  for (const ns of ["analysis", "tools", "errors", "exports"]) assert.equal(minimumTrust(ns), TRUST.community, ns);
  for (const ns of ["common", "ai", "layers"]) assert.equal(minimumTrust(ns), TRUST.checked, ns);
  assert.equal(minimumTrust("analysis", { default: TRUST.verified, namespaces: {} }), TRUST.verified);
  assert.ok(Object.isFrozen(DEFAULT_POLICY.namespaces));
});

test("strings below the namespace's trust level fall back to English", async () => {
  const strings = { buffer: { title: "Zona de influencia", run: "Crear zona de influencia" } };
  const trust = { "buffer.title": await record("community", "Buffer"), "buffer.run": await record("checked", "Run buffer") };
  const result = await applyTrustPolicy({ ns: "analysis", strings, trust, source: english });
  assert.deepEqual(result.strings, { buffer: { title: "Zona de influencia" } });
  assert.deepEqual(result.dropped, [{ key: "buffer.run", reason: "below-policy:checked" }]);
});

test("a string whose English changed after it was reviewed is dropped as stale", async () => {
  const trust = { "buffer.title": await record("verified", "Buffer zone") };
  const result = await applyTrustPolicy({ ns: "analysis", strings: { buffer: { title: "Zona de influencia" } }, trust, source: english });
  assert.deepEqual(result.dropped, [{ key: "buffer.title", reason: "stale-source" }]);
});

test("strings with no trust record, an unknown level or no English source are dropped", async () => {
  const strings = { buffer: { title: "A", run: "B" }, extra: "C" };
  const trust = { "buffer.run": { status: "great", src: await sourceHash("Run buffer") }, extra: await record("verified", "C") };
  const { dropped } = await applyTrustPolicy({ ns: "common", strings, trust, source: english });
  assert.deepEqual(dropped.map((entry) => entry.reason).sort(), ["below-policy:great", "no-trust-record", "orphan"]);
});

test("plural forms English lacks are traced to English's _other form", async () => {
  const source = { count_one: "{{count}} layer", count_other: "{{count}} layers" };
  assert.equal(sourceKeyFor("count_few", source), "count_other");
  assert.equal(sourceKeyFor("count_one", source), "count_one");
  assert.equal(sourceKeyFor("title_few", source), null);
  const strings = { layers: { count_few: "{{count}} طبقات" } };
  const trust = { "layers.count_few": await record("checked", "{{count}} layers") };
  const result = await applyTrustPolicy({ ns: "common", strings, trust, source: english });
  assert.deepEqual(result.strings, strings);
});

test("a pack is refused unless its bytes match the manifest", async () => {
  const body = JSON.stringify({ a: "b" });
  const fetchImpl = async () => new Response(body);
  assert.deepEqual(await fetchVerifiedJson("x.json", await sha256Hex(body), fetchImpl), { a: "b" });
  await assert.rejects(fetchVerifiedJson("x.json", "0".repeat(64), fetchImpl), /integrity/);
  await assert.rejects(fetchVerifiedJson("x.json", undefined, fetchImpl), /not in the manifest/);
  await assert.rejects(fetchVerifiedJson("x.json", "a", async () => new Response("", { status: 404 })), /HTTP 404/);
});

test("pack URLs carry the pack's hash so a cache can't serve an old one", () => {
  assert.equal(packUrl("/locales", "es/common.json", "abcdef0123456789"), "/locales/es/common.json?v=abcdef012345");
});

test("loading a locale verifies every pack and reports what fell back", async () => {
  const es = { buffer: { title: "Zona de influencia", run: "Crear" } };
  const files = {
    "en/analysis.json": JSON.stringify(english),
    "es/analysis.json": JSON.stringify(es),
    "es/_trust.json": JSON.stringify({ analysis: { "buffer.title": await record("verified", "Buffer"), "buffer.run": await record("checked", "Run buffer") } }),
  };
  const manifest = {};
  for (const [file, body] of Object.entries(files)) manifest[file] = await sha256Hex(body);
  const fetchImpl = async (url) => new Response(files[url.replace(/^\/l\//, "").replace(/\?.*$/, "")]);
  const loaded = await loadTrustedLocale({ locale: "es", baseUrl: "/l", manifest, fetchImpl });
  assert.deepEqual(loaded.bundles, { analysis: { buffer: { title: "Zona de influencia" } } });
  assert.deepEqual(loaded.english, { analysis: english });
  assert.deepEqual(loaded.report, [{ ns: "analysis", key: "buffer.run", reason: "below-policy:checked" }]);

  files["es/analysis.json"] = JSON.stringify({ buffer: { title: "tampered" } });
  await assert.rejects(loadTrustedLocale({ locale: "es", baseUrl: "/l", manifest, fetchImpl }), /integrity/);
});
