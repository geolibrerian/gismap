import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { inflateRawSync } from "node:zlib";

const page = readFileSync(new URL("../discover/examples/index.html", import.meta.url), "utf8");

test("the Examples gallery opens the animated 1960s California fires map", () => {
  assert.match(page, /California animated fires, 1960s/);
  const link = page.match(/<h3>California animated fires, 1960s<\/h3>.*?<a href="\.\.\/\.\.\/#map=(z[\w-]+)">/s)?.[1];
  assert.ok(link, "the card links to a compressed #map= link");
  const map = JSON.parse(inflateRawSync(Buffer.from(link.slice(1), "base64url")).toString("utf8"));
  assert.equal(map.t, "California Animated Fires - 1960s");
  assert.equal(map.L.length, 1);
  const [layer] = map.L;
  assert.match(layer.u, /California_Historic_Fire_Perimeters\/FeatureServer\/0$/);
  assert.equal(layer.w, "DECADES = '1960-1969'");
  assert.equal(layer.e.type, "fire");
  assert.ok(map.c.t > 0, "the camera is tilted for 3D");
});
