// Marker pictures that move: the artwork's own loop, and the MapLibre image that plays it.
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { MARKER_SYMBOLS } from "../js/renderer-spec.js";
import { frozenFrame, movingMarkerImage } from "../js/engines/maplibre/moving-marker.js";

const artwork = (name) => readFile(new URL(`..${MARKER_SYMBOLS[name].url}`, import.meta.url), "utf8");

test("only pictures with a loop animate, for the length listed, and all of them stop for reduced motion", async () => {
  for (const [name, { group, motion }] of Object.entries(MARKER_SYMBOLS)) {
    const svg = await artwork(name);
    assert.equal(group === "animated", Boolean(motion), name);
    assert.equal(/@keyframes/.test(svg), Boolean(motion), name);
    if (!motion) continue;
    assert.match(svg, /prefers-reduced-motion:reduce\)\{\*\{animation:none!important\}\}/, name);
    const lengths = [...svg.matchAll(/\{animation:\w+ ([\d.]+)s/g)].map((match) => Number(match[1]));
    assert.ok(lengths.length && lengths.every((length) => length === motion.seconds), name);
    // Three flashes a second is the accessibility limit; the lights flash once per loop.
    assert.ok(1 / motion.seconds < 3, name);
  }
});

test("a frame is the picture paused part-way through its loop", async () => {
  const svg = frozenFrame(await artwork("christmastree"), 1.5);
  assert.match(svg, /animation-play-state:paused!important;animation-delay:calc\(var\(--d,0s\) - 1\.5s\)!important\}<\/style>/);
});

test("a moving picture changes only when its next frame is due, and books one redraw at a time", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  let time = 0;
  let repaints = 0;
  const frames = [new Uint8ClampedArray(4), new Uint8ClampedArray(4).fill(1)];
  const image = movingMarkerImage({ frames, seconds: 1, pixels: 1, now: () => time, repaint: () => { repaints += 1; } });
  assert.equal(image.render(), false);
  assert.equal(image.render(), false);
  t.mock.timers.tick(501);
  assert.equal(repaints, 1);
  time = 501;
  assert.equal(image.render(), true);
  assert.equal(image.data, frames[1]);
  image.onRemove();
  t.mock.timers.tick(2000);
  assert.equal(repaints, 1, "nothing is redrawn once the map drops the picture");
});

test("a moving picture stands still when motion is reduced", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  let repaints = 0;
  const image = movingMarkerImage({ frames: [new Uint8ClampedArray(4), new Uint8ClampedArray(4)], seconds: 1, pixels: 1, now: () => 700, still: () => true, repaint: () => { repaints += 1; } });
  assert.equal(image.render(), false);
  t.mock.timers.tick(2000);
  assert.equal(repaints, 0);
});
