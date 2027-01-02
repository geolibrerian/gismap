import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { buildSiteOutputs } from "../scripts/site-outputs.mjs";
import { HAND_WRITTEN_PAGES, applySiteChrome } from "../scripts/apply-site-chrome.mjs";
import { rootLinksHtml } from "../scripts/relative-links.mjs";
import { POLICY_PAGES } from "../scripts/policy-pages.mjs";
import { stylesheetLink } from "../scripts/site-chrome.mjs";

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), "utf8");
const header = (html) => html.match(/<header class="site-header">[\s\S]*?<\/header>/)?.[0];

test("hand-written pages carry the current shared header, footer and stylesheet", async () => {
  const css = await read("css/content.css");
  for (const file of HAND_WRITTEN_PAGES) {
    const html = await read(file);
    assert.equal(applySiteChrome(file, html, css), html, `${file} is out of date: run node scripts/apply-site-chrome.mjs`);
  }
});

test("every site page has the same header, logo, favicon, stylesheet and policy footer", async () => {
  const outputs = await buildSiteOutputs({ readText: read });
  const english = [...outputs.keys()].filter((file) => file.endsWith(".html") && !/^(?:es|pt-br|fr)\//.test(file));
  const pages = [...english.map((file) => [file, outputs.get(file)]), ...await Promise.all(HAND_WRITTEN_PAGES.map(async (file) => [file, await read(file)]))];
  const nav = (html) => header(html).match(/<nav class="site-nav"[\s\S]*?<\/nav>/)[0].replace(/ aria-current="page"/g, "");
  const stylesheet = stylesheetLink(await read("css/content.css"));
  const reference = nav(rootLinksHtml("guides/index.html", outputs.get("guides/index.html")));
  for (const [file, raw] of pages) {
    const html = rootLinksHtml(file, raw);
    assert.ok(header(html), `${file} has the site header`);
    assert.equal(nav(html), reference, `${file} has the shared navigation`);
    assert.match(header(html), /class="brand"[^>]*><img src="\/assets\/gis-map-online-mark-v2\.png"/, `${file} shows the logo`);
    assert.match(html, /<link rel="icon" href="\/assets\/gis-map-online-mark-v2\.png"/, `${file} has a favicon`);
    assert.ok(html.includes(stylesheet), `${file} loads the current shared stylesheet`);
    assert.match(html, /<main[^>]*\bid="content"/, `${file} gives the skip link a target`);
    const footer = html.split('<footer class="site-footer">')[1];
    for (const page of POLICY_PAGES) assert.ok(footer.includes(`href="${page.path}"`), `${file} footer links ${page.path}`);
  }
});

test("the shared stylesheet follows the system's dark mode and styles both page families", async () => {
  const css = await read("css/content.css");
  assert.match(css, /@media\(prefers-color-scheme:dark\)/);
  for (const selector of [".card--feature", ".example-art--fire", ".card-grid", ".grid", ".breadcrumbs", ".crumbs", ".button--quiet", ".button--secondary", ".prose", ".controls"]) assert.ok(css.includes(selector), selector);
});
