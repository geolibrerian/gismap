import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), "utf8");
const [css, ui, html] = await Promise.all(["css/app.css", "js/ui.js", "index.html"].map(read));

test("the clicked features scroll sideways only", () => {
  assert.match(css, /\n\.insight-tabs \{[^}]*overflow: auto hidden;/);
  assert.doesNotMatch(css, /\.insight-tabs \{[^}]*overflow-x:/, "overflow-x alone lets the browser add an up and down slider");
});

test("on phones the panel's edge has no grip that looks like a slider", () => {
  assert.match(css, /@media \(max-width: 640px\)[\s\S]*\n  \.insights-resizer::after \{ content: none; \}/);
});

test("Map Insight is see-through with a blur, and solid when docked or when the reader asks", () => {
  assert.match(css, /:root \{ --glass: color-mix\([^}]*transparent\); \}/);
  assert.match(css, /body #insights-overlay \{ background-color: var\(--glass\);[^}]*backdrop-filter: blur\(/);
  assert.match(css, /\[data-insights-position\^="dock-"\] #insights-overlay \{ background-color: var\(--surface\);[^}]*backdrop-filter: none/);
  assert.match(css, /prefers-reduced-transparency: reduce/);
});

test("on phones the attributes scroll up and down with no slider, and fade while there is more", () => {
  assert.match(css, /#insights-content \.insight-panel \{[^}]*overflow: hidden auto;[^}]*scrollbar-width: none;[^}]*mask-image: linear-gradient/);
  assert.match(css, /:is\(#insights-content \.insight-panel, \.insight-tabs\)::-webkit-scrollbar \{ display: none; \}/);
});

test("on phones Map Insight is only as tall as its contents", () => {
  assert.match(css, /inset: 0 auto auto 0;[^}]*max-height: calc\(100% - var\(--insights-bottom\)\)/);
});

test("the feature actions keep their names when a narrow window shows only icons", () => {
  assert.match(css, /@container insight \(max-width: 300px\)[\s\S]*\.insight-note-actions > button > span \{ display:none; \}/);
  assert.match(ui, /aria-label="\$\{label\}" title="\$\{label\}"/);
  for (const label of ["Zoom to feature", "Add a field observation", "Add a Map Note"]) assert.ok(ui.includes(`"${label}"`), label);
  assert.match(html, /id="insights-overlay"[^>]*aria-label="Map insight"/);
});
