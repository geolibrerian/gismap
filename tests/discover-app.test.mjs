import test from 'node:test';
import assert from 'node:assert/strict';
// Pages link relative to themselves; these checks read them as root paths.
import { rootLinksHtml } from "../scripts/relative-links.mjs";
import { readFile } from 'node:fs/promises';

const routes = ['/', '/examples/3d-strata/', '/engines/', '/learn/', '/ai/', '/data/', '/demos/', '/embed/', '/save-share/', '/news/', '/about/', '/get-involved/'];

test('Discover is a standalone static application with all public routes', async () => {
  const root = new URL('../discover/', import.meta.url);
  for (const route of routes) {
    const file = route === '/' ? 'index.html' : `${route.slice(1)}index.html`;
    const page = rootLinksHtml(`discover/${file}`, await readFile(new URL(file, root), 'utf8'));
    assert.match(page, /<main(?:\s|>)/, route);
    assert.match(page, /\/css\/content\.css\?v=/, route);
    // Discover loads no mapping libraries (it may still name them in its copy).
    assert.doesNotMatch(page, /<(?:script|link)\b[^>]*(?:src|href)="[^"]*(?:js\.arcgis\.com|maplibre|three\.module|duckdb)/i, route);
  }
});

test('Discover stays separate from the mapping workspace and is linked from it', async () => {
  const [workspace, sitemap, manifest, featured] = await Promise.all([
    readFile(new URL('../index.html', import.meta.url), 'utf8').then((html) => rootLinksHtml('index.html', html)),
    readFile(new URL('../sitemap.xml', import.meta.url), 'utf8'),
    readFile(new URL('../discover/content/collections.json', import.meta.url), 'utf8'),
    readFile(new URL('../discover/content/featured.json', import.meta.url), 'utf8'),
  ]);
  assert.match(workspace, /class="menu-bar__discover" href="\/discover\/"/);
  assert.match(workspace, /target="_blank" rel="noopener"/);
  assert.match(sitemap, /https:\/\/gismap\.online\/discover\//);
  assert.equal(JSON.parse(manifest).version, 1);
  const entries = JSON.parse(featured);
  assert.equal(entries.version, 1);
  assert.ok(entries.featured.length >= 4);
  assert.ok(entries.featured.every((item) => item.title && item.href?.startsWith('/')));
});

test('Examples lead with visual, styled map starting points', async () => {
  const page = await readFile(new URL('../examples/index.html', import.meta.url), 'utf8');
  assert.match(page, /example-art--fire/);
  assert.match(page, /Open styled map/);
  assert.match(page, /cinematic-ready/);
  assert.match(page, /engine=arcgis/);
  assert.match(page, /engine=maplibre/);
});

test('Map engine guide explains MapLibre basemap cartography without conflating it with data styling', async () => {
  const page = await readFile(new URL('../discover/engines/index.html', import.meta.url), 'utf8');
  assert.match(page, /MapLibre cartography/);
  assert.match(page, /Match Interface Skin/);
  assert.match(page, /Basemap controls never recolor your features/);
});

test('Embed guide distinguishes maps, briefings, and tours with public-source safeguards', async () => {
  const page = await readFile(new URL('../discover/embed/index.html', import.meta.url), 'utf8');
  assert.match(page, /Configured web map/);
  assert.match(page, /Briefing/);
  assert.match(page, /Guided tour/);
  assert.match(page, /Only public remote layers/);
  assert.match(page, /Keep the generated URL intact/);
});

test('Save and share guide covers every format and states what each leaves out', async () => {
  const page = await readFile(new URL('../discover/save-share/index.html', import.meta.url), 'utf8');
  for (const id of ['browser', 'files', 'links', 'qr', 'smart-map', 'pdf']) {
    assert.ok(page.includes(`<section id="${id}">`), `missing ${id}`);
    assert.ok(page.includes(`href="#${id}"`), `${id} is not linked from the format table`);
  }
  assert.match(page, /A browser save is not a backup/);
  assert.match(page, /What stays behind/);
  assert.match(page, /Send the original/);
  // The guide names menu items, so they must exist in the app.
  const app = await readFile(new URL('../index.html', import.meta.url), 'utf8');
  for (const label of ['Save project', 'Select project', 'Download project…', 'Copy share link', 'Share map link &amp; QR…', 'Import project, tour, or Smart Image', 'Open from a photo or QR code…']) {
    assert.ok(page.includes(label), `guide lacks ${label}`);
    assert.ok(app.includes(`>${label}</button>`), `app lacks ${label}`);
  }
});

test('the Discover examples moved to /examples/, which redirects and links everywhere point to', async () => {
  const read = (path) => readFile(new URL(`../${path}`, import.meta.url), 'utf8');
  const [redirects, stub, examples] = await Promise.all([read('_redirects'), read('discover/examples/index.html'), read('examples/index.html')]);
  assert.match(redirects, /^\/discover\/examples\/ \/examples\/ 301$/m);
  assert.match(stub, /<link rel="canonical" href="https:\/\/gismap\.online\/examples\/">/);
  assert.match(stub, /http-equiv="refresh" content="0; url=\.\.\/\.\.\/examples\/"/);
  for (const id of ['maps', 'ai', 'workflows', 'engines', 'data-connections', 'catalog', 'guides']) {
    assert.match(examples, new RegExp(`<section id="${id}"`), id);
    assert.match(examples, new RegExp(`<a href="#${id}">`), `jump link to ${id}`);
  }
  for (const title of ['Historical Quakes', 'California fires by decade', 'Arizona rock by age', 'Central Oxnard population report', 'Wildfire symbols', 'Which engine should I use?']) assert.ok(examples.includes(`<h3>${title}</h3>`), title);
  for (const page of ['discover/index.html', 'discover/data/index.html', 'index.html', 'skills/index.html']) {
    assert.doesNotMatch(rootLinksHtml(page, await read(page)), /href="\/discover\/examples\/"/, page);
  }
});

test('the AI page tells the AI-native story and links every recipe, worked example and AI guide', async () => {
  const { readdir } = await import('node:fs/promises');
  const { AI_EXAMPLES } = await import('../scripts/ai-examples.mjs');
  const { GUIDE_TOPICS } = await import('../scripts/site-outputs.mjs');
  const { SITE_NAV, currentSection } = await import('../scripts/site-chrome.mjs');
  const html = rootLinksHtml('discover/ai/index.html', await readFile(new URL('../discover/ai/index.html', import.meta.url), 'utf8'));
  const has = (href) => assert.ok(html.includes(`href="${href}"`), href);
  for (const entry of await readdir(new URL('../agent-recipes/', import.meta.url), { withFileTypes: true })) if (entry.isDirectory()) has(`/agent-recipes/${entry.name}/`);
  for (const example of AI_EXAMPLES) has(`/examples/ai/${example.slug}/`);
  for (const path of GUIDE_TOPICS.find((topic) => topic.id === 'ai-guides').guides) has(path);
  for (const href of ['https://mcp.gismap.online/', '/skills/', '/agent-recipes/', '/guides/ai-agents/', '/ai-arcgis-map-generator/', '/ai-connection-guide/', '/llms.txt', '/philosophy/#app-in-ai', '/discover/ai/publish-with-gismap-si/', '/examples/ai/mcp-earthquakes/', '/guides/languages/', '/es/']) has(href);
  for (const id of ['how', 'mcp', 'connect', 'recipes', 'made-with-ai', 'guides', 'languages', 'publish']) assert.match(html, new RegExp(`<section id="${id}">`), id);
  assert.ok(SITE_NAV.some(([href, label]) => href === '/discover/ai/' && label === 'AI'), 'the header links the AI page');
  for (const path of ['/discover/ai/', '/agent-recipes/vibe-map/', '/skills/']) assert.equal(currentSection(path), '/discover/ai/', path);
});

test('the languages tutorial covers the interface, links in a language, layer labels and basemap names', async () => {
  const html = rootLinksHtml('guides/languages/index.html', await readFile(new URL('../guides/languages/index.html', import.meta.url), 'utf8'));
  for (const heading of ['Switch the interface language', 'Open or share a link in a language', 'Label your layers in a language', 'Basemap place names']) assert.ok(html.includes(`<h2>${heading}</h2>`), heading);
  // The steps name the app's own labels, so they stay true to the interface.
  const [menu, settings, ui, labels] = await Promise.all(['locales/en/menu.json', 'locales/en/settings.json', 'js/ui.js', 'js/label-editor.js'].map((path) => readFile(new URL(`../${path}`, import.meta.url), 'utf8')));
  assert.match(menu, /"layoutDisplay": "Layout & display…"/);
  assert.match(settings, /"language": "Language"/);
  assert.match(ui, /data-layer-action="labels"[^>]*>Labels/);
  assert.match(labels, /Show labels for this layer/);
  assert.ok(html.includes('href="/?lang=es"'));
  assert.match(html, /not available yet/, 'says basemap label language is not offered yet');
});

test('every mode has a step-by-step guide that links its in-app tutorial and agent recipe, listed on Learn', async () => {
  const read = async (path) => rootLinksHtml(path, await readFile(new URL(`../${path}`, import.meta.url), 'utf8'));
  const { SITE_NAV, currentSection } = await import('../scripts/site-chrome.mjs');
  const learn = await read('discover/learn/index.html');
  const modes = {
    'interactive-map': ['/agent-recipes/interactive-map/'],
    briefings: ['/agent-recipes/interactive-briefing/', '/?briefingExample=historical-quakes&amp;tutorial=1'],
    tours: ['/agent-recipes/geographic-tour/', '/?workflow=tours'],
    cinematic: ['/animated-map-maker/'],
  };
  for (const [slug, links] of Object.entries(modes)) {
    const guide = await read(`guides/${slug}/index.html`);
    assert.ok(guide.includes('href="/discover/learn/"'), `${slug} links Learn`);
    for (const href of links) assert.ok(guide.includes(`href="${href}"`), `${slug} links ${href}`);
    assert.ok(learn.includes(`href="/guides/${slug}/"`), `Learn lists ${slug}`);
    assert.equal(currentSection(`/guides/${slug}/`), '/discover/learn/');
  }
  assert.ok(SITE_NAV.some(([href, label]) => href === '/discover/learn/' && label === 'Tutorials'), 'the header links Tutorials');
  assert.match(learn, /<section id="modes">/);
});
