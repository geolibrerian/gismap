import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { INTERFACE_SKINS, SKIN_GROUPS, applyInterfaceSkin, followSkinSuggestions, skinGalleryMarkup, skinOptionsMarkup, skinsForMap } from "../js/skin-catalog.js";
import { PLACE_SKINS, SKIN_REGIONS, regionAt, skinsForPlace } from "../js/place-skins.js";
import { DATA_SKINS, layerSubject, serviceName, skinsForLayers } from "../js/data-skins.js";
import { EventBus } from "../js/events.js";
import { PRINT_PALETTES } from "../js/pdf-document.js";
import { contrast, luminance, mix } from "../js/basemap-themes.js";

const read = (path) => fs.readFileSync(new URL(path, import.meta.url), "utf8");
const css = read("../css/place-data-skins.css");
const block = (selector) => css.split("\n").find((line) => line.startsWith(`${selector} {`)) || "";
const colors = (text) => Object.fromEntries([...text.matchAll(/--([\w-]+):(#[0-9a-f]{6});/g)].map(([, name, value]) => [name, value]));
const BANDED = [...PLACE_SKINS, ...DATA_SKINS];
const ids = (camera) => skinsForPlace(camera).map(({ id }) => id);

test("there are four skins for each continent and one for Antarctica", () => {
  const counts = Object.fromEntries(SKIN_REGIONS.map(({ id }) => [id, PLACE_SKINS.filter(({ region }) => region === id).length]));
  assert.deepEqual(counts, { africa: 4, asia: 4, europe: 4, "north-america": 4, oceania: 4, "south-america": 4, antarctica: 1 });
  assert.equal(new Set(INTERFACE_SKINS.map(({ id }) => id)).size, INTERFACE_SKINS.length, "ids are unique");
  assert.equal(new Set(INTERFACE_SKINS.map(({ label }) => label.toLowerCase())).size, INTERFACE_SKINS.length, "names are unique: the assistant finds skins by name");
  assert.deepEqual(SKIN_GROUPS.flatMap(({ skins }) => skins.map(({ id }) => id)).sort(), INTERFACE_SKINS.map(({ id }) => id).sort(), "every skin is in one group");
});

test("each place and data skin has both tones, a band, a preview card and print colours", () => {
  for (const { id, tone } of BANDED) {
    const other = tone === "dark" ? "light" : "dark";
    const native = block(`:root[data-skin="${id}"]`);
    assert.match(native, new RegExp(`color-scheme:${tone};`), `${id}: native tone`);
    assert.match(native, new RegExp(`--skin-band:var\\(--band-${id}\\)`), `${id}: header band`);
    assert.match(css, new RegExp(`^  --band-${id}: url\\("data:image/svg\\+xml,`, "m"), `${id}: band drawing`);
    assert.match(block(`:root[data-skin="${id}"][data-theme="${other}"]`), new RegExp(`color-scheme:${other};`), `${id}: ${other} rendering`);
    assert.match(block(`.skin-card--${id}`), /--preview-paper:/, `${id}: preview card`);
    assert.deepEqual(Object.keys(PRINT_PALETTES[id] || {}).sort(), ["accent", "band", "brand", "edge", "frame", "soft"], `${id}: print colours`);
    assert.ok(contrast(PRINT_PALETTES[id].accent, "#ffffff") >= 4.5 && contrast(PRINT_PALETTES[id].brand, PRINT_PALETTES[id].band) >= 4.5, `${id}: reports are readable`);
  }
});

test("place and data skins keep text readable in light and dark", () => {
  const failures = [];
  for (const { id, tone } of BANDED) {
    for (const theme of ["light", "dark"]) {
      const p = colors(block(theme === tone ? `:root[data-skin="${id}"]` : `:root[data-skin="${id}"][data-theme="${theme}"]`));
      const name = `${id}/${theme}`;
      assert.equal(luminance(p.paper) < 0.2, theme === "dark", `${name}: paper matches the tone`);
      for (const text of ["ink", "muted", "green-2", "amber", "danger"]) {
        for (const surface of ["paper", "surface", "surface-2"]) if (contrast(p[text], p[surface]) < 4.5) failures.push(`${name}: ${text} on ${surface}`);
      }
      if (contrast(p.ink, mix(p.surface, p["green-2"], 0.16)) < 4.5) failures.push(`${name}: ink on a hovered row`);
      if (contrast("#ffffff", p.green) < 4.5) failures.push(`${name}: white on the main button`);
    }
  }
  assert.deepEqual(failures, []);
});

test("suggestions follow the map's center, the place first and then its continent", () => {
  const first = { erg: [2, 25], "indigo-market": [8.5, 12], "rift-valley": [36.8, -1.3], fynbos: [18.4, -33.9], celadon: [127, 37.5], monsoon: [77.2, 28.6], tilework: [69.2, 41.3], "rice-terrace": [106.8, -6.2], aegean: [25.4, 36.4], fjord: [10.7, 59.9], heathland: [-3.2, 56], alpenglow: [8, 46.5], redrock: [-111, 36.5], boreal: [-120, 60], tallgrass: [-98, 39], cenote: [-88.5, 20.7], outback: [133.9, -23.7], "barrier-reef": [145.8, -16.9], tussock: [170, -44], atoll: [-171.8, -13.8], altiplano: [-68.1, -16.5], canopy: [-60, -3], patagonia: [-72, -50], calcada: [-43.2, -22.9], "ice-shelf": [166.7, -77.8] };
  assert.deepEqual(Object.keys(first).sort(), PLACE_SKINS.map(({ id }) => id).sort(), "every skin is the first choice somewhere");
  for (const [id, center] of Object.entries(first)) {
    const [best, ...rest] = skinsForPlace({ center, zoom: 8 });
    assert.equal(best.id, id);
    assert.equal(best.reason, PLACE_SKINS.find((skin) => skin.id === id).place, `${id}: says why`);
    assert.ok(rest.length <= 2);
  }
  // Places no skin names get the nearest skins of their continent.
  assert.deepEqual(skinsForPlace({ center: [-74, 40.7], zoom: 9 })[0], { id: "boreal", reason: "North America" });
  assert.equal(ids({ center: [-122.3, 37.8], zoom: 11 }).length, 3);
  assert.deepEqual(ids({ center: [188.2, -13.8], zoom: 8 }), ids({ center: [-171.8, -13.8], zoom: 8 }), "a repeated world is the same place");
});

test("nothing is suggested at world zoom, at sea, or before the map is ready", () => {
  assert.deepEqual(ids({ center: [10, 46], zoom: 2 }), []);
  assert.deepEqual(ids({ center: [-35, 25], zoom: 6 }), []);
  for (const camera of [null, undefined, {}, { center: [10, 46] }, { center: ["x", 1], zoom: 6 }]) assert.deepEqual(ids(camera), []);
});

test("continents are told apart where they meet", () => {
  const places = { africa: [31.2, 30], asia: [55.3, 25.2], europe: [-21.9, 64.1], "north-america": [-79.5, 9], "south-america": [-74, 4.7], oceania: [144.8, 13.4], antarctica: [0, -75] };
  for (const [region, point] of Object.entries(places)) assert.equal(regionAt(point), region);
});

test("the gallery and the skin lists group skins, and open on the selected one", () => {
  const card = ({ id }, reason) => `<button data-id="${id}">${reason || ""}</button>`;
  const markup = skinGalleryMarkup({ selected: "fjord", camera: { center: [25.4, 36.4], zoom: 8 }, card });
  assert.match(markup, /^<div data-skin-suggestions><section class="skin-group skin-group--map"><h3>For this map<\/h3><div class="skin-picker"><button data-id="aegean">The Mediterranean/);
  assert.deepEqual([...markup.matchAll(/<details class="skin-group skin-group--([\w-]+)" name="skin-group" open>/g)].map(([, id]) => id), ["europe"], "one fold is open: the selected skin's");
  assert.doesNotMatch(skinGalleryMarkup({ selected: "gismap", camera: null, card }), /For this map/);
  for (const { id } of INTERFACE_SKINS) assert.ok(markup.includes(`data-id="${id}"`), id);
  assert.equal(skinOptionsMarkup("cenote").match(/<optgroup /g).length, SKIN_GROUPS.length);
  assert.match(skinOptionsMarkup("cenote"), /<option value="cenote" selected>/);
});

test("a header band belongs to place and data skins only, and stays off the map and controls", () => {
  const root = { dataset: {}, style: {} };
  const documentRef = { documentElement: root };
  applyInterfaceSkin("atoll", { documentRef });
  assert.equal(root.dataset.skinRegion, "oceania");
  applyInterfaceSkin("arboretum", { documentRef });
  assert.equal(root.dataset.skinRegion, "data");
  applyInterfaceSkin("highway", { documentRef });
  assert.equal("skinRegion" in root.dataset, false);
  assert.deepEqual([...css.matchAll(/^([^{}\n]+)\{[^}]*var\(--skin-band\)/gm)].map(([, selector]) => selector.trim()), [":root[data-skin-region] :is(.studio-header, .dialog__header)"]);
  assert.match(read("../index.html"), /css\/place-data-skins\.css\?v=\d+\.\d+\.\d+/);
});

test("a layer's subject is read from its title, its service, then its fields", () => {
  const titles = {
    arboretum: ["Oakland street trees", "Tree canopy cover", "Árboles urbanos"],
    "field-guide": ["Bird observations", "Critical habitat"],
    watershed: ["Rivers and streams", "Flood zones"],
    soundings: ["Monterey Bay bathymetry"],
    granite: ["Elevation contours", "Hillshade"],
    "core-sample": ["Arizona rock units by age"],
    seismograph: ["Earthquakes, past 30 days"],
    "fire-lookout": ["California fire perimeters by decade", "Current wildfire incidents"],
    isobar: ["Hurricane tracks", "Average rainfall"],
    almanac: ["Vineyards"],
    timetable: ["Salt Lake City bus stops"],
    tally: ["Census blocks (2020)", "Population density"],
  };
  assert.deepEqual(Object.keys(titles).sort(), DATA_SKINS.map(({ id }) => id).sort(), "every data skin can be suggested");
  for (const [id, list] of Object.entries(titles)) for (const title of list) assert.equal(layerSubject({ title }), id, title);
  for (const title of ["Tree Street parcels", "Fire Stations", "Wind farms", "Storm drains", "Salt Lake City boundary", "U.S. states", "My layer", "", undefined]) assert.equal(layerSubject({ title }), null, String(title));
  assert.equal(layerSubject(null), null);

  const service = "https://trees.example.com/arcgis/rest/services/USA_Wildfires_v1/FeatureServer/0";
  assert.equal(serviceName(service), "USA_Wildfires_v1");
  assert.equal(layerSubject({ title: "Layer 1", url: service }), "fire-lookout", "the service counts, never the host");
  assert.equal(layerSubject({ title: "Street trees", url: service }), "arboretum", "the title comes first");
  assert.equal(layerSubject({ title: "4.5 month", geometryType: "point", fields: [{ name: "mag" }, { name: "felt" }] }), "seismograph");
});

test("suggestions from data use visible layers only, the commonest subject first", () => {
  const trees = { title: "Street trees", visible: true };
  const fires = { title: "Fire perimeters", visible: true };
  assert.deepEqual(skinsForLayers([fires, trees, { ...trees }]), [{ id: "arboretum", reason: "Trees" }, { id: "fire-lookout", reason: "Wildfire" }]);
  assert.deepEqual(skinsForLayers([{ ...trees, visible: false }]), []);
  assert.deepEqual(skinsForLayers(undefined), []);
  // Neither the rows of a layer nor anything else it holds is looked at.
  const guarded = new Proxy(trees, { get: (target, key) => { assert.ok(["visible", "title", "url", "fields", "geometryType"].includes(key), String(key)); return target[key]; } });
  assert.equal(skinsForLayers([guarded])[0].id, "arboretum");
});

test("the map's subjects come before its place, and leave room for it", () => {
  const camera = { center: [25.4, 36.4], zoom: 8 };
  const layers = ["Street trees", "Fire perimeters", "Earthquakes", "Bus stops"].map((title) => ({ title, visible: true }));
  const chosen = (options) => skinsForMap(options).map(({ id }) => id);
  assert.deepEqual(chosen({ camera, layers }), ["arboretum", "fire-lookout", "aegean"]);
  assert.deepEqual(chosen({ camera: null, layers }), ["arboretum", "fire-lookout", "seismograph"]);
  assert.equal(chosen({ camera, layers: [] })[0], "aegean");
  assert.deepEqual(chosen({ camera: null, layers: [] }), []);
});

test("an open gallery follows a map that is still loading, and stops when closed", () => {
  const events = new EventBus();
  let layers = [];
  let writes = 0;
  const host = { cards: [], contains: () => false, querySelector: () => null, querySelectorAll: () => host.cards, set innerHTML(value) { writes += 1; this.cards = [...value.matchAll(/data-skin-id="([\w-]+)"/g)].map(([, skinId]) => ({ dataset: { skinId } })); } };
  let gallery = { querySelector: () => host };
  const previous = globalThis.document;
  globalThis.document = { activeElement: null };
  try {
    const stop = followSkinSuggestions({ events, find: () => gallery, options: () => ({ camera: null, layers, card: ({ id }) => `<button data-skin-id="${id}"></button>` }) });
    const shown = () => host.cards.map(({ dataset }) => dataset.skinId);
    layers = [{ title: "Street trees", visible: true }];
    events.publish("layer:added");
    assert.deepEqual(shown(), ["arboretum"]);
    events.publish("view:stationary");
    assert.equal(writes, 1, "nothing is redrawn while the suggestions are the same");
    layers = [{ title: "Street trees", visible: false }];
    events.publish("layer:changed");
    assert.deepEqual(shown(), []);
    gallery = null;
    layers = [{ title: "Bus stops", visible: true }];
    events.publish("layer:added");
    gallery = { querySelector: () => host };
    stop();
    events.publish("layer:added");
    assert.equal(writes, 2);
  } finally { globalThis.document = previous; }
});
