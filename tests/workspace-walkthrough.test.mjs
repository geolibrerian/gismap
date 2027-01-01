import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
// Pages link relative to themselves; these checks read them as root paths.
import { rootLinksHtml } from "../scripts/relative-links.mjs";
import { BRIEFING_WALKTHROUGH_STEPS, HISTORICAL_QUAKES_BRIEFING_TUTORIAL_STEPS, WALKTHROUGH_STEPS, cardPlace, createExampleWalkthroughSteps, outlineLevel, visibleBounds, waitForWalkthroughTarget } from '../js/workspace-walkthrough.js';

test('walkthrough has a concise desktop and mobile overview', () => {
  assert.ok(WALKTHROUGH_STEPS.length >= 5 && WALKTHROUGH_STEPS.length <= 10);
  for (const step of WALKTHROUGH_STEPS) {
    assert.ok(step.title && step.description && step.desktop && step.mobile);
  }
  for (const title of ['The map', 'Menus', 'Layers and data', 'Map controls', 'Project and sharing']) {
    assert.ok(WALKTHROUGH_STEPS.some(step => step.title === title));
  }
});

test('examples have a focused walkthrough that connects the map, records, and styling controls', () => {
  const steps = createExampleWalkthroughSteps({ title: 'Earthquakes — past 30 days', description: 'A live global feed.', whyUseful: 'Inspect magnitude and location.' });
  assert.equal(steps.length, 5);
  for (const title of ['Welcome to Earthquakes — past 30 days', 'Read the map', 'Inspect a feature', 'Open the records', 'Make it your own']) {
    assert.ok(steps.some((step) => step.title === title));
  }
  assert.match(steps[0].description, /live global feed/i);
  assert.match(steps.at(-1).description, /Style/);
});

test('map and image service examples skip records and point at the legend instead', () => {
  const steps = createExampleWalkthroughSteps({ title: 'Forest risk', description: 'Projected loss.', serviceType: 'map-image', layers: [{ serviceType: 'map-image' }] });
  assert.equal(steps.length, 5);
  assert.ok(steps.some((step) => step.title === 'Read the legend' && step.desktop === '#utility-legend-content'));
  assert.ok(!steps.some((step) => /table/i.test(step.desktop) || step.title === 'Open the records' || step.title === 'Inspect a feature'), 'a picture layer has no records to open');
  const mixed = createExampleWalkthroughSteps({ title: 'Mixed', serviceType: 'feature', layers: [{ serviceType: 'feature' }, { serviceType: 'map-image' }] });
  assert.ok(mixed.some((step) => step.title === 'Open the records'), 'feature layers keep the records step');
});

test('briefing guide covers the workflow without requiring a loaded dataset', async () => {
  assert.ok(BRIEFING_WALKTHROUGH_STEPS.length >= 5 && BRIEFING_WALKTHROUGH_STEPS.length <= 10);
  for (const title of ['Start with data', 'Try a finished example', 'Choose your features', 'Build your slides', 'Arrange and review', 'Preview and share']) {
    assert.ok(BRIEFING_WALKTHROUGH_STEPS.some(step => step.title === title));
  }
  const ui = await readFile(new URL('../js/ui.js', import.meta.url), 'utf8');
  assert.match(ui, /data-presentation-setup="briefing-guide"/);
  assert.match(ui, /steps: BRIEFING_WALKTHROUGH_STEPS/);
  assert.match(ui, /defaultValue: "Find a dataset"/);
  assert.match(ui, /beforeStep: async \(index, \{ signal \}\)/);
  assert.match(ui, /if \(index < 3\) return true/);
  assert.match(ui, /#openExampleHistoricalQuakesBriefing\(\{ signal, startTutorial = false, present = false, slide = null \}/);
  assert.match(ui, /waitForWalkthroughTarget\(this\.mobileMedia\.matches \? step\.mobile : step\.desktop/);
  assert.match(ui, /index === 3 \? 'features' : 'slides'/);
  assert.match(BRIEFING_WALKTHROUGH_STEPS[2].description, /Next will load/);
});

test('Historical Quakes has a finished-example walkthrough from source to share', async () => {
  assert.equal(HISTORICAL_QUAKES_BRIEFING_TUTORIAL_STEPS.length, 7);
  for (const title of ['Start with the finished briefing', 'Check the source', 'Keep the publisher’s symbols', 'Focus the story', 'Read the slide deck', 'See the seismic pulse', 'Preview, share, and adapt']) {
    assert.ok(HISTORICAL_QUAKES_BRIEFING_TUTORIAL_STEPS.some((step) => step.title === title));
  }
  assert.match(HISTORICAL_QUAKES_BRIEFING_TUTORIAL_STEPS[1].desktop, /utility-source-content/);
  assert.match(HISTORICAL_QUAKES_BRIEFING_TUTORIAL_STEPS[2].desktop, /utility-style-content/);
  assert.match(HISTORICAL_QUAKES_BRIEFING_TUTORIAL_STEPS[3].desktop, /briefing-data-dock__filters/);
  // The Data dock is only built in the desktop v2 layout: phones and the classic layout use the Features tab.
  assert.match(HISTORICAL_QUAKES_BRIEFING_TUTORIAL_STEPS[3].desktop, /body:not\(\.briefing-v2\) \.briefing-select/);
  assert.equal(HISTORICAL_QUAKES_BRIEFING_TUTORIAL_STEPS[3].mobile, '.briefing-select');
  assert.match(HISTORICAL_QUAKES_BRIEFING_TUTORIAL_STEPS[6].mobile, /#mobile-action-bar/);
  assert.match(HISTORICAL_QUAKES_BRIEFING_TUTORIAL_STEPS[5].desktop, /nth-child\(3\)/);
  assert.match(HISTORICAL_QUAKES_BRIEFING_TUTORIAL_STEPS[5].description, /MapLibre seismic pulse/i);
  const ui = await readFile(new URL('../js/ui.js', import.meta.url), 'utf8');
  assert.match(ui, /HISTORICAL_QUAKES_BRIEFING_TUTORIAL_STEPS/);
  assert.match(ui, /tutorial === "historical-quakes-briefing"/);
  assert.match(ui, /#startHistoricalQuakesBriefingTutorial\(\)/);
  assert.match(ui, /openHistoricalQuakesBriefingExample\(\{ startTutorial = false, present = false, slide = null \} = \{\}\)/);
  assert.match(ui, /data-presentation-setup="example-briefing-tutorial"/);
  assert.match(ui, /Opening the next part of the Historical Quakes briefing/);
  assert.match(ui, /this\.#openLayerSource\(layer\.uid\)/);
  assert.match(ui, /this\.#openSymbologyUtility\(layer\.uid\)/);
  assert.match(ui, /this\.#openBriefingInspector\(\);/);
  assert.match(ui, /index === 3 && !this\.#briefingV2Active\(\) \? "features" : "slides"/);
  assert.match(ui, /if \(index === 3\) document\.querySelector\('#briefing-data-dock\.is-collapsed \[data-briefing-dock-toggle\]'\)\?\.click\(\)/);
});

test('walkthrough target waiting resolves on rendering and aborts or times out safely', async () => {
  const saved = { document: globalThis.document, MutationObserver: globalThis.MutationObserver, getComputedStyle: globalThis.getComputedStyle };
  let notify;
  let target = null;
  let disconnected = 0;
  try {
    globalThis.document = { body: {}, querySelectorAll: () => target ? [target] : [] };
    globalThis.MutationObserver = class { constructor(callback) { notify = callback; } observe() {} disconnect() { disconnected++; } };
    globalThis.getComputedStyle = () => ({ visibility: 'visible' });
    const waiting = waitForWalkthroughTarget('.target', { timeout: 100 });
    target = { getClientRects: () => [1] };
    notify();
    assert.equal(await waiting, target);
    target = null;
    const controller = new AbortController();
    const canceled = waitForWalkthroughTarget('.target', { signal: controller.signal, timeout: 100 });
    controller.abort();
    await assert.rejects(canceled, /closed/);
    await assert.rejects(waitForWalkthroughTarget('.target', { timeout: 1 }), /did not become available/);
    assert.equal(disconnected, 3);
  } finally {
    for (const [key, value] of Object.entries(saved)) value === undefined ? delete globalThis[key] : globalThis[key] = value;
  }
});

test('walkthrough can be started from suggestions or the Tools menu', async () => {
  const [ui, html] = await Promise.all([
    readFile(new URL('../js/ui.js', import.meta.url), 'utf8'),
    readFile(new URL('../index.html', import.meta.url), 'utf8').then((html) => rootLinksHtml('index.html', html)),
  ]);
  assert.match(ui, /Walk me through the tools and menus/);
  assert.match(ui, /case "tools-walkthrough"/);
  assert.match(html, /data-action="tools-walkthrough"/);
  assert.match(ui, /#startWorkspaceWalkthrough\(\)\s*\{\s*this\.#dismissWelcome\(\);\s*startWorkspaceWalkthrough/);
  assert.equal((ui.match(/this\.#startWorkspaceWalkthrough\(\)/g) || []).length, 2);
});

test('the compact welcome panel launches the separate discovery experience', async () => {
  const [ui, html, css] = await Promise.all([
    readFile(new URL('../js/ui.js', import.meta.url), 'utf8'),
    readFile(new URL('../index.html', import.meta.url), 'utf8').then((html) => rootLinksHtml('index.html', html)),
    readFile(new URL('../css/app.css', import.meta.url), 'utf8'),
  ]);
  const welcome = html.match(/<section id="welcome-panel"[\s\S]*?<\/section>/)[0];
  assert.equal((welcome.match(/<(?:a|button)\b/g) || []).length, 8); // Dismiss, start, catalog, four discovery links and the MCP server.
  for (const label of ['Start mapping', 'Connect your AI', 'Explore examples', 'Open starter catalog', 'Learn GISMap', 'Create with AI', 'About GISMap']) assert.ok(welcome.includes(label));
  assert.match(welcome, /data-action="data-popular"/);
  assert.match(welcome, /href="\/examples\/"/);
  // Every visit opens on the map; only ?welcome=1 or the rail opens the panel, so there is no preference to keep.
  assert.doesNotMatch(welcome, /checkbox/);
  assert.doesNotMatch(ui, /gismap\.welcome\.v1/);
  assert.match(ui, /#welcomeIsExplicitlyRequested\(\)/);
  assert.match(ui, /get\("welcome"\) === "1"/);
  assert.match(ui, /#configureWelcomeStartup\(\)/);
  assert.match(ui, /activateExampleGuide\(example/);
  assert.match(ui, /host\.hidden = suppressed \|\| !context\.layer/);
  assert.match(css, /\.welcome-panel \{[^}]*top: 50%; left: 50%/);
});

test('the workspace rail offers a discoverable welcome toggle after dismissal', async () => {
  const [ui, workspace, css] = await Promise.all([
    readFile(new URL('../js/ui.js', import.meta.url), 'utf8'),
    readFile(new URL('../js/fieldwork-workspace.js', import.meta.url), 'utf8'),
    readFile(new URL('../css/fieldwork.css', import.meta.url), 'utf8'),
  ]);
  assert.match(workspace, /workspace-rail__welcome[^`]*aria-controls="welcome-panel"/);
  assert.doesNotMatch(workspace, /welcomeButton\.hidden/);
  assert.match(workspace, /welcome:visibility-changed/);
  assert.match(workspace, /action\('welcome-toggle'\)/);
  assert.match(workspace, /is-introduced/);
  assert.match(css, /\.workspace-rail button\[hidden\] \{ display:none/);
  assert.match(ui, /case "welcome-toggle":[\s\S]*?#toggleWelcome\(\)/);
  assert.match(ui, /panel\.dataset\.reopened = "true"/);
  assert.match(ui, /welcomePanel\.dataset\.reopened !== "true"/);
});

// Elements as plain objects: a box, its own style and a parent.
const box = (left, top, width, height, parentElement = null, style = {}) => ({ parentElement, style, getBoundingClientRect: () => ({ left, top, width, height, right: left + width, bottom: top + height }) });
const styleOf = element => ({ zIndex: 'auto', position: 'static', visibility: 'visible', overflowX: 'visible', overflowY: 'visible', ...element.style });
const pageWindow = { width: 1360, height: 860 };

test('the outline is level with its target, under a menu that covers it', async t => {
  globalThis.document = { body: null };
  t.after(() => { delete globalThis.document; });
  const header = box(0, 0, 1360, 52, null, { zIndex: '45' });
  const menu = box(220, 0, 60, 40, header, { zIndex: '30' });
  const sidebar = box(48, 52, 312, 808, null, { zIndex: '20' });
  const layerCard = box(68, 116, 271, 109, sidebar);
  assert.equal(outlineLevel(layerCard, styleOf), 20);
  assert.equal(outlineLevel(menu, styleOf), 45);
  assert.equal(outlineLevel(box(0, 0, 10, 10), styleOf), 0);
  assert.ok(outlineLevel(layerCard, styleOf) < outlineLevel(menu, styleOf));
  const css = await readFile(new URL('../css/app.css', import.meta.url), 'utf8');
  assert.doesNotMatch(css.match(/\.workspace-walkthrough__highlight \{[^}]*\}/)[0], /z-index/);
});

test('the outline shows only the part of its target that shows', t => {
  globalThis.document = { body: null };
  t.after(() => { delete globalThis.document; });
  const list = box(48, 100, 312, 400, null, { overflowX: 'auto', overflowY: 'auto' });
  assert.deepEqual(visibleBounds(box(68, 120, 200, 50, list), pageWindow, styleOf), { left: 64, top: 116, right: 272, bottom: 174 });
  assert.equal(visibleBounds(box(68, 480, 200, 50, list), pageWindow, styleOf).bottom, 504);
  assert.equal(visibleBounds(box(68, 600, 200, 50, list), pageWindow, styleOf), null, 'scrolled out of its list');
  assert.equal(visibleBounds(box(-250, 120, 200, 50), pageWindow, styleOf), null, 'in a panel that slid away');
  assert.equal(visibleBounds(box(68, 120, 200, 50, null, { visibility: 'hidden' }), pageWindow, styleOf), null);
  assert.ok(visibleBounds(box(68, 600, 200, 50, list, { position: 'fixed' }), pageWindow, styleOf), 'fixed to the window, so not clipped');
  assert.equal(visibleBounds(undefined, pageWindow, styleOf), null);
});

test('the guide card keeps clear of what it explains', () => {
  const card = { width: 360, height: 240 };
  const place = (left, top, right, bottom) => cardPlace({ left, top, right, bottom }, card, pageWindow);
  assert.deepEqual(cardPlace(null, card, pageWindow), { place: 'bottom', right: 24 });
  assert.deepEqual(place(68, 116, 339, 225), { place: 'bottom', right: 24 });
  assert.deepEqual(place(646, 602, 1074, 852), { place: 'top', right: 24 });
  // A legend down the whole right side: the card goes beside it.
  assert.deepEqual(place(1077, 109, 1360, 860), { place: 'bottom', right: 299 });
  // The whole map leaves no clear place, so the card stays where it usually is.
  assert.deepEqual(place(352, 52, 1360, 860), { place: 'bottom', right: 24 });
});
