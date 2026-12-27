import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), "utf8");
const [css, fieldwork, ui, html] = await Promise.all(["css/app.css", "css/fieldwork.css", "js/ui.js", "index.html"].map(read));

test("what is drawn inside a dialog scrolls with it", () => {
  assert.match(css, /\.dialog__content \{[^}]*position: relative/);
  assert.match(css, /\.skin-mini \{[^}]*position:relative/);
});

test("an unused presentation dashboard takes no room in a sheet", () => {
  assert.match(css, /#presentation-dashboard\[hidden\] \{ display: none; \}/);
});

test("a phone sheet opens with focus on its title, not its drag handle", () => {
  assert.match(html, /<h2 id="dialog-title" tabindex="-1">/);
  assert.match(ui, /this\.dialog\.show\(\);[^}]*#dialog-title"\)\.focus\(\{ preventScroll: true \}\)/);
});

test("on a phone the table and a sheet never cover each other", () => {
  assert.match(fieldwork, /body\.table-open\.table-front \.utility-panel,[\s\S]{0,220}visibility: hidden/);
  assert.match(ui, /#showTableInFront\(\) \{\s+if \(!this\.mobileMedia\.matches\) return;/);
  assert.match(ui, /if \(!collapsed\) document\.body\.classList\.remove\("table-front"\)/);
});
