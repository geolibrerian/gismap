import assert from 'node:assert/strict';
import test from 'node:test';
import { MARKDOWN_PAGES, smokeMarkdown } from '../scripts/smoke-markdown.mjs';

const fixture = ({ enabled = true, vary = 'Accept', mislabeled = false, contaminate = false, status = 200 } = {}) => {
  let lastWasMarkdown = false;
  return async (url, { headers }) => {
    const topic = MARKDOWN_PAGES.find(([path]) => path === url.pathname)[1];
    const markdown = enabled && (headers.Accept === 'text/markdown' || (contaminate && lastWasMarkdown));
    lastWasMarkdown = headers.Accept === 'text/markdown';
    return new Response(markdown && !mislabeled ? `# ${topic}\nUseful page content.` : `<!doctype html><html><h1>${topic}</h1></html>`, {
      status, headers: { 'Content-Type': markdown ? 'text/markdown; charset=utf-8' : 'text/html', Vary: vary },
    });
  };
};

test('Markdown diagnostic distinguishes unavailable conversion from successful negotiation', async () => {
  const result = await smokeMarkdown('https://preview.example', { fetcher: fixture(), requireMarkdown: true });
  assert.equal(result.length, MARKDOWN_PAGES.length);
  assert.ok(result.every(row => row.markdown === 'available'));
  const unavailable = await smokeMarkdown('https://preview.example', { fetcher: fixture({ enabled: false }) });
  assert.ok(unavailable.every(row => row.markdown === 'not-observed'));
  await assert.rejects(smokeMarkdown('https://preview.example', { fetcher: fixture({ enabled: false }), requireMarkdown: true }), /not available/);
});

test('Markdown diagnostic rejects wrong bodies, status, missing variant headers and cache contamination', async () => {
  for (const [options, error] of [
    [{ vary: '' }, /Vary/], [{ mislabeled: true }, /mislabeled/],
    [{ contaminate: true }, /expected HTML/], [{ status: 403 }, /HTTP 403/],
  ]) await assert.rejects(smokeMarkdown('https://preview.example', { fetcher: fixture(options) }), error);
  await assert.rejects(smokeMarkdown('https://preview.example/private', { fetcher: fixture() }), /origin/);
});
