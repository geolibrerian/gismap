import { readFile, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { discoverAlternates, discoverVersions } from "./discover-pages.mjs";
import { fillNews } from "./news-feed.mjs";
import { relativizeHtml, rootLinksHtml } from "./relative-links.mjs";
import { siteFooter, siteHeader, stylesheetLink } from "./site-chrome.mjs";

// Stamps the shared header, footer and stylesheet (scripts/site-chrome.mjs,
// css/content.css) into the hand-written pages, and writes their links as
// scripts/relative-links.mjs does, so they match the generated ones.
// Discover pages also get their language switch and hreflang links, and two of them
// the news (scripts/news-feed.mjs).
// Run it after changing either, and before scripts/build-examples.mjs, which
// makes the translated Discover pages from these. With --check, fails instead when a page is out of date.
const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");

export const HAND_WRITTEN_PAGES = Object.freeze([
  "discover/index.html",
  ...["about", "about/silas-toms", "ai", "ai/publish-with-gismap-si", "data", "demos", "embed", "engines", "examples/3d-strata", "get-involved", "learn", "news", "save-share"].map((name) => `discover/${name}/index.html`),
  "skills/index.html",
  "examples/data-connections/local-postgis/index.html",
]);

const ICON = '<link rel="icon" href="/assets/gis-map-online-mark-v2.png" type="image/png">';

/** The page with the current header, footer and stylesheet; `file` is its path from the site root. */
export function applySiteChrome(file, html, css) {
  const path = `/${dirname(file)}/`.replace(/^\/\.\/$/, "/");
  const versions = discoverVersions(path);
  const header = relativizeHtml(file, siteHeader(path, null, versions));
  const footer = relativizeHtml(file, siteFooter());
  let page = html;
  const headerPattern = /(?:<a class="skip"[^>]*>[^<]*<\/a>\s*)?<header class="site-header">[\s\S]*?<\/header>/;
  const footerPattern = /<footer class="site-footer">[\s\S]*?<\/footer>/;
  if (!headerPattern.test(page) || !footerPattern.test(page)) throw new Error(`${file} has no site header or footer to replace.`);
  page = page.replace(headerPattern, () => header).replace(footerPattern, () => footer);
  // One stylesheet and the favicon, in place of Discover's own stylesheet.
  const stylesheet = relativizeHtml(file, stylesheetLink(css));
  page = page.replace(/<link rel="stylesheet" href="[^"]*(?:discovery|content)\.css[^"]*">/, () => stylesheet);
  if (!page.includes(stylesheet)) throw new Error(`${file} does not load css/content.css.`);
  if (!/<link rel="icon"/.test(page)) page = page.replace(stylesheet, () => relativizeHtml(file, ICON) + stylesheet);
  if (versions.length) {
    page = page.replace(/<link rel="alternate" hreflang="[^>]*>/g, "");
    page = page.replace(/<link rel="canonical"[^>]*>/, (canonical) => canonical + discoverAlternates(path));
    if (!page.includes(discoverAlternates(path))) throw new Error(`${file} has no canonical link.`);
  }
  // The skip link lands on the main content.
  if (!/<main[^>]*\bid="content"/.test(page)) page = page.replace(/<main(?=[\s>])/, '<main id="content"');
  // The page's own links are written the way generated pages write theirs.
  return relativizeHtml(file, fillNews(path, rootLinksHtml(file, page)));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const check = process.argv.includes("--check");
  const css = await readFile(resolve(root, "css/content.css"), "utf8");
  const stale = [];
  for (const file of HAND_WRITTEN_PAGES) {
    const target = resolve(root, file);
    const html = await readFile(target, "utf8");
    const updated = applySiteChrome(file, html, css);
    if (updated === html) continue;
    if (check) stale.push(file);
    else await writeFile(target, updated, "utf8");
  }
  if (stale.length) throw new Error(`Site header, footer or link style out of date (run node scripts/apply-site-chrome.mjs): ${stale.join(", ")}`);
  console.log(`${check ? "Verified" : "Updated"} ${HAND_WRITTEN_PAGES.length} hand-written pages.`);
}
