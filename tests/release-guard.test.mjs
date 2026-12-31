import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const html = await readFile(new URL("../index.html", import.meta.url), "utf8");
const code = html.match(/<script id="release-guard">([\s\S]*?)<\/script>/)[1];

/** Runs the page's guard against a small stand-in for the browser. */
function page({ stored = null, online = true, blocked = false } = {}) {
  const shown = [], timers = [], saved = new Map(stored === null ? [] : [["gismap-online:release-reload:v1", String(stored)]]);
  let listener, reloads = 0;
  const element = (tag) => ({ tag, style: {}, children: [], setAttribute() {}, addEventListener(type, run) { this[type] = run; }, append(...items) { this.children.push(...items); } });
  const window = {};
  const root = { dataset: {}, classList: { remove() {} } };
  const sessionStorage = { getItem: (key) => { if (blocked) throw new Error("blocked"); return saved.get(key) ?? null; }, setItem: (key, value) => saved.set(key, String(value)) };
  new Function("window", "document", "location", "sessionStorage", "navigator", "addEventListener", "setTimeout", code)(
    window, { documentElement: root, baseURI: "https://gismap.online/", createElement: element, body: { append: (box) => shown.push(box) } },
    { reload: () => { reloads += 1; } }, sessionStorage, { onLine: online }, (type, run) => { assert.equal(type, "error"); listener = run; }, (run) => timers.push(run),
  );
  return {
    root, shown, saved,
    fail: (filename = "https://gismap.online/js/view3d-ui.js?v=0.1.0") => { listener({ target: window, filename }); timers.splice(0).forEach((run) => run()); },
    missing: (target) => { listener({ target }); timers.splice(0).forEach((run) => run()); },
    get reloads() { return reloads; },
  };
}

test("files that do not fit together reload the page once, then explain", () => {
  const first = page();
  first.fail();
  first.fail();
  assert.deepEqual([first.reloads, first.shown.length], [1, 0]);
  const second = page({ stored: Number([...first.saved.values()][0]) });
  second.fail();
  assert.deepEqual([second.reloads, second.shown.length], [0, 1]);
  second.shown[0].children[2].click();
  assert.equal(second.reloads, 1, "its button reloads");
  const later = page({ stored: Date.now() - 120000 });
  later.fail();
  assert.equal(later.reloads, 1, "a later release gets its own try");
});

test("a missing app file counts too, but nothing that is not the app's", () => {
  const app = page();
  app.missing({ type: "module", src: "https://gismap.online/js/app.js?v=1" });
  assert.equal(app.reloads, 1);
  const other = page();
  other.missing({ src: "https://gismap.online/assets/logo.png" });
  other.fail("chrome-extension://abc/js/content.js");
  other.fail("https://gismap.online/js/vendor/qrcode-1.5.4.js?v=1");
  other.fail("");
  assert.deepEqual([other.reloads, other.shown.length], [0, 0]);
});

test("a running app is never reloaded, and without storage or a connection it only explains", () => {
  const running = page();
  running.root.dataset.gismapState = "loading";
  running.fail();
  assert.deepEqual([running.reloads, running.shown.length], [0, 0]);
  for (const options of [{ blocked: true }, { online: false }]) {
    const still = page(options);
    still.fail();
    assert.deepEqual([still.reloads, still.shown.length], [0, 1]);
  }
});

test("the guard comes before the app, and the app marks its start as js/app.js begins", async () => {
  assert.ok(html.indexOf('id="release-guard"') < html.indexOf('src="./js/app.js'));
  const app = await readFile(new URL("../js/app.js", import.meta.url), "utf8");
  assert.match(app, /^document\.documentElement\.dataset\.gismapState = "loading";$/m);
});
