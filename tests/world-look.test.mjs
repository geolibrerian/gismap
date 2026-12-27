// World's look: the site's own style sheets and interface skins, for the panels and buttons only.
import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import { worldAddress } from "../js/engine-picker.js";
import { readWorldLink, sceneFromLink, writeWorldLink } from "../world-prototype/link.js";
import { DISPLAY_KEY, LOOK_KEY, saveLook, saveTone, savedColors, skinInAddress, startingSkin, toneOf } from "../world-prototype/look.js";

const read = (path) => fs.readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const html = read("world-prototype/index.html"), css = read("world-prototype/world.css");
const storageWith = (values = {}) => { const kept = new Map(Object.entries(values).map(([key, value]) => [key, JSON.stringify(value)])); return { getItem: (key) => kept.get(key) ?? null, setItem: (key, value) => kept.set(key, value) }; };
const kept = (storage, key) => JSON.parse(storage.getItem(key));
const broken = { getItem() { throw new Error("denied"); }, setItem() { throw new Error("denied"); } };

test("World wears the same style sheets as the map, by the same addresses", () => {
  const app = [...read("index.html").matchAll(/href="\.\/css\/((?:app|fieldwork|place-data-skins)\.css\?v=[^"]+)"/g)].map(([, name]) => name);
  assert.equal(app.length, 3);
  assert.deepEqual([...css.matchAll(/@import url\("\.\.\/css\/([^"]+)"\) layer\(site\)/g)].map(([, name]) => name), app);
  assert.doesNotMatch(css, /:root(\[data-skin[^\]]*\])? *\{[^}]*--(ink|paper|surface|green)\s*:/, "palettes belong to the site's style sheets");
});

test("every tool on the rail has its panel, and Share has one", () => {
  const panels = [...html.matchAll(/<details class="panel" id="([^"]+)"/g)].map(([, id]) => id), rail = html.slice(html.indexOf('id="rail"'), html.indexOf("</nav>"));
  assert.deepEqual([...[...rail.matchAll(/data-view="([^"]+)"/g)].map(([, id]) => id), "share"], panels);
  assert.match(html, /class="studio-share[^"]*" data-view="share"/);
  assert.equal([...html.matchAll(/data-skins/g)].length, 2, "wide windows and phones each have a skin button");
});

test("every element the scripts look up is on the page once", () => {
  const ids = [...html.matchAll(/\sid="([^"]+)"/g)].map(([, id]) => id);
  assert.equal(new Set(ids).size, ids.length);
  for (const [, id] of read("world-prototype/world.js").matchAll(/\$\("([^"]+)"\)/g)) assert.ok(ids.includes(id), id);
});

test("the address's skin comes first, then the one chosen in World, then the site's own", () => {
  const storage = storageWith({ [LOOK_KEY]: { skin: "fjord" } });
  assert.equal(startingSkin({ hash: "#at=1,2&skin=erg", storage }), "erg");
  assert.equal(startingSkin({ hash: "#at=1,2&skin=nonsense", storage }), "fjord");
  assert.equal(startingSkin({ hash: "#at=1,2", storage }), "fjord");
  for (const none of [storageWith(), storageWith({ [LOOK_KEY]: { skin: "gone" } }), broken, null]) assert.equal(startingSkin({ storage: none }), "gismap");
  assert.equal(skinInAddress(""), null);
});

test("saved accent colors are kept per skin, and bad ones are dropped", () => {
  const storage = storageWith();
  saveLook(storage, { skin: "erg", colors: { erg: { primary: "#112233", secondary: "red" }, nonsense: { primary: "#112233" }, fjord: { primary: "javascript:" } } });
  assert.equal(kept(storage, LOOK_KEY).skin, "erg");
  assert.deepEqual(savedColors(storage), { erg: { primary: "#112233" } });
  assert.deepEqual(savedColors(broken), {});
  assert.doesNotThrow(() => saveLook(broken, { skin: "erg" }));
});

test("light and dark are shared with the map, and its other settings are left alone", () => {
  const storage = storageWith({ [DISPLAY_KEY]: { appearance: "dark", tablePosition: "dock-left", skinAppearance: { erg: "dark" } } });
  assert.equal(toneOf("gismap", storage), "dark");
  assert.equal(toneOf("erg", storage), "dark");
  assert.equal(toneOf("fjord", storage), "dark", "a skin without a choice opens in its own tone");
  assert.equal(toneOf("tallgrass", storage), "light");
  saveTone(storage, "fjord", "light"); saveTone(storage, "gismap", "light");
  assert.deepEqual(kept(storage, DISPLAY_KEY), { appearance: "light", tablePosition: "dock-left", skinAppearance: { erg: "dark", fjord: "light" } });
  const system = storageWith({ [DISPLAY_KEY]: { appearance: "system" } });
  assert.equal(toneOf("gismap", system, true), "dark"); assert.equal(toneOf("gismap", system, false), "light");
  assert.equal(toneOf("gismap", broken), "light");
});

test("a skin travels in World's links, from the map, and in map links", async () => {
  const view = { lon: -122.4, lat: 37.8, distance: 1500, heading: 0, tilt: 60 };
  const link = writeWorldLink({ view, skin: "erg" });
  assert.equal(skinInAddress(link), "erg"); assert.equal(readWorldLink(link).view.lon, -122.4);
  assert.equal(skinInAddress(writeWorldLink({ view, skin: "gismap" })), null);
  const open = (skin) => worldAddress({ base: "https://gismap.online/world-prototype/", view: { center: [-122.4, 37.8], zoom: 12 }, skin });
  assert.equal(skinInAddress(new URL(await open("fjord")).hash), "fjord");
  for (const plain of ["gismap", undefined, ""]) assert.doesNotMatch(await open(plain), /skin/);
  assert.equal(sceneFromLink({ kind: "map-spec", spec: { skin: "fjord", layers: [] } }).skin, "fjord");
  assert.equal(sceneFromLink({ kind: "map", skin: "gismap", layers: [] }).skin, "");
});
