import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { DISCOVER_LANGUAGES, DISCOVER_PATHS, mapPageText, pageText } from "../scripts/discover-pages.mjs";
import { HAND_WRITTEN_PAGES } from "../scripts/apply-site-chrome.mjs";
import { GUIDE_LANGUAGES } from "../scripts/site-outputs.mjs";
import { checkString, loadGlossary } from "../scripts/locale-tools.mjs";
import { rootLinksHtml } from "../scripts/relative-links.mjs";

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), "utf8");
const page = async (path) => rootLinksHtml(`${path.slice(1)}index.html`, await read(`${path.slice(1)}index.html`));
const catalog = async (lang) => JSON.parse(await read(`scripts/discover-locales/${lang}.json`));
const header = (html) => html.match(/<header class="site-header">[\s\S]*?<\/header>/)[0];
const main = (html) => html.match(/<main[\s\S]*<\/main>/)[0];
const TRANSLATIONS = DISCOVER_LANGUAGES.map(([lang]) => lang).filter((lang) => lang !== "en");

test("every Discover page is translated into every guide language", () => {
  assert.deepEqual(TRANSLATIONS, GUIDE_LANGUAGES.map(({ ui }) => ui.lang));
  assert.deepEqual(DISCOVER_PATHS.map(({ en }) => `${en.slice(1)}index.html`).sort(), HAND_WRITTEN_PAGES.filter((file) => file.startsWith("discover/")).sort());
  for (const { ui } of GUIDE_LANGUAGES) for (const paths of DISCOVER_PATHS) assert.match(paths[ui.lang], new RegExp(`^${ui.hubPath}[a-z0-9/-]+/$`));
});

test("the language switch links every version of a page, in plain HTML", async () => {
  for (const paths of DISCOVER_PATHS) for (const [lang, name] of DISCOVER_LANGUAGES) {
    const html = await page(paths[lang]);
    assert.ok(html.includes(`<html lang="${lang}">`), paths[lang]);
    const control = header(html).match(/<details class="site-language">[\s\S]*<\/details>/)?.[0];
    assert.ok(control, `${paths[lang]} has no language switch`);
    assert.match(control, new RegExp(`<summary aria-label="[^"]+: ${name.replace(/[()]/g, "\\$&")}">`));
    for (const [other, otherName] of DISCOVER_LANGUAGES) {
      assert.ok(control.includes(`<a href="${paths[other]}" hreflang="${other}" lang="${other}"${other === lang ? ' aria-current="page"' : ""}>${otherName}</a>`), `${paths[lang]} links ${other}`);
      assert.ok(html.includes(`<link rel="alternate" hreflang="${other}" href="https://gismap.online${paths[other]}">`), `${paths[lang]} names its ${other} version`);
    }
    assert.ok(html.includes(`<link rel="alternate" hreflang="x-default" href="https://gismap.online${paths.en}">`));
    assert.ok(html.includes(`<link rel="canonical" href="https://gismap.online${paths[lang]}">`));
  }
  assert.doesNotMatch(await page("/guides/"), /site-language/, "a page in one language has no switch");
});

for (const lang of TRANSLATIONS) {
  test(`${lang} Discover pages translate the current English`, async () => {
    const strings = await catalog(lang);
    const glossary = loadGlossary();
    const used = new Set();
    for (const { en } of DISCOVER_PATHS) for (const english of pageText(await read(`${en.slice(1)}index.html`))) {
      used.add(english);
      const translated = strings[english];
      assert.ok(translated, `${en}: translate into ${lang} in scripts/discover-locales/${lang}.json: ${english}`);
      const tags = (text) => (text.match(/<\/?\d+\/?>/g) || []).sort();
      assert.deepEqual(tags(translated), tags(english), `${lang}: numbered tags differ in: ${translated}`);
      assert.deepEqual(checkString({ english, translated, locale: lang, glossary }).errors, [], translated);
    }
    assert.deepEqual(Object.keys(strings).filter((english) => !used.has(english)), [], `${lang} has translations no page uses`);
  });

  test(`${lang} Discover pages stay in ${lang}`, async () => {
    const { ui } = GUIDE_LANGUAGES.find((language) => language.ui.lang === lang);
    for (const paths of DISCOVER_PATHS) {
      const html = await page(paths[lang]);
      for (const [, href] of html.matchAll(/<a [^>]*href="([^"]+)"/g)) {
        const url = new URL(href.replaceAll("&amp;", "&"), `https://gismap.online${paths[lang]}`);
        if (url.origin === "https://gismap.online" && url.pathname === "/") assert.equal(url.searchParams.get("lang"), lang, `${paths[lang]} opens the map in another language: ${href}`);
      }
      const body = main(html);
      for (const { en } of DISCOVER_PATHS) assert.ok(!body.includes(`href="${en}"`), `${paths[lang]} links the English ${en}`);
      // Same sections and ids as the English, so a link to a section works in every language.
      const ids = (text) => [...main(text).matchAll(/\sid="([^"]+)"/g)].map(([, id]) => id);
      assert.deepEqual(ids(html), ids(await page(paths.en)), paths[lang]);
      for (const [, json] of html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)) JSON.parse(json);
    }
    assert.match(header(await page(DISCOVER_PATHS[0][lang])), new RegExp(`href="${DISCOVER_PATHS[0][lang]}" aria-current="page"`));
    assert.ok(header(await page(ui.hubPath)).includes(`href="${DISCOVER_PATHS[0][lang]}"`), "the translated guides lead to these pages");
  });

  test(`${lang} save and share page names the menus the application shows`, async () => {
    const menu = JSON.parse(await read(`locales/${lang}/menu.json`));
    const english = JSON.parse(await read("locales/en/menu.json"));
    const text = (await page(DISCOVER_PATHS.find(({ en }) => en === "/discover/save-share/")[lang])).replaceAll("&amp;", "&");
    for (const label of ["Save project", "Select project", "Download project…", "Delete projects…", "Copy share link", "Share map link & QR…", "Import project, tour, or Smart Image", "Open from a photo or QR code…"]) {
      const key = Object.keys(english.project).find((name) => english.project[name] === label);
      assert.ok(key, `the Project menu has no “${label}”`);
      assert.ok(text.includes(menu.project[key]), `${label} should be “${menu.project[key]}”`);
    }
  });
}

test("text without a translation stays in English, marked as English", () => {
  const html = '<title>T</title><main id="content"><p>Read <a href="/x/">the guide</a>.</p><p><a href="/a/">One</a> · <a href="/b/">Two</a></p><pre>code stays</pre></main>';
  assert.deepEqual(pageText(html), ["T", "Read <1>the guide</1>.", "One", "Two"]);
  assert.equal(mapPageText(html, (text) => text), html);
  const translated = mapPageText(html, (text) => ({ "Read <1>the guide</1>.": "<1>La guía</1>: léela.", One: "Uno" })[text] ?? null);
  assert.ok(translated.includes('<p><a href="/x/">La guía</a>: léela.</p>'));
  assert.ok(translated.includes('<a href="/a/">Uno</a> · <a href="/b/"><span lang="en">Two</span></a>'));
  assert.ok(translated.includes("<pre>code stays</pre>"));
});
