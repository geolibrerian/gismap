import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { COURSE_GUIDES, COURSE_LESSONS, COURSE_PATHS, COURSE_QUAKES } from "../scripts/course-pages.mjs";
import { GUIDE_TOPICS } from "../scripts/site-outputs.mjs";
import { currentSection } from "../scripts/site-chrome.mjs";
import { rootLinksHtml } from "../scripts/relative-links.mjs";

const read = async (path) => rootLinksHtml(path, await readFile(new URL(`../${path}`, import.meta.url), "utf8"));
const file = (path) => `${path.slice(1)}index.html`;

test("the course is the basics and seven levels, in order, under one topic", () => {
  assert.deepEqual(COURSE_LESSONS.map((lesson) => lesson.slug), ["basics", "level-1", "level-1b", "level-2", "level-3", "level-4", "level-5", "level-6", "level-7"]);
  assert.deepEqual(COURSE_PATHS, ["/guides/course/", ...COURSE_LESSONS.map((lesson) => `/guides/course/${lesson.slug}/`)]);
  assert.deepEqual(GUIDE_TOPICS.find((topic) => topic.id === "course").guides, COURSE_PATHS);
  for (const guide of COURSE_GUIDES) assert.ok(guide.description.length <= 160, `${guide.path} description fits a search result`);
});

test("every course page is built, links the course home, and sits under Tutorials", async () => {
  const home = await read(file("/guides/course/"));
  for (const path of COURSE_PATHS) {
    const html = await read(file(path));
    assert.equal(currentSection(path), "/discover/learn/", path);
    if (path === "/guides/course/") continue;
    assert.ok(html.includes('href="/guides/course/"'), `${path} links the course home`);
    assert.ok(home.includes(`href="${path}"`), `the course home lists ${path}`);
  }
});

test("each lesson links the next one, says how its result is saved and shared, and has self-check questions", async () => {
  for (const [index, lesson] of COURSE_LESSONS.entries()) {
    const html = await read(file(`/guides/course/${lesson.slug}/`));
    const next = COURSE_LESSONS[index + 1];
    if (next) assert.ok(html.includes(`href="/guides/course/${next.slug}/"`), `${lesson.slug} links ${next.slug}`);
    assert.match(html, /<h2>Check yourself<\/h2>/, lesson.slug);
    assert.ok((html.match(/<details>/g) || []).length >= 3, `${lesson.slug} has at least three questions`);
    if (lesson.slug.startsWith("level-")) assert.match(html, /<h2>Save and share[^<]*<\/h2>/, `${lesson.slug} explains saving and sharing`);
  }
});

test("the basics cover client side, saving, file formats, sharing and finding data", async () => {
  const html = await read(file("/guides/course/basics/"));
  for (const id of ["gis", "client-side", "where-work-lives", "file-formats", "sharing", "find-data", "data-formats"]) assert.match(html, new RegExp(`<h2 id="${id}">`), id);
  for (const format of [".gis", ".gisx", ".gisatlas", ".gisdashboard", ".geojson", ".kmz", ".csv", ".xlsx", ".parquet", ".laz"]) assert.ok(html.includes(`<code>${format}</code>`), format);
  assert.match(html, /QR code/);
  assert.match(html, /Save locally/);
});

test("Level 1 uses the running dataset and teaches the skin, both saves, links and QR codes", async () => {
  const html = await read(file("/guides/course/level-1/"));
  assert.ok(html.includes(COURSE_QUAKES));
  for (const label of ["Interface Skin…", "Save locally", "Download project…", "Share map link &amp; QR…", "Download image"]) assert.ok(html.includes(label), label);
});

test("the Learn page offers the course and every lesson", async () => {
  const learn = await read("discover/learn/index.html");
  assert.match(learn, /<section id="course">/);
  assert.ok(learn.includes('href="/guides/course/"'));
  for (const lesson of COURSE_LESSONS) assert.ok(learn.includes(`href="/guides/course/${lesson.slug}/"`), lesson.slug);
});

test("the print and share tutorial and Level 1b cover the Print Editor and link each other", async () => {
  const guide = await read("guides/print-share/index.html");
  const lesson = await read(file("/guides/course/level-1b/"));
  assert.equal(currentSection("/guides/print-share/"), "/discover/learn/");
  assert.ok(GUIDE_TOPICS.find((topic) => topic.id === "tutorials").guides.includes("/guides/print-share/"));
  assert.ok(guide.includes('href="/guides/course/level-1b/"') && guide.includes('href="/agent-recipes/print-map/"'));
  assert.ok(lesson.includes('href="/guides/print-share/"'));
  for (const label of ["Print Editor", "Portrait report", "Field sheet", "Show QR code", "Show scale bar", "One page per bookmark", "Download PDF", "Download Smart Image", "Copy embed HTML"]) {
    assert.ok(guide.includes(label), `tutorial names ${label}`);
    assert.ok(lesson.includes(label), `lesson names ${label}`);
  }
  const learn = await read("discover/learn/index.html");
  assert.ok(learn.includes('href="/guides/print-share/"') && learn.includes('href="/guides/course/level-1b/"'));
  assert.ok((await read(file("/guides/course/level-1/"))).includes('href="/guides/course/level-1b/"'), "Level 1 leads to Level 1b");
});
