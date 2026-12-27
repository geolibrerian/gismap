// The World prototype's globe, camera, ground tiles, names and pace: everything that needs no graphics card.
import assert from "node:assert/strict";
import test from "node:test";
import { Camera, FOV, axes, distanceForZoom, flight, lens, sightOf, zoomForDistance } from "../world-prototype/camera.js";
import { readGrid } from "../world-prototype/field.js";
import { distances, dot, frameAt, fromEcef, meetEarth, raisedBall, solarMoment, sub, sunAt, sunSeen, tileBox, tilePlace, toEcef } from "../world-prototype/globe.js";
import { GRID, SIDE, SPOT, groundFaces, groundMesh, heightIn, heightsOf } from "../world-prototype/ground-grid.js";
import { importance, namesIn, suits, tilesFor } from "../world-prototype/names.js";
import { Pace } from "../world-prototype/pace.js";
import { Buildings, Ground } from "../world-prototype/terrain.js";

const near = (a, b, within, what) => assert.ok(Math.abs(a - b) <= within, `${what || ""} ${a} is not within ${within} of ${b}`);

test("places survive the way to the Earth's centre and back", () => {
  for (const place of [[0, 0, 0], [-122.4, 37.8, 12.5], [7.6585, 45.9763, 4478], [179.9, -84, -40], [30, 89.99, 100]]) fromEcef(toEcef(...place)).forEach((value, i) => near(value, place[i], i === 2 ? 1e-4 : 1e-9, place));
  near(Math.hypot(...toEcef(0, 90, 0)), 6356752.314, 0.01, "the pole");
});

test("distances match published ones", () => {
  // One degree of latitude at 45° is 111,131.8 m on WGS 84; one of longitude is 78,846.8 m.
  near(distances([10, 44.5, 0], [10, 45.5, 0]).level, 111131.8, 3);
  near(distances([10, 45, 0], [11, 45, 0]).level, 78846.8, 3);
  const { straight, level, rise } = distances([10, 45, 100], [10, 45, 130]);
  near(straight, 30, 1e-6); near(level, 0, 1e-6); assert.equal(rise, 30);
});

test("the sun stands where almanacs put it", () => {
  // June solstice, noon by the sun: 90 − 40 + 23.4 degrees high at 40° north, due south.
  const { height, bearing } = sunSeen(sunAt(solarMoment("2026-06-21", 12, -105)), -105, 40);
  near(height, 73.4, 0.3); near(bearing, 180, 3);
  assert.ok(sunSeen(sunAt(solarMoment("2026-06-21", 0, -105)), -105, 40).height < -20);
});

test("heading and tilt mean what they mean on the map", () => {
  assert.deepEqual(axes(0, 0).forward.map((value) => Math.round(value) + 0), [0, 0, -1]);
  assert.deepEqual(axes(0, 90).forward.map((value) => Math.round(value) + 0), [0, 1, 0]);
  assert.deepEqual(axes(90, 90).forward.map((value) => Math.round(value) + 0), [1, 0, 0]);
});

test("the place looked at is in the middle, and a ray through a pixel meets what is drawn there", () => {
  const camera = new Camera().set({ lon: -105.3, lat: 40, height: 1700, distance: 800, heading: 35, tilt: 50 }), pose = camera.pose(), matrix = lens(pose, 1.5);
  const project = (place) => { const p = sub(place, pose.eye), at = (r) => matrix[r] * p[0] + matrix[4 + r] * p[1] + matrix[8 + r] * p[2] + matrix[12 + r]; return [at(0) / at(3), at(1) / at(3), at(2) / at(3)]; };
  const middle = project(pose.target);
  near(middle[0], 0, 1e-6); near(middle[1], 0, 1e-6); assert.ok(middle[2] > 0 && middle[2] < 1);
  const ray = camera.ray(0.4, -0.3, 1.5, pose), seen = project(pose.eye.map((value, i) => value + ray[i] * 600));
  near(seen[0], 0.4, 1e-5); near(seen[1], -0.3, 1e-5);
  const [lon, lat] = camera.groundAt(0, 0, 1.5); near(lon, -105.3, 1e-5); near(lat, 40, 1e-5);
});

test("zoom and distance undo each other", () => near(zoomForDistance(distanceForZoom(17.4, 900, 44), 900, 44), 17.4, 1e-9));

test("World shows as much ground as the map does at the same zoom", () => {
  // Zoom 15 is a scale of 1:18,056, or 4.777 m a pixel at the equator.
  const seen = 2 * distanceForZoom(15, 930, 0) * Math.tan(FOV / 2);
  near(seen / 930, 4.777, 0.01);
});

test("the camera keeps to the globe: poles, the date line and a level look from far out", () => {
  const camera = new Camera().set({ lon: 179.99, lat: 0, distance: 1000 }); camera.slide(5000, 0);
  assert.ok(camera.lon < -179.9 && camera.lon > -180, `${camera.lon}`);
  assert.ok(camera.set({ lat: 95 }).lat < 85.06);
  assert.ok(camera.set({ distance: 20_000_000, tilt: 80 }).tilt < 20);
  assert.equal(camera.set({ distance: 1000, tilt: 80 }).tilt, 80);
});

test("a flight starts and ends where it should, and crosses the date line the short way", () => {
  const from = { lon: 170, lat: 10, distance: 1000, heading: 350, tilt: 60, height: 5 }, to = { lon: -170, lat: 20, distance: 2000, heading: 10, tilt: 0, height: 9 }, way = flight(from, to);
  near(way.at(0).lon, 170, 1e-9); near(way.at(1).lon, 190, 1e-9); near(way.at(1).heading, 370, 1e-9); near(way.at(1).distance, 2000, 1e-6);
  assert.ok(way.at(0.5).distance > 500_000 && way.seconds <= 6);
});

test("what lies behind the eye, aside or under the horizon is not in sight", () => {
  const camera = new Camera().set({ lon: 0, lat: 0, distance: 5000, heading: 0, tilt: 60 }), sight = sightOf(camera.pose(), 1);
  assert.ok(sight(toEcef(0, 0), 10)); assert.ok(!sight(toEcef(0, -0.2), 10)); assert.ok(!sight(toEcef(0.5, 0.05), 10));
  const high = sightOf(new Camera().set({ lon: 0, lat: 0, distance: 20_000_000, tilt: 0 }).pose(), 1);
  assert.ok(high(toEcef(40, 0), 1000)); assert.ok(!high(toEcef(150, 0), 1000));
});

test("a ray meets the Earth in front of it, or not at all", () => {
  const eye = toEcef(20, 30, 1000), { up } = frameAt(20, 30);
  near(fromEcef(meetEarth(eye, up.map((value) => -value)))[2], 0, 0.01);
  assert.equal(meetEarth(eye, up), null);
});

test("elevation tiles are read between their samples", () => {
  assert.deepEqual([...heightsOf([128, 0, 0, 255, 129, 44, 128, 255])], [0, 300.5]);
  const heights = Float32Array.from({ length: 512 * 512 }, (_, i) => (i % 512) * 2);
  near(heightIn({ z: 5, x: 3, y: 4, heights }, 5, 3 + 100.5 / 512, 4.5), 200, 1e-3);
  near(heightIn({ z: 5, x: 3, y: 4, heights }, 6, 6 + 201 / 512, 8.7), 200, 1e-3, "asked for by a finer tile");
});

test("a ground tile's corners lie at their true places, and faces look up", () => {
  const mesh = groundMesh(14, 2620, 6332, (column, row) => 100 + column + row * 2), view = new DataView(mesh.corners);
  const corner = (i) => [0, 4, 8].map((at, a) => view.getFloat32(i * SPOT + at, true) + mesh.center[a]), [west, , , north] = tileBox(14, 2620, 6332);
  const [lon, lat, height] = fromEcef(corner(0)); near(lon, west, 1e-6); near(lat, north, 1e-6); near(height, 100, 0.01);
  assert.equal(mesh.heights[SIDE * 3 + 5], 111);
  const faces = groundFaces(), [a, b, c] = [corner(faces[0]), corner(faces[1]), corner(faces[2])], u = sub(b, a), v = sub(c, a), normal = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
  assert.ok(dot(normal, frameAt(lon, lat).up) > 0);
  assert.equal(faces.length, GRID * GRID * 6 + GRID * 4 * 6);
});

/** Ground whose tiles arrive when asked, without a worker or a graphics card. */
function groundWith({ height = () => 50, exaggeration = 1 } = {}) {
  let held = 0; const waiting = [];
  const crew = { run: (type, { z, x, y }) => new Promise((resolve) => waiting.push(() => { const [west, south, east, north] = tileBox(z, x, y), h = height((west + east) / 2, (south + north) / 2); resolve({ ...groundMesh(z, x, y, () => h), image: { close() {} }, dem: z }); })) };
  const renderer = { ground: () => { held++; return {}; }, free: (item) => { if (item) held--; } };
  const ground = new Ground({ crew, renderer, settings: { base: "satellite", labels: true, exaggeration }, onChange() {} });
  return { ground, get held() { return held; }, async settle(look, rounds = 40) { for (let i = 0; i < rounds; i++) { look(); if (!waiting.length) break; waiting.splice(0).forEach((job) => job()); await new Promise((resolve) => setImmediate(resolve)); } look(); } };
}

test("ground tiles settle on one set for a still view, also with more of them than are kept", async () => {
  const camera = new Camera().set({ lon: -122.4, lat: 37.79, distance: 1500, heading: 330, tilt: 64, height: 50 }), world = groundWith(), look = () => world.ground.select(camera.pose(), 1, 1860, 260);
  await world.settle(look);
  const first = look().map(({ key }) => key).sort();
  assert.ok(first.length > 200, `${first.length} tiles`);
  // Once, tiles out of view were forgotten, guessed into view again, and pulled the whole picture back to a coarse one.
  for (let i = 0; i < 30; i++) { look(); await new Promise((resolve) => setImmediate(resolve)); assert.deepEqual(look().map(({ key }) => key).sort(), first); }
  assert.equal(world.ground.loading, 0);
});

test("old ground gives its memory back, and is there again on return", async () => {
  const camera = new Camera().set({ lon: -122.4, lat: 37.79, distance: 1500, heading: 0, tilt: 60, height: 50 }), world = groundWith(), look = () => world.ground.select(camera.pose(), 1, 1200, 260);
  await world.settle(look); const home = look().length;
  for (let i = 1; i < 9; i++) { camera.set({ lon: -122.4 + i * 2 }); await world.settle(look); }
  assert.ok(world.held < 900, `${world.held} held`); assert.equal(world.held, world.ground.held);
  camera.set({ lon: -122.4 }); await world.settle(look); assert.equal(look().length, home);
});

test("raised ground near the eye stays in view", async () => {
  const camera = new Camera().set({ lon: -112.1, lat: 36.09, distance: 9000, heading: 20, tilt: 70, height: 4200 }), world = groundWith({ height: () => 2100, exaggeration: 2 }), look = () => world.ground.select(camera.pose(), 1, 1200, 260);
  await world.settle(look);
  // Straight below the bottom of the picture there must be a tile.
  const hit = fromEcef(meetEarth(camera.pose().eye, camera.ray(0, -0.95, 1), 4200));
  assert.ok(look().some(({ box }) => hit[0] >= box[0] && hit[0] <= box[2] && hit[1] >= box[1] && hit[1] <= box[3]));
  const ball = raisedBall({ center: toEcef(5, 6, 700), radius: 10 }, 3);
  near(fromEcef(ball.center)[2], 2100, 1e-3); assert.equal(ball.radius, 30);
});

test("walking starts outside a building", async () => {
  const [px, py] = tilePlace(-74, 40.71, 14), x = Math.floor(px), y = Math.floor(py), wide = 256, prints = new Uint8Array(wide * wide), column = Math.floor((px - x) * wide), row = Math.floor((py - y) * wide);
  for (let r = row - 5; r <= row + 5; r++) for (let c = column - 5; c <= column + 5; c++) if (r >= 0 && c >= 0 && r < wide && c < wide) prints[r * wide + c] = 1;
  const crew = { run: async () => ({ faces: [1], count: 1, assumed: 0, radius: 100, prints }) }, item = { center: toEcef(-74, 40.71) };
  const buildings = new Buildings({ crew, renderer: { solid: () => item, free() {} }, settings: { buildings: true, base: "satellite", exaggeration: 1 }, onChange() {} });
  const camera = new Camera().set({ lon: -74, lat: 40.71, distance: 800 }); buildings.select(camera, camera.pose(), 1); await new Promise((resolve) => setImmediate(resolve));
  assert.ok(buildings.inside(-74, 40.71));
  const [lon, lat] = buildings.outside(-74, 40.71); assert.ok(!buildings.inside(lon, lat)); assert.ok(distances([-74, 40.71, 0], [lon, lat, 0]).level < 120);
});

test("names come from few tiles, and the important ones first", () => {
  assert.deepEqual(tilesFor({ lon: -100, lat: 30, distance: 25_000_000 }), [{ z: 0, x: 0, y: 0 }]);
  const tiles = tilesFor({ lon: -105.29, lat: 39.99, distance: 9000 });
  assert.equal(tiles.length, 8); assert.deepEqual([...new Set(tiles.map(({ z }) => z))], [11, 8]);
  assert.ok(tilesFor({ lon: 0, lat: 45, distance: 5_000_000 }).every(({ z }) => z !== 2), "level 2 is too heavy");
  assert.ok(importance({ kind: "country", rank: 1 }) < importance({ kind: "city", rank: 1 }) && importance({ kind: "city", rank: 2, capital: true }) < importance({ kind: "city", rank: 2 }));
  assert.ok(suits("country", 5e6) && !suits("country", 5e4) && suits("district", 2000) && !suits("district", 1e6));
});

/** A small writer for vector tiles, enough to test the reader. */
const varint = (value) => { const out = []; while (value > 127) { out.push((value % 128) | 128); value = Math.floor(value / 128); } out.push(value); return out; }, zig = (value) => (value < 0 ? -value * 2 - 1 : value * 2);
const part = (field, bytes) => [...varint(field * 8 + 2), ...varint(bytes.length), ...bytes], text = (value) => [...new TextEncoder().encode(value)], whole = (field, value) => [...varint(field * 8), ...varint(value)];
export function vectorTile(name, features, extent = 4096) {
  const keys = [], values = [], index = (list, value) => { const at = list.indexOf(value); return at < 0 ? list.push(value) - 1 : at; };
  const made = features.flatMap(({ type, properties, rings }) => {
    const tags = Object.entries(properties).flatMap(([key, value]) => [...varint(index(keys, key)), ...varint(index(values, value))]); let x = 0, y = 0;
    const move = ([px, py]) => { const out = [...varint(zig(px - x)), ...varint(zig(py - y))]; [x, y] = [px, py]; return out; };
    const shape = rings.flatMap((ring) => [...varint(1 | (1 << 3)), ...move(ring[0]), ...(ring.length > 1 ? [...varint(2 | ((ring.length - 1) << 3)), ...ring.slice(1).flatMap(move)] : []), ...(type === 3 ? varint(7 | (1 << 3)) : [])]);
    return part(2, [...part(2, tags), ...whole(3, type), ...part(4, shape)]);
  });
  return Uint8Array.from(part(3, [...whole(15, 2), ...part(1, text(name)), ...made, ...keys.flatMap((key) => part(3, text(key))), ...values.flatMap((value) => part(4, typeof value === "string" ? part(1, text(value)) : whole(5, value))), ...whole(5, extent)]));
}

test("names are read once each, in English where given, with the heights of peaks", () => {
  const places = vectorTile("place", [
    { type: 1, properties: { class: "city", name: "München", "name:en": "Munich", rank: 3 }, rings: [[[1024, 2048]]] },
    { type: 1, properties: { class: "city", name: "Next door", rank: 3 }, rings: [[[-50, 2048]]] },
    // The coarsest tile gives each place three times, on both sides of the date line.
    { type: 1, properties: { class: "country", name: "Peru", rank: 1 }, rings: [[[5000, 10]], [[904, 10]], [[-3192, 10]]] },
    { type: 1, properties: { class: "continent", name: "Europe", rank: 1 }, rings: [[[5, 5]]] },
  ]), peaks = vectorTile("mountain_peak", [{ type: 1, properties: { class: "peak", name: "Longs Peak", ele: 4346, rank: 1 }, rings: [[[100, 100]]] }]), pools = vectorTile("water_name", [{ type: 1, properties: { class: "lake", name: "Memorial North Pool" }, rings: [[[7, 7]]] }, { type: 1, properties: { class: "lake", name: "Liverpool Lake" }, rings: [[[7, 7]]] }]);
  const names = namesIn(Uint8Array.from([...places, ...peaks, ...pools]), { z: 3, x: 4, y: 2 });
  assert.deepEqual(names.map(({ text: name, kind }) => [name, kind]), [["Munich", "city"], ["Peru", "country"], ["Longs Peak", "peak"], ["Liverpool Lake", "water"]]);
  near(names[0].lon, 11.25, 1e-9); assert.equal(names[2].height, 4346);
});

test("fewer pixels are drawn when that helps, and not when it cannot", () => {
  const run = (pace, gapAt, frames, from = 0) => { let now = from; for (let i = 0; i < frames; i++) { const gap = gapAt(pace.scale); now += gap; pace.saw(gap, now); } return now; };
  const slow = new Pace(); run(slow, (scale) => 45 * scale ** 2, 200); assert.ok(slow.scale < 0.85 && slow.scale >= 0.5, `${slow.scale}`);
  assert.equal(slow.rest(), true); assert.equal(slow.scale, 1);
  const capped = new Pace(), now = run(capped, () => 33.3, 100); assert.equal(capped.scale, 1, "a screen with 30 pictures a second"); run(capped, () => 33.3, 200, now); assert.equal(capped.scale, 1);
  const quick = new Pace(); run(quick, () => 8, 100); assert.equal(quick.scale, 1);
});

test("the survey ground's height is read from its grid, and is unknown where nothing was measured", () => {
  const half = 20, wide = 41, heights = new Float32Array(wide * wide), sources = new Uint8Array(wide * wide);
  for (let row = 0; row < wide; row++) for (let column = 0; column < wide; column++) { heights[row * wide + column] = row > 25 && column > 25 ? NaN : 100 + (column - 20) * 0.1; sources[row * wide + column] = column < 5 ? 1 : 0; }
  const grid = { half, step: 1, wide, heights, sources };
  near(readGrid(grid, 0, 0).z, 100, 0.01); assert.equal(readGrid(grid, -18, 0).source, 1); assert.equal(readGrid(grid, 15, 15), null);
});
