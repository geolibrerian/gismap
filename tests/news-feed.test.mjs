import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { STORIES, UPDATES } from "../js/side-panel-news.js";
import { flatten, sourceHash } from "../js/i18n/trust.js";
import { DISCOVER_LANGUAGES, DISCOVER_PATHS } from "../scripts/discover-pages.mjs";
import { NEWS_PAGE, newsItems } from "../scripts/news-feed.mjs";
import { rootLinksHtml } from "../scripts/relative-links.mjs";

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), "utf8");
const page = async (path) => rootLinksHtml(`${path.slice(1)}index.html`, await read(`${path.slice(1)}index.html`));
const paths = DISCOVER_PATHS.find(({ en }) => en === NEWS_PAGE);
const packFor = async (lang) => JSON.parse(await read(`locales/${lang}/news.json`));

test("the news lists every story and release once, newest first, with a real date", () => {
  const items = newsItems();
  assert.deepEqual(items.map(({ id }) => id).sort(), [...new Set([...STORIES, ...UPDATES].map(({ id }) => id))].sort());
  assert.deepEqual(items.map(({ date }) => date), items.map(({ date }) => date).sort().reverse());
  const today = new Date().toISOString().slice(0, 10);
  for (const { id, date, title, text } of items) {
    assert.match(date, /^\d{4}-\d{2}-\d{2}$/, `${id} needs a date`);
    assert.ok(date <= today, `${id} would be on the public page before its day, ${date}`);
    assert.ok(title && text, id);
    assert.doesNotMatch(text, /this panel/i, `${id} is about the app's panel, which the page does not have`);
  }
});

test("every news link leads somewhere that exists", () => {
  for (const { id, href, label } of newsItems()) {
    assert.ok(label, id);
    if (href.startsWith("https://")) continue;
    assert.ok(existsSync(new URL(`..${href.split("?")[0]}index.html`, import.meta.url)), `${id}: ${href}`);
  }
});

test("the public pages never show a translation of older English", async () => {
  // The app goes back to English for these; the pages are built with what the pack says.
  const english = flatten(await packFor("en"));
  for (const [lang] of DISCOVER_LANGUAGES.filter(([code]) => code !== "en")) {
    const records = JSON.parse(await read(`locales/${lang}/_trust.json`)).news;
    for (const [key, text] of Object.entries(english)) assert.equal(records[key]?.src, await sourceHash(text), `translate news:${key} into ${lang} again`);
  }
});

for (const [lang] of DISCOVER_LANGUAGES) {
  test(`the ${lang} News page and its RSS file say the same`, async () => {
    const [html, rss, pack] = await Promise.all([page(paths[lang]), read(`${paths[lang].slice(1)}feed.xml`), packFor(lang)]);
    const items = newsItems(pack);
    const list = html.match(/<!-- news -->([\s\S]*?)<!-- \/news -->/)[1];
    assert.equal(list.match(/<article /g).length, items.length);
    assert.equal(rss.match(/<item>/g).length, items.length);
    for (const { id, title, text, date } of items) {
      const article = list.match(new RegExp(`<article class="card" id="${id}">[\\s\\S]*?</article>`))?.[0];
      assert.ok(article?.includes(`<h3>${title}</h3><p>${text}</p>`), `${id} on the page`);
      assert.ok(article.includes(`<time datetime="${date}">`), id);
      const entry = rss.split("<item>").find((part) => part.includes(`<guid>https://gismap.online${paths[lang]}#${id}</guid>`));
      assert.ok(entry?.includes(`<title>${title}</title>`) && entry.includes(`<description>${text}</description>`), `${id} in the RSS file`);
      assert.ok(entry.includes(`<pubDate>${new Date(`${date}T12:00:00Z`).toUTCString()}</pubDate>`), id);
    }
    // Readers find the file from the page's head; people from its button.
    assert.ok(html.includes(`<link rel="alternate" type="application/rss+xml" title="GISMap Online" href="${paths[lang]}feed.xml">`));
    assert.match(html, new RegExp(`<a class="button button--quiet" href="${paths[lang]}feed\\.xml"`));
    assert.ok(rss.includes(`<language>${lang}</language>`));
  });

  test(`the ${lang} Discover home page shows the three newest and links the rest`, async () => {
    const html = await page(DISCOVER_PATHS[0][lang]);
    const newest = newsItems(await packFor(lang)).slice(0, 3);
    const list = html.match(/<!-- news -->([\s\S]*?)<!-- \/news -->/)[1];
    assert.deepEqual([...list.matchAll(/<h3>([^<]*)<\/h3>/g)].map(([, title]) => title), newest.map(({ title }) => title));
    assert.ok(html.includes(`<a href="${paths[lang]}">`));
  });
}
