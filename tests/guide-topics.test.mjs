import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { GUIDES, GUIDE_TOPICS } from "../scripts/site-outputs.mjs";
import { YOUTUBE, siteFooter } from "../scripts/site-chrome.mjs";
import { rootLinksHtml } from "../scripts/relative-links.mjs";

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), "utf8");
const guidePath = (guide) => guide.path || `/${guide.slug}/`;

test("every guide is in exactly one topic, and every topic names real guides", () => {
  const listed = GUIDE_TOPICS.flatMap((topic) => topic.guides);
  assert.equal(new Set(listed).size, listed.length, "no guide is in two topics");
  assert.deepEqual([...listed].sort(), GUIDES.map(guidePath).sort(), "every guide has a topic");
  assert.deepEqual(GUIDE_TOPICS.map((topic) => topic.id), ["course", "tutorials", "ai-guides", "3d-guides", "data-guides", "share-guides"]);
});

test("the guides and examples pages group guides by topic and link the related pages", async () => {
  for (const file of ["guides/index.html", "examples/index.html"]) {
    const html = rootLinksHtml(file, await read(file));
    for (const topic of GUIDE_TOPICS) {
      assert.match(html, new RegExp(`id="${topic.id}"`), `${file} ${topic.id}`);
      assert.ok(html.includes(`href="#${topic.id}"`), `${file} links to ${topic.id}`);
      for (const [href] of topic.more) assert.ok(html.includes(`href="${href.replaceAll("&", "&amp;")}"`), `${file} ${topic.id} links ${href}`);
      for (const path of topic.guides) assert.ok(html.includes(`href="${path}"`), `${file} links ${path}`);
    }
    assert.ok(html.includes(`href="${YOUTUBE}"`), `${file} links the YouTube channel`);
  }
});

test("the YouTube channel is in every footer and the structured data", async () => {
  assert.ok(siteFooter().includes(`href="${YOUTUBE}"`));
  for (const file of ["guides/ai-agents/index.html", "index.html", "skills/index.html"]) {
    assert.match(await read(file), /"sameAs":\s*\[[^\]]*"https:\/\/www\.youtube\.com\/@GISMapOnline"/, file);
  }
  for (const file of ["discover/index.html", "examples/index.html", "es/index.html"]) {
    assert.ok((await read(file)).split('<footer class="site-footer">')[1].includes(YOUTUBE), `${file} footer`);
  }
});
