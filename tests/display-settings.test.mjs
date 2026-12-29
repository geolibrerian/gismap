// Display settings is a set of tabs whose rows depend on each other, and the
// Map menu's engine note is a tooltip.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), "utf8");
const [ui, html, css, appCss] = await Promise.all([read("js/ui.js"), read("index.html"), read("css/fieldwork.css"), read("css/app.css")]);
const dialog = ui.slice(ui.indexOf('<div class="display-settings">'), ui.indexOf('t("settings:display.save"'));

test("every tab has its pane, and every setting saved is in one of them", () => {
  const names = (kind) => [...dialog.matchAll(new RegExp(`data-studio-${kind}="(\\w+)"`, "g"))].map((match) => match[1]);
  assert.deepEqual(names("tab"), ["general", "map", "panels", "clicks"]);
  assert.deepEqual(names("pane"), names("tab"));
  for (const id of ["appearance", "interface-language", "side-panel-news-enabled", "map-engine", "default-basemap", "apply-default-basemap", "dark-basemap-enabled", "navigation-layout", "insight-position", "table-position", "readout-position", "insight-dismiss-enabled", "insight-dismiss-miles", "click-marker-enabled", "highlight-enabled", "highlight-style", "highlight-color"]) {
    assert.equal(dialog.split(`id="${id}"`).length, 2, id);
  }
});

test("a row that waits for another names a checkbox in the dialog", () => {
  const needs = [...dialog.matchAll(/data-needs="([\w-]+)"/g)].map((match) => match[1]);
  assert.deepEqual(needs, ["insight-dismiss-enabled", "highlight-enabled"]);
  for (const id of needs) assert.match(dialog, new RegExp(`id="${id}" type="checkbox"`));
});

test("Save stays in view: only the settings scroll, in the window and in the right panel", () => {
  assert.match(appCss, /\n\.dialog__shell \{ display: grid; grid-template-rows: auto minmax\(0, 1fr\) auto; max-height:/, "Every dialog scrolls its content, not itself.");
  assert.match(css, /\.app-dialog--docked:has\(\.display-settings\) \.dialog__shell \{ grid-template-rows: minmax\(0, 1fr\) auto; \}/);
});

test("the crosshair, which only the ArcGIS engine draws, keeps its saved value where it isn't offered", () => {
  assert.match(ui, /#click-marker-enabled"\)\?\.checked \?\? base\.clickMarkerEnabled/);
});

test("the Map engine note is a tooltip, not text in the menu", () => {
  assert.match(html, /<select data-engine-picker title="[^"]*KML services[^"]*" data-i18n-title="menu:map\.mapEngineTitle">/);
  assert.doesNotMatch(html + ui, /data-engine-hint/);
});
