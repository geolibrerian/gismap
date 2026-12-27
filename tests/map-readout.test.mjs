import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { READOUT_POSITIONS, DEFAULT_READOUT_POSITION, normalizeReadoutPosition, applyReadoutPosition, readoutLift, readoutShift } from '../js/map-readout.js';

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), 'utf8');

test('the coordinate readout defaults to the lower left and keeps only known positions', () => {
  assert.equal(DEFAULT_READOUT_POSITION, 'lower-left');
  assert.deepEqual(READOUT_POSITIONS, ['lower-left', 'lower-right', 'hidden']);
  for (const value of READOUT_POSITIONS) assert.equal(normalizeReadoutPosition(value), value);
  for (const value of [undefined, null, '', 'top', 'upper-left', 42]) assert.equal(normalizeReadoutPosition(value), 'lower-left');
  const body = { dataset: {} };
  assert.equal(applyReadoutPosition('hidden', body), 'hidden');
  assert.equal(body.dataset.readoutPosition, 'hidden');
  assert.equal(applyReadoutPosition('nonsense', body), 'lower-left');
  assert.equal(body.dataset.readoutPosition, 'lower-left');
});

test('Display settings offer the readout position, save it in the browser and apply it at once', async () => {
  const [ui, css, en, es] = await Promise.all([read('js/ui.js'), read('css/app.css'), read('locales/en/settings.json'), read('locales/es/settings.json')]);
  assert.match(ui, /<select id="readout-position"><option value="lower-left"[^>]*>Lower left<\/option><option value="lower-right"[^>]*>Lower right<\/option><option value="hidden"[^>]*>Hidden<\/option><\/select>/);
  assert.match(ui, /readoutPosition: normalizeReadoutPosition\(saved\.readoutPosition\)/, 'read back from the saved display settings');
  assert.match(ui, /insightPosition, tablePosition, readoutPosition, navigationLayout/, 'saved with the other display settings');
  assert.match(ui, /applyReadoutPosition\(settings\.readoutPosition\)/, 'applied with the other display settings');
  assert.match(ui, /watchReadoutClearance\(\);/, 'the readout keeps clear of the attribution as it changes');
  // Lower left by default, clear of the "Made with" credit in the lower right; lifted by a measured amount.
  assert.match(css, /\.map-status \{ position: absolute; z-index: 7; left: 12px; right: auto;/);
  assert.match(css, /\.map-status \{ margin-bottom: var\(--readout-lift, 0px\); \}/);
  assert.match(css, /body\[data-readout-position="lower-right"\] \.map-status \{ left: auto; right: 12px; \}/);
  assert.match(css, /body\[data-readout-position="hidden"\] \.map-status \{ display: none; \}/);
  assert.match(css, /body\[data-readout-position="lower-left"\] \.toast-region \{ margin-bottom: calc\(var\(--readout-lift, 0px\) \+ 32px\); \}/);
  for (const [locale, json] of [['en', en], ['es', es]]) {
    const { display } = JSON.parse(json);
    for (const key of ['readoutPosition', 'lowerLeft', 'lowerRight', 'hidden']) assert.ok(display[key], `${locale} has settings:display.${key}`);
  }
});

test('the readout lifts just clear of whatever runs under it, and no further', () => {
  const readout = { left: 12, right: 292, top: 717, bottom: 744 };
  // Nothing below it: no lift.
  assert.equal(readoutLift(readout, []), 0);
  // An attribution line on the other side of the map does not move it.
  assert.equal(readoutLift(readout, [{ left: 681, right: 1014, top: 734, bottom: 758 }]), 0);
  // MapLibre's attribution widened and wrapped under it: rise to 6px above its top.
  assert.equal(readoutLift(readout, [{ left: 10, right: 1014, top: 694, bottom: 758 }]), 56);
  // ArcGIS's full-width strip starting below the readout leaves it where it is.
  assert.equal(readoutLift(readout, [{ left: 0, right: 1024, top: 752, bottom: 768 }]), 0);
  // The tallest of several wins; empty or hidden boxes are ignored.
  assert.equal(readoutLift(readout, [{ left: 0, right: 375, top: 738, bottom: 802 }, { left: 0, right: 375, top: 688, bottom: 748 }, { left: 0, right: 0, top: 0, bottom: 0 }]), 62);
  // Something wholly above it is not in the way.
  assert.equal(readoutLift(readout, [{ left: 0, right: 400, top: 500, bottom: 700 }]), 0);
});

test('the readout keeps rising until nothing is in its way', () => {
  // Phone bars, then the map credits standing on top of them.
  const readout = { left: 12, right: 292, top: 716, bottom: 742 };
  const bars = { left: 0, right: 375, top: 688, bottom: 748 };
  const credits = { left: 10, right: 365, top: 634, bottom: 678 };
  assert.equal(readoutLift(readout, [bars]), 60);
  assert.equal(readoutLift(readout, [credits, bars]), 114, 'clears both, whatever their order');
});

test('the readout moves over when Map Insight comes down beside it', async () => {
  const map = { left: 0, right: 375, top: 34, bottom: 812 };
  const readout = { left: 12, right: 200, top: 656, bottom: 682 };
  const panel = { left: 0, right: 150, top: 34, bottom: 688 };
  assert.deepEqual(readoutShift(readout, panel, map), { shift: 144, room: 213 });
  // A panel that ends above it, none at all, or one on the far side leaves it in its corner.
  for (const other of [{ ...panel, bottom: 455 }, null, { left: 220, right: 375, top: 34, bottom: 688 }]) assert.deepEqual(readoutShift(readout, other, map), { shift: 0, room: null });
  // Map Insight opened to the full screen covers the map and the readout with it.
  assert.deepEqual(readoutShift(readout, { ...panel, right: 375 }, map), { shift: 0, room: null });
  assert.match(await read('css/app.css'), /\.map-status \{ margin-left: var\(--readout-shift, 0px\); max-width: var\(--readout-room, none\); \}/);
});
