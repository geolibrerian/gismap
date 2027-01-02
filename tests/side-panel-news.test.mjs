import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import test from "node:test";
import { DATA_PICKS, STORIES, UPDATES, newsAvailable, newsFor, opensFromLink } from "../js/side-panel-news.js";
import { STORY_ART } from "../js/side-panel-news-art.js";
import { POPULAR_SERVICES } from "../js/catalog.js";
import { EXAMPLE_PROJECTS } from "../js/example-projects.js";
import { INTERFACE_SKINS } from "../js/skin-catalog.js";
import { availableLocales } from "../js/i18n/index.js";
import { MARKER_SYMBOLS } from "../js/renderer-spec.js";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const ui = read("js/ui.js");
const css = read("css/fieldwork.css");

test("every news item leads somewhere that exists", () => {
  for (const { title, go } of [...STORIES, ...UPDATES]) {
    assert.equal(Object.keys(go).length, 1, title);
    if (go.example) assert.ok(EXAMPLE_PROJECTS.some(({ id }) => id === go.example), `${title}: ${go.example}`);
    if (go.action) assert.ok(ui.includes(`case "${go.action}"`), `${title}: ${go.action}`);
    if (go.href && !go.href.startsWith("https://")) assert.ok(existsSync(new URL(`../${go.href}index.html`, import.meta.url)), `${title}: ${go.href}`);
  }
  for (const { id, symbol } of DATA_PICKS) {
    assert.ok(POPULAR_SERVICES.some((service) => service.id === id), id);
    assert.ok(existsSync(new URL(`../assets/symbols/${symbol}.svg`, import.meta.url)), symbol);
  }
});

test("each story has its drawing, and the drawings use the app's own marker pictures", () => {
  for (const { art, title } of STORIES) assert.match(STORY_ART[art](), /^<svg [\s\S]*<\/svg>$/, title);
  for (const [, name] of STORY_ART.vehicles().matchAll(/symbols\/(\w+)\.svg/g)) assert.ok(MARKER_SYMBOLS[name].motion, `${name} moves, as the story says`);
});

test("the new skins story counts them right", () => {
  const added = INTERFACE_SKINS.filter(({ region }) => region).length;
  assert.ok(STORIES.find(({ id }) => id === "new-skins").text.startsWith(`${added} new skins`));
  assert.ok(UPDATES.some(({ title }) => title === `${added} new skins`));
  for (const [, id] of STORY_ART.skins().matchAll(/skin-card--([\w-]+)/g)) assert.ok(INTERFACE_SKINS.some((skin) => skin.id === id), id);
});

test("the news on saving and glass panels opens what it describes", () => {
  assert.match(ui, /case "display-panels":\s+this\.#displaySettingsDialog\("panels"\)/);
  assert.match(ui, /initializeStudioTabs\(settings, \{ id: "display-settings", initial: tab \}\)/);
  assert.match(ui, /data-studio-pane="panels">(?:(?!<\/section>)[\s\S])*id="panel-transparency"/);
  for (const action of ["project-select", "display-panels"]) {
    assert.ok(STORIES.some(({ go }) => go.action === action), action);
    assert.ok(UPDATES.some(({ go }) => go.action === action), action);
  }
});

test("the news on languages opens the tab with the language menu, and greets in each language", () => {
  for (const list of [STORIES, UPDATES]) assert.equal(list.find(({ id }) => id === "languages").go.action, "tools-display");
  assert.match(ui, /case "tools-display":\s+this\.#displaySettingsDialog\(\)/);
  assert.match(ui, /#displaySettingsDialog\(tab = "general"\)/);
  assert.match(ui, /data-studio-pane="general">(?:(?!<\/section>)[\s\S])*id="interface-language"/);
  assert.equal(STORY_ART.languages().match(/class="bubble-text"/g).length, availableLocales().length);
});

test("a dated story leads while it lasts, then drops out", () => {
  const during = newsFor(new Date(2027, 0, 6, 23, 59)).stories;
  assert.deepEqual(during.slice(0, 5).map(({ id }) => id), ["languages", "autosave", "glass-panels", "new-skins", "christmas-trees"]);
  assert.equal(during.length, STORIES.length);
  assert.ok(!newsFor(new Date(2027, 0, 7)).stories.some(({ id }) => id === "christmas-trees"));
});

test("the choice changes from day to day, always offers the house skin, and never shows future news", () => {
  const [first, second] = [new Date(2027, 1, 1), new Date(2027, 1, 2)].map(newsFor);
  assert.notDeepEqual(first.stories, second.stories);
  assert.notDeepEqual(first.data, second.data);
  for (let day = 1; day <= 28; day += 1) {
    const { skins, data } = newsFor(new Date(2027, 1, day));
    assert.equal(new Set(skins.map(({ id }) => id)).size, 4);
    assert.equal(skins.at(-1).id, "gismap");
    assert.ok(skins.slice(1, 3).every(({ region }) => region), "two of the place and subject skins each day");
    assert.ok(data.length === 3 && data.every(({ service }) => service));
  }
  assert.deepEqual(newsFor(new Date(2026, 0, 1)).updates, []);
  assert.deepEqual(UPDATES.map(({ date }) => date), UPDATES.map(({ date }) => date).sort().reverse(), "newest first");
});

test("an installation under its own name never shows GISMap Online's news", () => {
  assert.equal(newsAvailable(), true);
  globalThis.GISMAP_INSTALLATION = { applicationName: "County Maps" };
  try { assert.equal(newsAvailable(), false); } finally { delete globalThis.GISMAP_INSTALLATION; }
});

test("Display settings turns the news off and on, and the choice is saved", () => {
  assert.match(ui, /id="side-panel-news-enabled" type="checkbox"/);
  assert.match(ui, /sidePanelNewsEnabled: saved\.sidePanelNewsEnabled !== false/);
  assert.match(ui, /insightDismissEnabled: true, insightDismissMiles: 75[^}]*sidePanelNewsEnabled: true \}/, "on when settings can't be read");
  assert.match(ui, /sidePanelNewsEnabled: this\.dialog\.querySelector\("#side-panel-news-enabled"\)\?\.checked/);
  assert.match(ui, /this\.sidePanelNews\?\.setEnabled\(settings\.sidePanelNewsEnabled !== false\)/);
});

test("news stays out of phones, embeds, shared tours and the other modes", () => {
  assert.match(css, /^\.side-news \{ display: none; \}/m);
  const shown = css.match(/^(.*\.side-news:not\(\[hidden\]\)) \{ display: block; \}/m)?.[1] || "";
  for (const part of ["body.fieldwork-desktop", ":not(.shared-embed, .shared-tour-only)", '[data-presentation="standard"]', '[data-workspace="layers"]']) assert.ok(shown.includes(part), part);
});

test("a page opened from a link starts with the news folded", () => {
  assert.equal(opensFromLink({ hash: "", search: "" }), false);
  assert.equal(opensFromLink({ hash: "", search: "?lang=es&engine=arcgis" }), false);
  for (const address of [{ hash: "#map=abc" }, { hash: "#tour=abc" }, { search: "?layer=https://example.com" }, { search: "?briefingExample=historical-quakes" }]) assert.equal(opensFromLink(address), true);
});
