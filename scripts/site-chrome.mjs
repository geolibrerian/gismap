// The header and footer every site page shares: generated pages get them from
// shell() in site-outputs.mjs; hand-written pages (Discover, the skill page, the
// PostGIS tutorial) get them stamped in by scripts/apply-site-chrome.mjs.
// Links are root paths here; each page's copy is made relative to it.
import { createHash } from "node:crypto";
import { DISCOVER_PATHS } from "./discover-pages.mjs";
import { policyFooterLinks } from "./policy-pages.mjs";

/** The stylesheet link, tagged with a hash of css/content.css so browsers reload it when it changes. */
export const stylesheetLink = (css) => `<link rel="stylesheet" href="/css/content.css?v=${createHash("sha256").update(css).digest("hex").slice(0, 10)}">`;

const esc = (value = "") => String(value).replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);

/** The official YouTube channel: footer link and structured-data sameAs. */
export const YOUTUBE = "https://www.youtube.com/@GISMapOnline";

export const SITE_NAV = Object.freeze([["/", "Open map"], ["/examples/", "Examples"], ["/discover/learn/", "Tutorials"], ["/discover/ai/", "AI"], ["/guides/", "Guides"], ["/discover/", "Discover"], ["/discover/about/", "About"]]);
export const FOOTER_LINKS = Object.freeze([["/discover/", "Discover"], ["/discover/learn/", "Learn"], ["/philosophy/", "Why we built it this way"], ["https://github.com/geolibrerian/gismap", "GitHub"], [YOUTUBE, "YouTube"]]);
export const FOOTER_TEXT = "GISMap Online is free and open source: a browser-based spatial intelligence studio. Public data remains subject to its publisher’s terms.";

/** The nav entry a page belongs under, by its path; null when none fits. */
export function currentSection(path) {
  if (/^\/(?:discover\/)?examples\//.test(path)) return "/examples/";
  if (/^\/(?:discover\/learn|guides\/(?:interactive-map|briefings|tours|cinematic|print-share|course(?:\/[\w-]+)?))\//.test(path)) return "/discover/learn/";
  if (/^\/(?:discover\/ai|agent-recipes|skills)\//.test(path)) return "/discover/ai/";
  if (/^\/discover\/about\//.test(path)) return "/discover/about/";
  if (/^\/discover\//.test(path)) return "/discover/";
  if (/^\/(?:guides|es|pt-br|fr)\//.test(path)) return "/guides/";
  return null;
}

// ?lang=es on any version of a page opens its Spanish version, by following the
// switch's own link. An unknown language, or no JavaScript, leaves the page as it is.
const OPEN_IN_LANGUAGE = `<script>(function(){var query=new URLSearchParams(location.search),lang=(query.get("lang")||"").toLowerCase();if(!lang)return;query.delete("lang");document.querySelectorAll(".site-language nav a").forEach(function(link){if(link.hreflang.toLowerCase()===lang&&!link.hasAttribute("aria-current"))location.replace(link.href+(String(query)?"?"+query:"")+location.hash)})})()</script>`;

/**
 * The language switch: plain links to the page's versions ([[lang, name, path]]),
 * so it works without JavaScript. Empty for a page in one language.
 */
function languageSwitch(versions, ui) {
  if (!versions.length) return "";
  const lang = ui ? ui.lang : "en";
  const label = ui ? ui.languageLabel : "Language";
  const name = versions.find(([code]) => code === lang)[1];
  const links = versions.map(([code, text, href]) => `<a href="${href}" hreflang="${code}" lang="${code}"${code === lang ? ' aria-current="page"' : ""}>${esc(text)}</a>`).join("");
  return `<details class="site-language"><summary aria-label="${label}: ${esc(name)}"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18"/></svg>${esc(name)}</summary><nav aria-label="${label}">${links}</nav></details>${OPEN_IN_LANGUAGE}`;
}

const NEWS = "/discover/news/";
const newsLink = (ui) => (ui ? [DISCOVER_PATHS.find(({ en }) => en === NEWS)[ui.lang], ui.news] : [NEWS, "News"]);

/**
 * The skip link and header. `ui` (translated pages) supplies translated nav,
 * labels and the home link; `path` is then still the English page's for Discover.
 * `versions` adds the language switch.
 */
export function siteHeader(path, ui = null, versions = []) {
  const everywhere = ui ? ui.nav : SITE_NAV;
  const home = ui ? ui.nav[0][0] : "/";
  const section = currentSection(path);
  const current = ui && section === "/guides/" ? ui.hubPath : ui ? DISCOVER_PATHS.find(({ en }) => en === section)?.[ui.lang] ?? section : section;
  // Inside Discover, the link to Discover gives its place to News.
  const discover = section === "/discover/";
  const nav = discover ? everywhere.map((link) => (link[0] === current ? newsLink(ui) : link)) : everywhere;
  const here = discover ? path === NEWS && newsLink(ui)[0] : current;
  const links = nav.map(([href, label]) => `<a href="${href}"${href === here ? ' aria-current="page"' : ""}>${esc(label)}</a>`).join("");
  return `<a class="skip" href="#content">${ui ? ui.skip : "Skip to content"}</a><header class="site-header"><div class="site-header__inner"><a class="brand" href="${home}"><img src="/assets/gis-map-online-mark-v2.png" alt="" width="34" height="34"><span>GISMap<small>ONLINE</small></span></a><nav class="site-nav" aria-label="${ui ? ui.navLabel : "Main navigation"}">${links}</nav>${languageSwitch(versions, ui)}</div></header>`;
}

export function siteFooter(ui = null) {
  const links = (ui ? ui.footerLinks : FOOTER_LINKS).map(([href, label]) => `<a href="${href}">${esc(label)}</a>`).join("");
  return `<footer class="site-footer"><div class="wrap site-footer__inner"><p>${ui ? ui.footer : FOOTER_TEXT}</p><div class="site-footer__navs"><nav class="site-footer__links" aria-label="${ui ? ui.footerLabel : "Site"}">${links}</nav>${ui ? "" : policyFooterLinks()}</div></div></footer>`;
}
