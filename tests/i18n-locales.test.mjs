// The English catalog, the tagged markup and the shipped packs stay in step,
// and the validator's checks catch what they should.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import test from "node:test";
import { flatten } from "../js/i18n/trust.js";
import { availableLocales, browserLocale, chooseLocale, parseKey, saveLocale, setInterfaceLanguage, t, INTERFACE_LANGUAGE_KEY } from "../js/i18n/index.js";
import { checkLocale, checkString, loadGlossary, localeDirs, namespacesOf, placeholders, protectedTermsIn } from "../scripts/locale-tools.mjs";

const html = readFileSync("index.html", "utf8");
const decode = (text) => text.replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, "\"").replace(/&#39;/g, "'");
const catalog = (ns) => flatten(JSON.parse(readFileSync(`locales/en/${ns}.json`, "utf8")));
const glossary = loadGlossary();

test("every tagged element's English in index.html is its catalog entry", () => {
  const tagged = [...html.matchAll(/<(\w+)\b[^>]*?\sdata-i18n="([^"]+)"[^>]*>([\s\S]*?)<\/\1>/g)];
  const attributes = [...html.matchAll(/<[^>]*?\b(aria-label|title|placeholder)="([^"]*)"[^>]*?\sdata-i18n-\1="([^"]+)"/g)];
  assert.ok(tagged.length >= 25 && attributes.length >= 15, "the welcome panel and navigation are tagged");
  for (const [, , spec, text] of tagged) {
    const { ns, key } = parseKey(spec);
    assert.equal(decode(text), catalog(ns)[key], spec);
  }
  for (const [, , value, spec] of attributes) {
    const { ns, key } = parseKey(spec);
    assert.equal(decode(value), catalog(ns)[key], spec);
  }
  const used = new Set([...tagged.map((match) => match[2]), ...attributes.map((match) => match[3])].map((spec) => `${parseKey(spec).ns}:${parseKey(spec).key}`));
  const unused = Object.keys(catalog("common")).filter((key) => !used.has(`common:${key}`));
  assert.deepEqual(unused, [], "catalog entries nothing uses");
});

test("a translatable element holds only text, so translating it can't drop markup", () => {
  for (const [, , spec, inner] of html.matchAll(/<(\w+)\b[^>]*?\sdata-i18n="([^"]+)"[^>]*>([\s\S]*?)<\/\1>/g)) {
    assert.doesNotMatch(inner, /</, spec);
  }
});

test("every shipped pack passes validation and has a current trust record for each string", async () => {
  for (const locale of localeDirs().filter((name) => name !== "en")) {
    const { problems } = await checkLocale(locale);
    assert.deepEqual(problems.filter((problem) => problem.level === "error"), [], locale);
    assert.deepEqual(problems.filter((problem) => /trust record|English changed/.test(problem.message)), [], locale);
    for (const ns of namespacesOf(locale)) assert.ok(catalog(ns), `${locale}/${ns} has an English source`);
  }
});

test("the locale manifest matches the packs", () => {
  execFileSync(process.execPath, ["scripts/build-locale-manifest.mjs", "--check"], { stdio: "pipe" });
});

test("the validator catches dropped placeholders, changed protected terms and glossary misses", () => {
  assert.deepEqual(placeholders("Buffer {{distance}} {{units, lowercase}} $t(common:x)"), ["$t(common:x)", "{{distance}}", "{{units}}"]);
  assert.deepEqual(protectedTermsIn("Add ArcGIS REST and ArcGIS Online", glossary.protectedTerms), ["ArcGIS REST", "ArcGIS"]);
  const check = (english, translated, locale = "es") => checkString({ english, translated, locale, glossary });
  assert.match(check("Buffer {{distance}} {{units}}", "Zona de influencia {{distance}}").errors[0], /placeholders differ/);
  assert.match(check("Add GeoJSON", "Añadir GeoJson").errors[0], /protected term "GeoJSON"/);
  assert.deepEqual(check("Layers", "Capas"), { errors: [], warnings: [] });
  const miss = check("Layers", "Niveles");
  assert.equal(miss.errors.length, 0, "a proposed term only warns");
  assert.match(miss.warnings[0], /"layer" should be "capa" or "capas"/);
  const approved = { ...glossary, terms: { layer: { ...glossary.terms.layer, status: "approved" } } };
  assert.match(checkString({ english: "Layers", translated: "Niveles", locale: "es", glossary: approved }).errors[0], /glossary/);
  assert.match(check("Map", " ").errors[0], /empty/);
});

test("the language for a visit comes from ?lang=, then the saved choice, then English", () => {
  const store = new Map();
  const storage = { getItem: (key) => store.get(key) ?? null, setItem: (key, value) => store.set(key, value), removeItem: (key) => store.delete(key) };
  const available = ["en", "es", "pt-BR"];
  assert.equal(chooseLocale({ search: "", storage, available }), "en");
  saveLocale(storage, "pt-BR");
  assert.equal(store.get(INTERFACE_LANGUAGE_KEY), "pt-BR");
  assert.equal(chooseLocale({ search: "", storage, available }), "pt-BR");
  assert.equal(chooseLocale({ search: "?lang=es", storage, available }), "es");
  assert.equal(chooseLocale({ search: "?lang=xx", storage, available }), "pt-BR");
  saveLocale(storage, "en");
  assert.equal(store.has(INTERFACE_LANGUAGE_KEY), false);
  assert.equal(chooseLocale({ search: "", storage: { getItem() { throw new Error("blocked"); } }, available }), "en");
  assert.equal(browserLocale(["es-MX", "en"], available), "es");
  assert.equal(browserLocale(["pt-br"], available), "pt-BR");
  assert.equal(browserLocale(["sw"], available), null);
  assert.deepEqual(availableLocales().slice(0, 1), ["en"]);
});

// Serves /locales from disk; `tamper` changes one pack's bytes.
const fileFetch = (tamper) => async (url) => {
  const path = decodeURIComponent(new URL(url).pathname);
  let body = readFileSync(path);
  if (tamper && path.endsWith(tamper)) body = Buffer.concat([body, Buffer.from(" ")]);
  return new Response(body);
};

test("switching language loads the trusted Spanish strings and falls back to English on a bad pack", async () => {
  const spanish = await setInterfaceLanguage("es", { root: null, fetchImpl: fileFetch() });
  assert.equal(spanish.locale, "es");
  assert.deepEqual(spanish.report, []);
  assert.equal(t("common:nav.layers"), "Capas");
  assert.equal(t("common:nav.unknown", { defaultValue: "Fallback" }), "Fallback");

  const tampered = await setInterfaceLanguage("es", { root: null, fetchImpl: fileFetch("es/common.json") });
  assert.equal(tampered.locale, "en");
  assert.equal(t("common:nav.layers"), "Layers");

  assert.equal((await setInterfaceLanguage("xx", { root: null })).locale, "en");
});
