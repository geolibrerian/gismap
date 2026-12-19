import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { POLICY_PAGES } from "../scripts/policy-pages.mjs";

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), "utf8");

test("privacy, terms and support pages are published and linked from English page footers", async () => {
  assert.deepEqual(POLICY_PAGES.map((page) => page.path), ["/privacy/", "/terms/", "/support/"]);
  const footer = (await read("guides/index.html")).split("<footer")[1];
  const about = await read("discover/about/index.html");
  for (const { path } of POLICY_PAGES) {
    assert.ok(footer.includes(`href="..${path}"`), `guides footer lacks ${path}`);
    assert.ok(about.includes(`href="../..${path}"`), `About lacks ${path}`);
  }
});

// The directory listing rules ask for each of these in a privacy policy.
test("the privacy policy covers collection, use, recipients, retention and choices", async () => {
  const html = await read("privacy/index.html");
  for (const id of ["collect", "browser", "others", "use", "retention", "choices"]) assert.ok(html.includes(`<h2 id="${id}">`), `missing ${id}`);
  for (const term of ["mcp.gismap.online", "Cloudflare Web Analytics", "Last updated"]) assert.ok(html.includes(term), `missing ${term}`);
});
