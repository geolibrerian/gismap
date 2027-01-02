import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { EMBED_MODES, applyEmbedOptions, modeOffered, readEmbedOptions } from "../js/embed-options.js";
import { newsAvailable } from "../js/side-panel-news.js";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const off = (search) => { const root = { dataset: {} }; applyEmbedOptions({ search, root }); return root.dataset.modesOff; };

test("without the parameters everything is offered", () => {
  for (const search of ["", "?embed=1", "?layer=https://example.org/a.geojson"]) {
    assert.deepEqual(readEmbedOptions(search), { news: true, modes: [...EMBED_MODES], unknown: [] });
    assert.equal(off(search), undefined);
  }
});

test("?news=0 turns the news off, and nothing else does", () => {
  assert.equal(newsAvailable({ search: "?news=0" }), false);
  assert.equal(newsAvailable({ search: "?news=1" }), true);
  assert.equal(newsAvailable({ search: "?modes=briefing" }), true);
});

test("?modes= offers only the modes it names", () => {
  assert.deepEqual(readEmbedOptions("?modes=tours,Briefing").modes, ["briefing", "tours"]);
  assert.deepEqual(readEmbedOptions("?modes=briefing&modes=tours").modes, ["briefing", "tours"]);
  assert.equal(modeOffered("cinematic", "?modes=briefing"), false);
  assert.deepEqual(readEmbedOptions("?modes=tasks"), { news: true, modes: ["notes"], unknown: [] });
  assert.equal(modeOffered("tasks", "?modes=notes"), true, "?workflow=tasks goes with notes");
  assert.equal(modeOffered("tasks", "?modes=briefing"), false);
  assert.equal(off("?modes=briefing"), "tours cinematic notes field classic");
  for (const search of ["?modes=none", "?modes="]) assert.equal(off(search), EMBED_MODES.join(" "));
});

test("a name that is not a mode is ignored and reported", (t) => {
  const warn = t.mock.method(console, "warn", () => {});
  assert.deepEqual(readEmbedOptions("?modes=briefing,slides"), { news: true, modes: ["briefing"], unknown: ["slides"] });
  off("?modes=briefing,slides");
  assert.match(warn.mock.calls[0].arguments[0], /slides/);
});

test("every mode has its controls in the stylesheet, and every item in the Modes menu belongs to a mode", () => {
  const css = read("css/fieldwork.css");
  for (const mode of EMBED_MODES) assert.ok(css.includes(`:root[data-modes-off~="${mode}"]`), mode);
  const rules = css.slice(css.indexOf("/* Modes this address does not offer"));
  const menu = read("index.html").match(/desktop-workflows-menu"[\s\S]*?menu:modes\.panels/)[0];
  for (const [, name, value] of menu.matchAll(/(data-mobile-workflow|data-action)="([^"]+)"/g)) {
    if (["map", "map-presentation", "classic-mode-toggle"].includes(value)) continue;
    assert.ok(rules.includes(`[${name}="${value}"]`), value);
  }
  assert.doesNotMatch(rules, /data-mobile-workflow="map"/, "the way back to the map stays");
});
