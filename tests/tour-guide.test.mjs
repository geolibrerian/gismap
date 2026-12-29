import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { searchGuide } from "../js/app-guide.js";
import { BASEMAP_IDS } from "../js/basemap-catalog.js";
import { TOUR_EXAMPLE, TOUR_LINK_START, TOUR_REQUEST_PLACEHOLDER, TOUR_STEPS, assistantTourRequest, tourGuideMarkup, tourPrompt } from "../js/tour-guide.js";
import { decodeEmbeddedTour } from "../js/tour-share.js";

const ui = await readFile(new URL("../js/ui.js", import.meta.url), "utf8");
const basemaps = new Set(BASEMAP_IDS);

test("every control the steps name is in the app", () => {
  const names = TOUR_STEPS.flatMap((step) => [...step.matchAll(/\*\*(.+?)\*\*/g)].map((match) => match[1]));
  assert.ok(names.length >= 7);
  for (const name of names) assert.ok(new RegExp(`[>"]${name.replace("&", "(?:&|&amp;)")}[ "<]`).test(ui), `"${name}" is not in ui.js`);
});

test("a link written the way the prompt says opens as the tour in its example", () => {
  const prompt = tourPrompt("Three towers");
  const json = prompt.split("\n").find((line) => line.startsWith("{"));
  assert.ok(prompt.includes(`\n${TOUR_LINK_START}\n`));
  const link = new URL(TOUR_LINK_START + encodeURIComponent(json));
  assert.ok(link.href.length < 8192);
  const tour = decodeEmbeddedTour(link.hash.slice("#tour=".length), basemaps);
  assert.equal(tour.title, TOUR_EXAMPLE.title);
  assert.equal(tour.playbackMode, "auto");
  assert.deepEqual(tour.chapters.map(({ title, body }) => [title, body]), TOUR_EXAMPLE.stops.map(({ name, caption }) => [name, caption]), "Names and captions fit uncut.");
  assert.deepEqual(tour.chapters[0].viewState, { center: [-122.40583, 37.80238], zoom: 17, tilt: 55, heading: 200 });
});

test("the limits in the prompt are the ones the link reader applies", () => {
  const prompt = tourPrompt();
  const open = (stops) => decodeEmbeddedTour(`json:${encodeURIComponent(JSON.stringify({ stops }))}`, basemaps);
  const stop = { name: "A", lat: 1, lon: 2 };
  assert.match(prompt, /1 to 50 stops/);
  assert.equal(open(Array(50).fill(stop)).chapters.length, 50);
  assert.throws(() => open(Array(51).fill(stop)));
  assert.match(prompt, /at most 80 characters/);
  assert.equal(open([{ ...stop, caption: "x".repeat(90) }]).chapters[0].body.length, 80);
  assert.match(prompt, /Every stop needs name, lat and lon/);
  assert.throws(() => open([{ name: "A" }]));
  assert.match(prompt, /seconds: 1 to 120/);
  assert.throws(() => open([{ ...stop, seconds: 121 }]));
  assert.ok(basemaps.has(prompt.match(/basemap is optional: "([^"]+)"/)[1]));
});

test("the request goes into the prompt, or a blank to fill in does", () => {
  assert.match(tourPrompt("  Kyoto in three days "), /The tour: Kyoto in three days\n/);
  assert.ok(tourPrompt(" ").includes(`The tour: ${TOUR_REQUEST_PLACEHOLDER}`));
  assert.equal(assistantTourRequest(" Kyoto "), "Make a guided tour: Kyoto");
  const markup = tourGuideMarkup({ request: "</textarea><img src=x>" });
  assert.doesNotMatch(markup, /<img/);
  assert.doesNotMatch(markup, /data-tour-guide open/);
  assert.match(tourGuideMarkup({ open: true }), /data-tour-guide open/);
});

test("the Map assistant can say how to make a tour", () => {
  const [first] = searchGuide("how do I make a guided tour with chapters?");
  assert.match(first.where, /Tours mode/);
  assert.match(first.what, /Add chapter.*Save chapter.*Present.*Share & export/);
  // The steps must not outrank the entries for everyday questions.
  for (const question of ["how do I share my map as a link", "save my project", "rename the map title"]) assert.doesNotMatch(searchGuide(question)[0].where, /Tours mode/, question);
});
