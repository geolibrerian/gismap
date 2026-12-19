// Checks the `mcp` field of every prompt example against the live GISMap Online MCP
// server. The server can make an example when its link is a plain map link (no query
// string, so no embed) and the server's validator accepts the map in it; tours and
// field tasks are not maps, so there is nothing to send. The worked MCP example's
// maps are built again, and the links must be the ones on the page. Run by hand and from .github/workflows/mcp-coverage.yml,
// never on a push, so an outage of the server cannot block a site deploy.
// Usage: node scripts/check-mcp-coverage.mjs
// Exit codes: 0 agrees, 1 a value is wrong, 2 the server could not be asked.
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { mapSpec } from "../js/gismap-core.js";
import { AI_EXAMPLES } from "./ai-examples.mjs";
import { PROMPT_EXAMPLES } from "./ai-prompt-examples.mjs";

export const VALIDATE_URL = "https://mcp.gismap.online/api/v1/validate";
export const BUILD_URL = "https://mcp.gismap.online/api/v1/maps/build";

async function validateOnServer(spec, fetcher) {
  const response = await fetcher(VALIDATE_URL, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(spec), signal: AbortSignal.timeout(30000) });
  const result = await response.json().catch(() => null);
  if (typeof result?.valid !== "boolean") throw new Error(`${VALIDATE_URL} gave no verdict (HTTP ${response.status})`);
  return { able: result.valid, reason: result.valid ? "the server accepts the map" : `${result.error?.code || "refused"}: ${result.error?.message || "no reason given"}` };
}

/** Whether the server can make `link`, and why. Throws when the server gives no verdict. */
export async function serverCoverage(link, fetcher = fetch) {
  const { search, hash } = new URL(link);
  if (!hash.startsWith("#map=")) return { able: false, reason: `${hash.split("=")[0]} is not a map link` };
  const verdict = await validateOnServer(await mapSpec.decode(hash.slice("#map=".length)), fetcher);
  return verdict.able && search ? { able: false, reason: `the map is accepted, but the server cannot add ${search}` } : verdict;
}

/** Whether the server still returns exactly `link` for the map in it. */
async function sameLink(link, fetcher) {
  const spec = await mapSpec.decode(new URL(link).hash.slice("#map=".length));
  const response = await fetcher(BUILD_URL, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(spec), signal: AbortSignal.timeout(30000) });
  const result = await response.json().catch(() => null);
  if (!result?.shareUrl && !result?.error?.code) throw new Error(`${BUILD_URL} gave no verdict (HTTP ${response.status})`);
  if (result.error) return { able: false, reason: `${result.error.code}: ${result.error.message}` };
  return result.shareUrl === link ? { able: true, reason: "the server returns the link on the page" } : { able: false, reason: `the server now returns ${result.shareUrl}` };
}

/** One row per map checked: { name, expected, able, reason }. */
export async function checkCoverage({ examples = PROMPT_EXAMPLES, worked = AI_EXAMPLES, fetcher = fetch } = {}) {
  const items = [
    ...examples.map(({ slug, link, mcp }) => ({ name: slug, link, expected: mcp, check: serverCoverage })),
    ...worked.flatMap(({ slug, turns = [] }) => turns.map(({ link }, index) => ({ name: `${slug}, turn ${index + 1}`, link, expected: true, check: sameLink }))),
  ];
  const rows = [];
  for (const { name, link, expected, check } of items) rows.push({ name, expected, ...await check(link, fetcher) });
  return rows;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  try {
    const rows = await checkCoverage();
    const wrong = rows.filter((row) => row.able !== row.expected);
    for (const row of rows) console.log(`${row.able === row.expected ? "ok   " : "WRONG"} ${row.name}: ${row.able ? "yes" : "no"} (${row.reason})`);
    for (const row of wrong) console.error(`${row.name}: the site says ${row.expected}, but the server says ${row.able} (${row.reason})`);
    if (wrong.length) process.exitCode = 1;
    else console.log(`MCP coverage agrees for ${rows.length} maps and links.`);
  } catch (error) {
    console.error(`Could not check MCP coverage: ${error.message}`);
    process.exitCode = 2;
  }
}
