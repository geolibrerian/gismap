// The header and footer every site page shares: generated pages get them from
// shell() in site-outputs.mjs; hand-written pages (Discover, the skill page, the
// PostGIS tutorial) get them stamped in by scripts/apply-site-chrome.mjs.
// Links are root paths here; each page's copy is made relative to it.
import { createHash } from "node:crypto";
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

/** The skip link and header. `ui` (translated guides) supplies translated nav, labels and the home link. */
export function siteHeader(path, ui = null) {
  const nav = ui ? ui.nav : SITE_NAV;
  const home = ui ? ui.nav[0][0] : "/";
  const section = currentSection(path);
  const current = ui && section === "/guides/" ? ui.hubPath : section;
  const links = nav.map(([href, label]) => `<a href="${href}"${href === current ? ' aria-current="page"' : ""}>${esc(label)}</a>`).join("");
  return `<a class="skip" href="#content">${ui ? ui.skip : "Skip to content"}</a><header class="site-header"><div class="site-header__inner"><a class="brand" href="${home}"><img src="/assets/gis-map-online-mark-v2.png" alt="" width="34" height="34"><span>GISMap<small>ONLINE</small></span></a><nav class="site-nav" aria-label="${ui ? ui.navLabel : "Main navigation"}">${links}</nav></div></header>`;
}

export function siteFooter(ui = null) {
  const links = (ui ? ui.footerLinks : FOOTER_LINKS).map(([href, label]) => `<a href="${href}">${esc(label)}</a>`).join("");
  return `<footer class="site-footer"><div class="wrap site-footer__inner"><p>${ui ? ui.footer : FOOTER_TEXT}</p><div class="site-footer__navs"><nav class="site-footer__links" aria-label="${ui ? ui.footerLabel : "Site"}">${links}</nav>${ui ? "" : policyFooterLinks()}</div></div></footer>`;
}
