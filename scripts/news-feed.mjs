// The news on the public site: the list on /discover/news/, the three newest on
// /discover/, and an RSS file for each language. All of it comes from STORIES and
// UPDATES in js/side-panel-news.js, the lists behind "What's new" in the app, and
// its translations from locales/<lang>/news.json, so news is written once.
//
// scripts/apply-site-chrome.mjs puts the lists into the two English pages, between
// <!-- news --> and <!-- /news -->. scripts/build-examples.mjs translates them and
// writes the RSS files.
import { STORIES, UPDATES } from "../js/side-panel-news.js";

export const NEWS_PAGE = "/discover/news/";
const SITE = "https://gismap.online";

const esc = (value = "") => String(value).replace(/[&<>"]/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[char]);

// Where to read about something only the app's own menus can open. Others open the map.
const PAGES = {
  languages: ["/guides/languages/", "Read the guide"],
  autosave: ["/discover/save-share/", "How to save and share"],
  geopdf: ["/guides/print-share/", "Read the guide"],
  "field-map": ["/field/", "Open Field Mode"],
};

function link({ id, go, label }) {
  if (PAGES[id]) return PAGES[id];
  if (go.example) return [`/?example=${go.example}`, label];
  if (go.href) return [/^https:/.test(go.href) ? go.href : `/${go.href}`, label];
  return ["/", "Open the map"];
}

/**
 * Every story and release, newest first: [{ id, date, kicker, title, text, href, label }].
 * News told both ways is listed once, with the story's fuller words. `pack` is a
 * locales/<lang>/news.json; without it the words are English. `label` is always English.
 */
export function newsItems(pack = {}) {
  const releases = UPDATES.map((update) => ({ ...update, story: STORIES.find(({ id }) => id === update.id) }));
  const others = STORIES.filter(({ id }) => !UPDATES.some((update) => update.id === id)).map((story) => ({ ...story, story }));
  return [...releases, ...others].map(({ id, date, story, ...update }) => {
    const words = story ? { ...story, ...pack.stories?.[id] } : { ...update, ...pack.updates?.[id] };
    const [href, label] = link({ id, go: update.go, label: story?.label });
    return { id, date, kicker: words.kicker ?? "", title: words.title, text: words.text, href, label };
  }).sort((a, b) => b.date.localeCompare(a.date));
}

// Written out, not left to Intl: its wording can differ between versions of Node, and
// the pages are committed and compared with a fresh build.
const MONTHS = {
  en: "January February March April May June July August September October November December".split(" "),
  es: "enero febrero marzo abril mayo junio julio agosto septiembre octubre noviembre diciembre".split(" "),
  "pt-BR": "janeiro fevereiro março abril maio junho julho agosto setembro outubro novembro dezembro".split(" "),
  fr: "janvier février mars avril mai juin juillet août septembre octobre novembre décembre".split(" "),
};

/** "January 1, 2027", in the page's language. */
function longDate(date, lang) {
  const [year, month, day] = date.split("-").map(Number);
  const name = MONTHS[lang][month - 1];
  if (lang === "en") return `${name} ${day}, ${year}`;
  if (lang === "fr") return `${day === 1 ? "1er" : day} ${name} ${year}`;
  return `${day} de ${name} de ${year}`;
}

/** A card's first line. A catalog numbers the date's tag only when there are words beside it. */
function dateAndTopic({ date, kicker }, lang, open = kicker ? "<1>" : "", close = kicker ? "</1>" : "") {
  return `${open}${longDate(date, lang)}${close}${kicker ? ` · ${esc(kicker)}` : ""}`;
}

const card = (item, anchor) => `<article class="card"${anchor ? ` id="${item.id}"` : ""}><span class="eyebrow">${dateAndTopic(item, "en", `<time datetime="${item.date}">`, "</time>")}</span><h3>${esc(item.title)}</h3><p>${esc(item.text)}</p><a href="${esc(item.href)}">${esc(item.label)} →</a></article>`;

/** An English page (root links) with its news list filled in; a page without one is unchanged. */
export function fillNews(path, html) {
  const all = path === NEWS_PAGE;
  const cards = newsItems().slice(0, all ? undefined : 3).map((item) => card(item, all)).join("");
  return html.replace(/(<!-- news -->)[\s\S]*?(<!-- \/news -->)/, (_, open, close) => open + cards + close);
}

/** The lists' words as scripts/discover-locales holds them: { English: translation }. */
export function newsCatalog(lang, pack) {
  const translated = new Map(newsItems(pack).map((item) => [item.id, item]));
  return Object.fromEntries(newsItems().flatMap((item) => {
    const to = translated.get(item.id);
    return [[dateAndTopic(item, "en"), dateAndTopic(to, lang)], [esc(item.title), esc(to.title)], [esc(item.text), esc(to.text)]];
  }));
}

/** The RSS file beside a News page. `html` is that page, for its title and description. */
export function newsRss({ html, path, lang, pack }) {
  const title = html.match(/<title>([^<]*)<\/title>/)[1];
  const description = html.match(/<meta name="description" content="([^"]*)">/)[1];
  const items = newsItems(pack);
  const day = (date) => new Date(`${date}T12:00:00Z`).toUTCString();
  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom"><channel>
<title>${title}</title>
<link>${SITE}${path}</link>
<description>${description}</description>
<language>${lang}</language>
<lastBuildDate>${day(items[0].date)}</lastBuildDate>
<atom:link href="${SITE}${path}feed.xml" rel="self" type="application/rss+xml"/>
${items.map(({ id, date, kicker, title, text }) => `<item><title>${esc(title)}</title><link>${SITE}${path}#${id}</link><guid>${SITE}${path}#${id}</guid><pubDate>${day(date)}</pubDate>${kicker ? `<category>${esc(kicker)}</category>` : ""}<description>${esc(text)}</description></item>`).join("\n")}
</channel></rss>
`;
}
