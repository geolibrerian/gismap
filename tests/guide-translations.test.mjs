import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { GUIDES, GUIDE_LANGUAGES, englishGuideHash, localizedAppHref } from "../scripts/site-outputs.mjs";
import { BUYER_GUIDES } from "../scripts/buyer-content.mjs";
import { checkString, loadGlossary } from "../scripts/locale-tools.mjs";

const html = (path) => readFile(new URL(`..${path}index.html`, import.meta.url), "utf8");
const textOf = (value) => (typeof value === "string" ? [value] : Array.isArray(value) ? value.flatMap(textOf) : value && typeof value === "object" ? Object.values(value).flatMap(textOf) : []);
const TRANSLATED_FIELDS = ["title", "description", "eyebrow", "question", "answer", "intro", "ctaLabel", "sections", "fit", "steps", "alternative", "faqs"];
const shapeOf = (value) => (Array.isArray(value) ? value.map(shapeOf) : typeof value);
const escaped = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

test("the guides are translated into Spanish, Brazilian Portuguese and French, page for page", () => {
  assert.deepEqual(GUIDE_LANGUAGES.map(({ ui }) => ui.lang), ["es", "pt-BR", "fr"]);
  const [spanish, ...others] = GUIDE_LANGUAGES;
  for (const { ui, pages } of others) {
    assert.deepEqual(Object.keys(ui).sort(), Object.keys(spanish.ui).sort(), `${ui.lang} has every shared text`);
    assert.deepEqual(pages.map((page) => page.slug), spanish.pages.map((page) => page.slug), `${ui.lang} has the same guides`);
    for (const page of pages) {
      const original = spanish.pages.find((entry) => entry.slug === page.slug);
      for (const field of TRANSLATED_FIELDS) assert.deepEqual(shapeOf(page[field]), shapeOf(original[field]), `${page.path} ${field} has every part`);
      assert.deepEqual(page.related?.map(([href]) => href), original.related?.map(([href]) => href), `${page.path} related links`);
    }
  }
});

for (const { ui, pages } of GUIDE_LANGUAGES) {
  test(`${ui.lang} pages are translations of the current English`, () => {
    for (const page of pages) {
      assert.ok(GUIDES.some((guide) => guide.slug === page.slug), `${page.slug} has no English guide`);
      assert.equal(page.source, englishGuideHash(page.slug), `${page.slug}: the English changed since it was translated. Retranslate ${page.path}, then set source to ${englishGuideHash(page.slug)}.`);
      assert.ok(["machine", "checked", "community", "verified"].includes(page.trust), `${page.slug} trust`);
      assert.match(page.path, new RegExp(`^${ui.hubPath}[a-z0-9-]+/$`));
    }
  });

  test(`${ui.lang} pages keep protected terms and glossary errors out`, () => {
    const glossary = loadGlossary();
    for (const page of pages) {
      const guide = GUIDES.find((entry) => entry.slug === page.slug);
      const english = textOf({ guide: { ...guide, cta: guide.cta?.label, html: guide.html?.replace(/<[^>]+>/g, " ") }, buyer: { ...BUYER_GUIDES[page.slug], related: undefined } }).join(" ");
      const translated = TRANSLATED_FIELDS.flatMap((field) => textOf(page[field])).join(" ");
      const { errors } = checkString({ english, translated, locale: ui.lang, glossary });
      assert.deepEqual(errors, [], `${page.path}: ${errors.join("; ")}`);
      assert.match(translated, /GISMap Online/);
    }
  });

  test(`English and ${ui.lang} versions link to each other`, async () => {
    for (const page of pages) {
      const [en, translated] = await Promise.all([html(`/${page.slug}/`), html(page.path)]);
      assert.ok(translated.startsWith(`<!doctype html>\n<html lang="${ui.lang}">`), page.path);
      for (const document of [en, translated]) {
        assert.ok(document.includes(`<link rel="alternate" hreflang="en" href="https://gismap.online/${page.slug}/">`));
        for (const language of GUIDE_LANGUAGES) {
          const version = language.pages.find((entry) => entry.slug === page.slug);
          assert.ok(document.includes(`<link rel="alternate" hreflang="${language.ui.lang}" href="https://gismap.online${version.path}">`), `${page.path} names its ${language.ui.lang} version`);
        }
        assert.ok(document.includes(`<link rel="alternate" hreflang="x-default" href="https://gismap.online/${page.slug}/">`));
      }
      assert.ok(translated.includes(`<link rel="canonical" href="https://gismap.online${page.path}">`));
      assert.ok(translated.includes(ui.appLanguage));
      for (const [, href] of translated.matchAll(/<a [^>]*href="([^"]+)"/g)) {
        const url = new URL(href.replaceAll("&amp;", "&"), `https://gismap.online${page.path}`);
        if (url.origin === "https://gismap.online" && url.pathname === "/") assert.equal(url.searchParams.get("lang"), ui.lang, `${page.path} links into the application without ?lang=${ui.lang}: ${href}`);
      }
      assert.match(en, new RegExp(`hreflang="${ui.lang}" lang="${ui.lang}">${escaped(ui.readHere)}</a>`));
    }
    const hub = await html(ui.hubPath);
    for (const page of pages) assert.ok(hub.includes(page.title), `${ui.hubPath} lists ${page.title}`);
    assert.ok(hub.startsWith(`<!doctype html>\n<html lang="${ui.lang}">`));
    assert.ok(hub.includes(`<link rel="canonical" href="https://gismap.online${ui.hubPath}">`));
    assert.doesNotMatch(hub, /rel="alternate" hreflang/, "the hub has no English equivalent page, so it declares no alternates");
    assert.match(await html("/guides/"), new RegExp(`hreflang="${ui.lang}" lang="${ui.lang}">${escaped(ui.hub)}</a>`));
  });
}

for (const [lang, then, choose, panel] of [["pt-BR", "e depois", "e escolha", "painel"], ["fr", "puis", "et choisissez", "panneau"]]) test(`${lang} guides name the menus and buttons the application shows`, async () => {
  const pack = async (name) => JSON.parse(await readFile(new URL(`../locales/${lang}/${name}.json`, import.meta.url), "utf8"));
  const [common, menu, settings, workspace] = await Promise.all(["common", "menu", "settings", "workspace"].map(pack));
  const { ui, pages } = GUIDE_LANGUAGES.find((language) => language.ui.lang === lang);
  const page = (slug) => textOf(pages.find((entry) => entry.slug === slug)).join(" ");
  assert.ok(ui.appLanguage.includes(`${common.nav.modes} → ${menu.modes.layoutDisplay} ${choose} ${settings.display.language}`));
  assert.ok(page("geojson-viewer").includes(`${common.nav.data} → ${menu.data.addGeoUrl}`));
  assert.ok(page("geojson-viewer").includes(menu.data.addLocalFile));
  assert.ok(page("arcgis-feature-service-viewer").includes(`${common.nav.data} → ${menu.data.addArcgisRestService}`));
  assert.ok(page("arcgis-feature-service-viewer").includes(menu.data.shareExport.replace("…", "")));
  assert.ok(page("animated-map-maker").includes(`${common.nav.modes} ${then} ${menu.modes.cinematicMode}`));
  assert.ok(page("interactive-map-maker").includes(settings.display.mapEngine));
  assert.ok(page("interactive-map-maker").includes(`${panel} ${workspace.draw.title}`));
});

test("Links into the application open it in the page's language", () => {
  assert.equal(localizedAppHref("/", "es"), "/?lang=es");
  assert.equal(localizedAppHref("/", "pt-BR"), "/?lang=pt-BR");
  assert.equal(localizedAppHref("/?briefingExample=historical-quakes&tutorial=1", "es"), "/?briefingExample=historical-quakes&tutorial=1&lang=es");
  assert.equal(localizedAppHref("https://gismap.online/#map=json:%7B%7D", "pt-BR"), "https://gismap.online/?lang=pt-BR#map=json:%7B%7D");
  assert.equal(localizedAppHref("/agent-recipes/", "es"), "/agent-recipes/");
  assert.equal(localizedAppHref("https://example.com/", "es"), "https://example.com/");
});
