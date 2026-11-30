// Read-only deployment diagnostic. No zone settings or paid services are changed.
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';

export const MARKDOWN_PAGES = [
  ['/', 'GISMap Online'],
  ['/arcgis-feature-service-viewer/', 'FeatureServer'],
  ['/geojson-viewer/', 'GeoJSON'],
  ['/guides/ai-agents/', 'agent'],
];

export async function smokeMarkdown(base, { requireMarkdown = false, fetcher = fetch } = {}) {
  const origin = new URL(base);
  assert.ok(['http:', 'https:'].includes(origin.protocol) && !origin.username && !origin.password && origin.pathname === '/' && !origin.search && !origin.hash, 'Supply a deployment origin');
  const results = [];
  for (const [path, topic] of MARKDOWN_PAGES) {
    let negotiated = false;
    // Alternation catches obvious cross-variant cache contamination at one URL.
    for (const accept of ['text/html', 'text/markdown', 'text/html']) {
      const response = await fetcher(new URL(path, origin), {
        headers: { Accept: accept }, redirect: 'manual', signal: AbortSignal.timeout(15000),
      });
      assert.equal(response.status, 200, `${path}: HTTP ${response.status} for ${accept}`);
      const type = (response.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
      const body = await response.text();
      assert.ok(body.toLowerCase().includes(topic.toLowerCase()), `${path}: missing page topic for ${accept}`);
      if (accept === 'text/markdown' && type === 'text/markdown') {
        assert.doesNotMatch(body, /<!doctype\s+html|<html\b/i, `${path}: HTML mislabeled as Markdown`);
        assert.match(body, /^#{1,6}\s+\S/m, `${path}: missing Markdown heading`);
        assert.ok((response.headers.get('vary') || '').toLowerCase().split(',').map(s => s.trim()).includes('accept'), `${path}: missing Vary: Accept`);
        negotiated = true;
      } else {
        assert.equal(type, 'text/html', `${path}: expected HTML for ${accept}`);
        assert.match(body, /<html\b/i, `${path}: missing HTML document`);
      }
    }
    results.push({ path, markdown: negotiated ? 'available' : 'not-observed', html: 'available' });
  }
  if (requireMarkdown) assert.ok(results.every(row => row.markdown === 'available'), 'Markdown negotiation is not available on every checked page');
  return results;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2);
  if (!args[0] || args.slice(1).some(arg => arg !== '--require-markdown')) {
    console.error('Usage: node scripts/smoke-markdown.mjs <deployment-origin> [--require-markdown]');
    process.exitCode = 1;
  } else {
    try { console.log(JSON.stringify(await smokeMarkdown(args[0], { requireMarkdown: args.includes('--require-markdown') }), null, 2)); }
    catch (error) { console.error(error.message); process.exitCode = 1; }
  }
}
