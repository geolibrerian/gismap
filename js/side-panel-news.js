// "What's new" in the space under an empty Layers panel: illustrated stories,
// interface skins, public data and dated release notes.
//
// To add something, edit the lists below; nothing is fetched and nothing is
// tracked. Every entry must describe what the released app does. An entry with
// `from` / `until` (YYYY-MM-DD, both days included) shows only between them.
// To translate an entry, add its words to locales/en/news.json under its id; without
// that it shows in English. tests/i18n-locales.test.mjs keeps the two the same.
// The public News page and its RSS files (scripts/news-feed.mjs) list the same stories
// and releases: after a change here, run node scripts/apply-site-chrome.mjs and
// node scripts/build-examples.mjs.
// Datasets and examples are named by id, so their words stay in js/catalog.js
// and js/example-projects.js, and are translated in locales/*/datasets.json.
import { POPULAR_SERVICES } from "./catalog.js?v=0.122.0-movement";
import { EXAMPLE_PROJECTS } from "./example-projects.js?v=0.103.7-christmas";
import { INTERFACE_SKINS, normalizeSkin } from "./skin-catalog.js?v=0.110.0-skins";
import { appUrl } from "./app-root.js";
import { BRAND, brandName } from "./brand.js";
import { formatLocale } from "./i18n/index.js?v=0.132.0-places-briefing";
import { readEmbedOptions } from "./embed-options.js?v=0.132.0-places-briefing";
import { STORY_ART } from "./side-panel-news-art.js?v=0.132.0-places-briefing";

/** Large cards, one at a time. `go` is what the button does: { example }, { action } or { href }. A story needs a `date`, the day it was released, unless UPDATES has one for its id. */
export const STORIES = Object.freeze([
  {
    id: "languages", art: "languages", kicker: "Languages", until: "2027-01-31",
    title: "The map now speaks French",
    text: "Use the app in French or Brazilian Portuguese, with 12 guides in each. Some tool windows are still in English.",
    label: "Choose a language", go: { action: "tools-display" },
  },
  {
    id: "autosave", art: "saving", kicker: "Saving", until: "2027-01-31",
    title: "Your work now saves itself",
    text: "Closed the tab by accident? Your last map is waiting when you come back, with your other recent ones. It all stays in this browser.",
    label: "See saved work", go: { action: "project-select" },
  },
  {
    id: "glass-panels", art: "glass", kicker: "New look", until: "2027-01-31",
    title: "Panels like frosted glass",
    text: "The map fills the whole window behind them, and stays put as they open and close. Choose how much shows through, or make them solid.",
    label: "Adjust the glass", go: { action: "display-panels" },
  },
  {
    id: "new-skins", art: "skins", kicker: "New skins", until: "2027-01-31",
    title: "A look for every map",
    text: "37 new skins, drawn from places like fjords and dunes, and from subjects like trees and earthquakes. The list suggests ones that suit your map.",
    label: "Choose a skin", go: { action: "map-presentation" },
  },
  {
    id: "christmas-trees", date: "2026-12-26", art: "trees", kicker: "Seasonal map", until: "2027-01-06",
    title: "Oakland’s trees, all lit up",
    text: "All 68,297 trees in the city’s public inventory, dressed for Christmas around Lake Merritt.",
    label: "Open the map", go: { example: "oakland-christmas-trees" },
  },
  {
    id: "moving-markers", date: "2026-12-25", art: "vehicles", kicker: "Map symbols",
    title: "Markers that move",
    text: "Fire trucks, helicopters, tractors and more. Add a point layer, then pick one under Style.",
    label: "Add data", go: { action: "data-link" },
  },
  {
    id: "stand-up-data", date: "2026-12-22", art: "columns", kicker: "3D",
    title: "Stand your data up",
    text: "See Ventura County’s population as 3D hexagons, then try columns, squares and arcs on your own layers.",
    label: "Open the example", go: { example: "ventura-population-hexagons" },
  },
  {
    id: "connect-ai", date: "2026-12-18", art: "ai", kicker: "Works with AI",
    title: "Ask your AI for a map",
    text: "Connect your assistant to GISMap Online, describe the map you want, and get a link that opens it.",
    label: "Connect your AI", go: { href: "https://mcp.gismap.online/#connect" },
  },
  {
    id: "course", date: "2026-12-20", art: "course", kicker: "Free course",
    title: "From zero to dashboard",
    text: "New to maps? Seven levels take you from your first layer to a dashboard you can share.",
    label: "Start the course", go: { href: "guides/course/" },
  },
]);

/** Datasets to offer, by catalog id, each with a marker picture from assets/symbols. Pick ones that add in one click, without a list of layers to choose from. */
export const DATA_PICKS = Object.freeze([
  { id: "usfs-nidrm-insect-disease-risk", symbol: "conifer" },
  { id: "calfire-historic-fire-perimeters", symbol: "fire" },
  { id: "usgs-earthquakes-month", symbol: "quake" },
  { id: "esri-air-quality-pm25", symbol: "sensor" },
  { id: "esri-ndfd-wind-gusts", symbol: "turbine" },
]);

/** Release news, newest first. `date` is the day the change was released. */
export const UPDATES = Object.freeze([
  { date: "2027-01-01", id: "languages", title: "French and Brazilian Portuguese", text: "In the app, with 12 guides in each.", go: { action: "tools-display" } },
  { date: "2026-12-28", id: "autosave", title: "Automatic saving", text: "The time of the last save is at the bottom of this panel.", go: { action: "project-select" } },
  { date: "2026-12-28", id: "glass-panels", title: "Glass panels", text: "See the map behind them, or make them solid.", go: { action: "display-panels" } },
  { date: "2026-12-27", id: "new-skins", title: "37 new skins", text: "For seven continents and twelve map subjects.", go: { action: "map-presentation" } },
  { date: "2026-12-26", id: "field-map", title: "Field Mode has a map", text: "See your notes and tasks where they belong.", go: { href: "field/" } },
  { date: "2026-12-26", id: "memory", title: "See what uses memory", text: "Free up space without losing a layer.", go: { action: "tools-memory" } },
  { date: "2026-12-24", id: "geopdf", title: "PDF maps that know where they are", text: "Open them in place in QGIS, ArcGIS or Avenza.", go: { action: "export-pdf-editor" } },
  { date: "2026-12-20", id: "dashboard-looks", title: "Six dashboard looks", text: "From Radar scope to Field journal.", go: { action: "dashboard-studio" } },
]);

const FEATURED_SKIN = "trade-desk";
const DAY = 86_400_000;
const localDate = (now) => `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
const localDay = (now) => Math.floor(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) / DAY);
const rotate = (list, by) => (list.length ? [...list.slice(by % list.length), ...list.slice(0, by % list.length)] : []);

/** What the panel shows on a day. The choice changes daily, and stays put within a day. */
export function newsFor(now = new Date()) {
  const today = localDate(now);
  const day = localDay(now);
  const current = STORIES.filter(({ from = "", until = "9999-12-31" }) => from <= today && today <= until);
  // A story with an end date leads while it lasts; the others take turns.
  const stories = [...current.filter(({ until }) => until), ...rotate(current.filter(({ until }) => !until), day)];
  // The place and subject skins take turns: a different two each day.
  const others = INTERFACE_SKINS.filter(({ region }) => region);
  return {
    stories,
    // The house skin is always there, so the way back is as close as the way in.
    skins: [INTERFACE_SKINS.find(({ id }) => id === FEATURED_SKIN), ...rotate(others, day * 2).slice(0, 2), INTERFACE_SKINS[0]],
    data: rotate(DATA_PICKS, day).slice(0, 3).map(({ id, symbol }) => ({ symbol, service: POPULAR_SERVICES.find((service) => service.id === id) })),
    updates: UPDATES.filter(({ date }) => date <= today).slice(0, 4),
  };
}

/** News is about GISMap Online, so an installation under its own name never shows it, nor does an address with ?news=0. */
export const newsAvailable = ({ search } = {}) => brandName() === BRAND.name && readEmbedOptions(search).news;

/** Whether an address opens a map, briefing, tour or dataset of its own: then the news starts as one line. */
export const opensFromLink = ({ hash = "", search = "" } = {}) => /^#\w+=/.test(hash) || ["layer", "example", "briefingExample"].some((name) => new URLSearchParams(search).has(name));

const escapeHtml = (value) => String(value ?? "").replace(/[&<>"']/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[character]);
const icon = (path) => `<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="${path}"/></svg>`;

/** A link for pages, a button for everything the app does itself. */
function control(go, className, content, label = "") {
  const name = label ? ` aria-label="${escapeHtml(label)}"` : "";
  if (go.href) return `<a class="${className}" href="${escapeHtml(/^https:/.test(go.href) ? go.href : appUrl(go.href))}" target="_blank" rel="noopener"${name}>${content}</a>`;
  const [kind, value] = Object.entries(go)[0];
  return `<button type="button" class="${className}" data-news-${kind}="${escapeHtml(value)}"${name}>${content}</button>`;
}

const storyMarkup = (story) => `<div class="side-news__art">${STORY_ART[story.art]()}</div>
  <div class="side-news__story-text"><span class="side-news__kicker" data-i18n="news:stories.${story.id}.kicker">${escapeHtml(story.kicker)}</span><h3 data-i18n="news:stories.${story.id}.title">${escapeHtml(story.title)}</h3><p data-i18n="news:stories.${story.id}.text">${escapeHtml(story.text)}</p>${control(story.go, "side-news__go", `<span data-i18n="news:stories.${story.id}.label">${escapeHtml(story.label)}</span>`)}</div>`;

/**
 * Builds the section at the end of `host`.
 * handlers: action(id), example(project), data(service) → Promise, skin(id), hide().
 * Returns { element, setEnabled(enabled), setHasLayers(hasLayers) }.
 */
export function createSidePanelNews({ host, handlers, open = true, now = new Date() }) {
  const { stories, skins, data, updates } = newsFor(now);
  const shortDate = (date) => new Date(`${date}T12:00:00`).toLocaleDateString(formatLocale(), { month: "short", day: "numeric" });
  const element = document.createElement("details");
  element.className = "side-news";
  element.open = open;
  element.hidden = true;
  element.innerHTML = `<summary><span data-i18n="workspace:news.title">What’s new</span></summary>
    <section class="side-news__story">
      <div data-news-story aria-live="polite"></div>
      <div class="side-news__pager"><button type="button" data-news-step="-1" aria-label="Previous story" data-i18n-aria-label="workspace:news.previous">${icon("m14 6-6 6 6 6")}</button><span data-news-position></span><button type="button" data-news-step="1" aria-label="Next story" data-i18n-aria-label="workspace:news.next">${icon("m10 6 6 6-6 6")}</button></div>
    </section>
    <section>
      <div class="side-news__head"><h3 data-i18n="workspace:news.skins">Try a new look</h3><button type="button" class="side-news__more" data-news-action="map-presentation" data-i18n="workspace:news.allSkins">All skins</button></div>
      <div class="side-news__skins">${skins.map(({ id, label }) => `<button type="button" class="side-news__skin skin-card--${id}" data-news-skin="${id}" aria-pressed="false"><span class="skin-mini" aria-hidden="true"><i></i><b></b><em></em><small></small></span><span>${escapeHtml(label.split(" / ")[0])}</span></button>`).join("")}</div>
    </section>
    <section>
      <div class="side-news__head"><h3 data-i18n="workspace:news.data">Data to explore</h3><button type="button" class="side-news__more" data-news-action="data-popular" data-i18n="workspace:news.allData">Browse all</button></div>
      <ul class="side-news__list">${data.map(({ service, symbol }) => `<li><button type="button" class="side-news__row" data-news-data="${escapeHtml(service.id)}"><img src="${appUrl(`assets/symbols/${symbol}.svg`)}" alt="" width="32" height="32" loading="lazy" /><span><strong data-i18n="datasets:service.${escapeHtml(service.id)}.title">${escapeHtml(service.title)}</strong><small>${escapeHtml(service.provider)}</small></span><span class="side-news__add" data-i18n="workspace:news.add">Add</span></button></li>`).join("")}</ul>
    </section>
    <section>
      <div class="side-news__head"><h3 data-i18n="workspace:news.updates">Just released</h3><a class="side-news__more" href="${appUrl("discover/news/")}" data-i18n-page target="_blank" rel="noopener" data-i18n="workspace:news.allNews">All news</a></div>
      <ul class="side-news__list">${updates.map(({ date, id, title, text, go }) => `<li>${control(go, "side-news__row side-news__row--update", `<time datetime="${date}">${escapeHtml(shortDate(date))}</time><span><strong data-i18n="news:updates.${id}.title">${escapeHtml(title)}</strong><small data-i18n="news:updates.${id}.text">${escapeHtml(text)}</small></span>`)}</li>`).join("")}</ul>
    </section>
    <footer><a href="${appUrl("examples/")}" target="_blank" rel="noopener" data-i18n="workspace:news.examples">Examples</a><a href="${appUrl("discover/learn/")}" data-i18n-page target="_blank" rel="noopener" data-i18n="workspace:news.tutorials">Tutorials</a><a href="https://www.youtube.com/@GISMapOnline" target="_blank" rel="noopener">YouTube</a><button type="button" data-news-hide data-i18n="workspace:news.hide">Hide news</button></footer>`;

  let shown = 0;
  const showStory = () => {
    element.querySelector("[data-news-story]").innerHTML = storyMarkup(stories[shown]);
    element.querySelector("[data-news-position]").textContent = `${shown + 1} / ${stories.length}`;
  };
  const syncSkin = () => {
    const active = normalizeSkin(document.documentElement.dataset.skin);
    element.querySelectorAll("[data-news-skin]").forEach((button) => button.setAttribute("aria-pressed", String(button.dataset.newsSkin === active)));
  };

  element.addEventListener("click", async (event) => {
    const button = event.target.closest("button");
    if (!button) return;
    const { newsStep, newsAction, newsExample, newsSkin, newsData } = button.dataset;
    if (newsStep) { shown = (shown + Number(newsStep) + stories.length) % stories.length; showStory(); }
    else if (newsAction) handlers.action(newsAction);
    else if (newsExample) handlers.example(EXAMPLE_PROJECTS.find(({ id }) => id === newsExample));
    else if (newsSkin) handlers.skin(newsSkin);
    else if ("newsHide" in button.dataset) handlers.hide();
    else if (newsData) {
      button.disabled = true;
      try { await handlers.data(POPULAR_SERVICES.find(({ id }) => id === newsData)); }
      finally { button.disabled = false; }
    }
  });
  new MutationObserver(syncSkin).observe(document.documentElement, { attributes: true, attributeFilter: ["data-skin"] });
  globalThis.addEventListener("gismap:interface-language", () => element.querySelectorAll("time").forEach((time) => { time.textContent = shortDate(time.dateTime); }));
  showStory();
  syncSkin();
  host.append(element);

  let hadLayers = false;
  return {
    element,
    setEnabled(enabled) { element.hidden = !enabled; },
    // Open while the map is empty; one line once it has layers. In between, the reader's own choice stands.
    setHasLayers(hasLayers) {
      if (hasLayers === hadLayers) return;
      hadLayers = hasLayers;
      element.open = !hasLayers;
    },
  };
}
