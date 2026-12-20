import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { POLICY_PAGES } from "../scripts/policy-pages.mjs";
import { REPORT_URL, SECURITY_TXT_EXPIRES, TRUST_SECTIONS } from "../scripts/trust-page.mjs";

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), "utf8");

test("trust, privacy, terms and support pages are published and linked from English page footers", async () => {
  assert.deepEqual(POLICY_PAGES.map((page) => page.path), ["/trust/", "/privacy/", "/terms/", "/support/"]);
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

test("the Trust Center covers each topic, and its links to other policy sections resolve", async () => {
  const html = await read("trust/index.html");
  assert.deepEqual(TRUST_SECTIONS.map(([id]) => id), ["privacy", "processing", "mcp", "authentication", "status", "report", "source"]);
  for (const [id] of TRUST_SECTIONS) {
    assert.ok(html.includes(`<h2 id="${id}">`), `missing ${id}`);
    assert.ok(html.includes(`href="#${id}"`), `${id} is not in the page's contents`);
  }
  const anchors = [...html.matchAll(/href="\.\.\/(privacy|terms)\/#([a-z-]+)"/g)];
  assert.ok(anchors.length >= 5);
  for (const [, page, id] of anchors) assert.ok((await read(`${page}/index.html`)).includes(`id="${id}"`), `/${page}/#${id} does not exist`);
});

test("security.txt has the fields RFC 9116 requires and points to the private report form", async () => {
  const text = await read(".well-known/security.txt");
  assert.ok(text.includes(`Contact: ${REPORT_URL}\n`));
  assert.equal(text.match(/^Expires: /gm)?.length, 1);
  assert.ok(text.includes(`Expires: ${SECURITY_TXT_EXPIRES}\n`));
  assert.ok(!Number.isNaN(Date.parse(SECURITY_TXT_EXPIRES)));
  assert.ok(text.includes("Policy: https://gismap.online/trust/#report"));
});
