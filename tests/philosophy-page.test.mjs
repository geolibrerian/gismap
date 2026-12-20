import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { PHILOSOPHY_SECTIONS } from "../scripts/philosophy-page.mjs";

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), "utf8");

test("the philosophy page lists every section, is linked from Discover and About, and is in the sitemap", async () => {
  const html = await read("philosophy/index.html");
  for (const [id] of PHILOSOPHY_SECTIONS) {
    assert.ok(html.includes(`<h2 id="${id}">`), `missing ${id}`);
    assert.ok(html.includes(`href="#${id}"`), `${id} is not in the page's contents`);
  }
  assert.ok((await read("discover/index.html")).includes('href="../philosophy/"'));
  assert.ok((await read("discover/about/index.html")).includes('href="../../philosophy/"'));
  assert.ok((await read("sitemap.xml")).includes("<loc>https://gismap.online/philosophy/</loc>"));
});
