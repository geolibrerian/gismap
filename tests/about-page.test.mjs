import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { DISCOVER_PATHS } from "../scripts/discover-pages.mjs";

const root = new URL("../", import.meta.url);
const read = (path) => readFile(new URL(path, root), "utf8");
const PAGE = "https://gismap.online/discover/about/";
const text = (html) => html.replace(/<[^>]+>/g, "").replace(/&amp;/g, "&").trim();

test("the About page's structured questions match the ones people read, in every language", async () => {
  const paths = DISCOVER_PATHS.find(({ en }) => en === "/discover/about/");
  for (const path of Object.values(paths)) {
    const html = await read(`${path.slice(1)}index.html`);
    const graph = JSON.parse(html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1])["@graph"];
    const visible = [...html.split('<section id="questions">')[1].split("</section>")[0].matchAll(/<h3>(.*?)<\/h3><p>(.*?)<\/p>/g)].map(([, question, answer]) => [text(question), text(answer)]);
    const faq = graph.find((item) => item["@type"] === "FAQPage");
    assert.ok(visible.length >= 5, path);
    assert.deepEqual(faq.mainEntity.map((item) => [item.name, item.acceptedAnswer.text]), visible, path);
    assert.equal(faq.url, `https://gismap.online${path}#questions`);
    const ids = new Set(graph.map((item) => item["@id"]));
    for (const [, id] of JSON.stringify(graph).matchAll(/\{"@id":"([^"]+)"\}/g)) assert.ok(ids.has(id), `${path}: ${id} is not described on the page`);
  }
});

test("/about leads to the About page, and llms.txt links to it", async () => {
  const redirects = await read("_redirects");
  for (const path of ["/about", "/about/", "/about.html"]) assert.ok(redirects.split("\n").includes(`${path} /discover/about/ 301`), path);
  assert.ok((await read("llms.txt")).includes(`](${PAGE})`));
});
