import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { icon, hasIcon } from "../js/dashboard/icons.js";
import { createMapHost } from "../js/dashboard/studio.js";
import { createWidgetRegistry } from "../js/dashboard/widgets.js";

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), "utf8");

test("every built-in widget has a line icon", () => {
  for (const { type } of createWidgetRegistry().list()) assert.ok(hasIcon(type), type);
  assert.equal(icon("constructor"), "");
});

test("the studio asks only for icons that exist", async () => {
  const sources = await Promise.all(["studio.js", "renderer.js", "widgets/table.js", "widgets/story.js"].map((file) => read(`js/dashboard/${file}`)));
  const names = sources.flatMap((source) => [...source.matchAll(/\bicon\("([\w-]+)"\)/g)].map((match) => match[1]));
  assert.ok(names.length > 15);
  for (const name of names) assert.ok(hasIcon(name), name);
});

test("the toolbar doesn't share a class with the bar chart, and hidden wins over display", async () => {
  const [studio, chart, css] = await Promise.all([read("js/dashboard/studio.js"), read("js/dashboard/widgets/chart.js"), read("css/dashboard.css")]);
  assert.match(chart, /class="dash-bar\$/);
  assert.doesNotMatch(studio, /class="dash-bar[ "]/);
  assert.match(css, /\.dash-studio \[hidden\] \{ display: none !important; \}/);
});

test("the start screen carries the application's logo and name, and a picture of the current map", async () => {
  const studio = await read("js/dashboard/studio.js");
  assert.match(studio, /querySelector\("img\[data-brand-logo\]"\)/, "a renamed installation keeps its own logo");
  assert.match(studio, /class="dash-top__brand" data-exit/);
  assert.match(studio, /<img data-map-shot/);
  assert.match(studio, /<image data-map-shot/);
  assert.match(studio, /subscribe\?\.\("map:ready"/, "opened before the map is drawn, the picture still comes");
  // Everything the start screen offers is handled.
  for (const [, action] of studio.matchAll(/data-start="([\w-]+)"/g)) assert.match(studio, new RegExp(`start === "${action}"`), action);
});

test("leaving puts the map back even while the editor holding it is out of the document", () => {
  const before = globalThis.requestAnimationFrame;
  globalThis.requestAnimationFrame = () => {};
  try {
    const moves = [];
    const home = { insertBefore: (node, next) => moves.push([node, next]) };
    const map = { parentElement: home, nextSibling: "next" };
    let inDocument = true;
    const host = createMapHost({ querySelector: () => (inDocument ? map : null) }, {});
    const widget = { append: (node) => { node.parentElement = widget; } };
    host.attach(widget);
    inDocument = false; // "Your dashboards" replaced the editor's grid.
    host.detach();
    assert.deepEqual(moves, [[map, "next"]]);
  } finally { globalThis.requestAnimationFrame = before; }
});
