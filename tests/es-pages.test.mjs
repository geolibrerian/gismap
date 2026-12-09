import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { ES_PAGES } from "../scripts/es-pages.mjs";
import { GUIDES, englishGuideHash, spanishAppHref } from "../scripts/site-outputs.mjs";
import { BUYER_GUIDES } from "../scripts/buyer-content.mjs";
import { checkString, loadGlossary } from "../scripts/locale-tools.mjs";

const html = (path) => readFile(new URL(`..${path}index.html`, import.meta.url), "utf8");
const textOf = (value) => (typeof value === "string" ? [value] : Array.isArray(value) ? value.flatMap(textOf) : value && typeof value === "object" ? Object.values(value).flatMap(textOf) : []);
const SPANISH_FIELDS = ["title", "description", "eyebrow", "question", "answer", "intro", "ctaLabel", "sections", "fit", "steps", "alternative", "faqs"];

test("Spanish pages are translations of the current English", () => {
  for (const page of ES_PAGES) {
    assert.ok(GUIDES.some((guide) => guide.slug === page.slug), `${page.slug} has no English guide`);
    assert.equal(page.source, englishGuideHash(page.slug), `${page.slug}: the English changed since it was translated. Retranslate ${page.path}, then set source to ${englishGuideHash(page.slug)}.`);
    assert.ok(["machine", "checked", "community", "verified"].includes(page.trust), `${page.slug} trust`);
    assert.match(page.path, /^\/es\/[a-z0-9-]+\/$/);
  }
});

test("Spanish pages keep protected terms and glossary errors out", () => {
  const glossary = loadGlossary();
  for (const page of ES_PAGES) {
    const guide = GUIDES.find((entry) => entry.slug === page.slug);
    const english = textOf({ guide: { ...guide, cta: guide.cta?.label, html: guide.html?.replace(/<[^>]+>/g, " ") }, buyer: { ...BUYER_GUIDES[page.slug], related: undefined } }).join(" ");
    const spanish = SPANISH_FIELDS.flatMap((field) => textOf(page[field])).join(" ");
    const { errors } = checkString({ english, translated: spanish, locale: "es", glossary });
    assert.deepEqual(errors, [], `${page.path}: ${errors.join("; ")}`);
    assert.match(spanish, /GISMap Online/);
  }
});

test("Links into the application open it in Spanish", () => {
  assert.equal(spanishAppHref("/"), "/?lang=es");
  assert.equal(spanishAppHref("/?briefingExample=historical-quakes&tutorial=1"), "/?briefingExample=historical-quakes&tutorial=1&lang=es");
  assert.equal(spanishAppHref("https://gismap.online/#map=json:%7B%7D"), "https://gismap.online/?lang=es#map=json:%7B%7D");
  assert.equal(spanishAppHref("/agent-recipes/"), "/agent-recipes/");
  assert.equal(spanishAppHref("https://example.com/"), "https://example.com/");
});

test("English and Spanish versions link to each other", async () => {
  for (const page of ES_PAGES) {
    const [en, es] = await Promise.all([html(`/${page.slug}/`), html(page.path)]);
    assert.match(es, /^<!doctype html>\n<html lang="es">/);
    for (const document of [en, es]) {
      assert.match(document, new RegExp(`<link rel="alternate" hreflang="en" href="https://gismap.online/${page.slug}/">`));
      assert.match(document, new RegExp(`<link rel="alternate" hreflang="es" href="https://gismap.online${page.path}">`));
      assert.match(document, new RegExp(`<link rel="alternate" hreflang="x-default" href="https://gismap.online/${page.slug}/">`));
    }
    assert.match(es, new RegExp(`<link rel="canonical" href="https://gismap.online${page.path}">`));
    assert.match(es, /Los enlaces de estas guías abren GISMap Online en español/);
    for (const [, href] of es.matchAll(/<a [^>]*href="([^"]+)"/g)) {
      const url = new URL(href.replaceAll("&amp;", "&"), `https://gismap.online${page.path}`);
      if (url.origin === "https://gismap.online" && url.pathname === "/") assert.equal(url.searchParams.get("lang"), "es", `${page.path} links into the application without ?lang=es: ${href}`);
    }
    assert.match(en, /hreflang="es" lang="es">Leer en español<\/a>/);
  }
  const hub = await html("/es/");
  for (const page of ES_PAGES) assert.ok(hub.includes(page.title), `/es/ lists ${page.title}`);
  assert.match(hub, /^<!doctype html>\n<html lang="es">/);
  assert.match(hub, /<link rel="canonical" href="https:\/\/gismap.online\/es\/">/);
  assert.doesNotMatch(hub, /rel="alternate" hreflang/, "the hub has no English equivalent page, so it declares no alternates");
  assert.match(await html("/guides/"), /hreflang="es" lang="es">Guías en español<\/a>/);
});
