// Read-only post-deployment audit. It proves only the HTTP responses observed
// at the supplied origin; crawler identity and index inclusion need separate
// evidence from the relevant provider/edge logs.
import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";

export const AUDIT_RESOURCES = Object.freeze([
  ["/", "text/html", /GISMap Online – Free GIS &amp; AI Interactive Map Generator/, "https://gismap.online/"],
  ["/robots.txt", "text/plain", /^Sitemap: https:\/\/gismap\.online\/sitemap\.xml$/m],
  ["/llms.txt", "text/plain", /^# GISMap Online/m],
  ["/llms-full.txt", "text/plain", /^# GISMap Online/m],
  ["/sitemap.xml", "application/xml", /https:\/\/gismap\.online\/chatgpt-map-generator\//],
  ["/skills/", "text/html", /<h1>GISMap Online Agent Skill<\/h1>/, "https://gismap.online/skills/"],
  ["/skills/gismap/SKILL.md", "text/plain", /^---\r?\nname: gismap/m],
  ["/api/capabilities.json", "application/json", /"apiVersion"/],
  ["/api/manifest.json", "application/json", /"manifestVersion"/],
  ["/api/agent-recipes/index.json", "application/json", /"recipes"/],
  ["/examples/", "text/html", /<h1>Open useful spatial data in one click\.<\/h1>/, "https://gismap.online/examples/"],
  ["/guides/", "text/html", /<h1>Open spatial data without desktop GIS\.<\/h1>/, "https://gismap.online/guides/"],
  ["/guides/ai-agents/", "text/html", /<h1>Making maps with an AI agent<\/h1>/, "https://gismap.online/guides/ai-agents/"],
  ["/chatgpt-map-generator/", "text/html", /How can I create an interactive map with ChatGPT\?/, "https://gismap.online/chatgpt-map-generator/"],
  ["/claude-map-generator/", "text/html", /Can Claude create interactive maps\?/, "https://gismap.online/claude-map-generator/"],
  ["/ai-gis/", "text/html", /What GIS tools can AI agents use\?/, "https://gismap.online/ai-gis/"],
  ["/interactive-map-maker/", "text/html", /Is there a free tool for making interactive web maps\?/, "https://gismap.online/interactive-map-maker/"],
  ["/animated-map-maker/", "text/html", /How can I create an animated geographic map\?/, "https://gismap.online/animated-map-maker/"],
  ["/arcgis-rest-service-viewer/", "text/html", /How can I visualize an ArcGIS REST service in a browser\?/, "https://gismap.online/arcgis-rest-service-viewer/"],
  ["/arcgis-feature-service-viewer/", "text/html", /How can I visualize an ArcGIS REST feature service\?/, "https://gismap.online/arcgis-feature-service-viewer/"],
  ["/es/", "text/html", /<html lang="es">/, "https://gismap.online/es/"],
  ["/es/creador-de-mapas-interactivos/", "text/html", /¿Hay una herramienta gratuita para crear mapas web interactivos\?/, "https://gismap.online/es/creador-de-mapas-interactivos/"],
  ["/pt-br/", "text/html", /<html lang="pt-BR">/, "https://gismap.online/pt-br/"],
  ["/fr/", "text/html", /<html lang="fr">/, "https://gismap.online/fr/"],
  ["/fr/createur-de-cartes-interactives/", "text/html", /Existe-t-il un outil gratuit pour créer des cartes web interactives/, "https://gismap.online/fr/createur-de-cartes-interactives/"],
  ["/pt-br/criador-de-mapas-interativos/", "text/html", /Existe uma ferramenta gratuita para criar mapas web interativos\?/, "https://gismap.online/pt-br/criador-de-mapas-interativos/"],
]);

// Schemas that the API manifests, llms.txt or the agent skill link to (AEO2-03).
// Each must be served as JSON Schema whose $id is its own public URL.
export const PUBLISHED_SCHEMAS = Object.freeze([
  "/schemas/agent-command-v1.schema.json",
  "/schemas/agent-recipe-v1.schema.json",
  "/schemas/application-state-v1.schema.json",
  "/schemas/briefing-v1.schema.json",
  "/schemas/layer-style-v1.schema.json",
  "/schemas/map-v1.schema.json",
  "/schemas/renderer-v1.schema.json",
]);

// Repository, editor and tooling paths that must never be served (AEO2-05).
// Any 2xx fails the audit; 403 from the WAF or 404 from the asset server both
// pass. The last entry guards against a fallback that answers 200 for anything.
export const PRIVATE_PATHS = Object.freeze([
  "/.git/config",
  "/.git/HEAD",
  "/.env",
  "/.gitignore",
  "/.assetsignore",
  "/.claude/launch.json",
  "/.github/workflows/test.yml",
  "/.idea/misc.xml",
  "/.wrangler/cache/cf.json",
  "/wrangler.json",
  "/gismap-audit-missing-path-0f3c",
]);

export async function auditDeployment(base, { fetcher = fetch } = {}) {
  const origin = new URL(base);
  assert.ok(["http:", "https:"].includes(origin.protocol) && !origin.username && !origin.password && origin.pathname === "/" && !origin.search && !origin.hash, "Supply a deployment origin such as https://gismap.online");
  const results = [];
  for (const [path, contentType, marker, canonical] of AUDIT_RESOURCES) {
    const response = await fetcher(new URL(path, origin), { redirect: "manual", signal: AbortSignal.timeout(30000) });
    const body = await response.text();
    assert.equal(response.status, 200, `${path}: expected HTTP 200, got ${response.status}`);
    assert.match(response.headers.get("content-type") || "", new RegExp(`^${contentType.replace("/", "\\/")}(?:;|$)`, "i"), `${path}: unexpected content type`);
    assert.match(body, marker, `${path}: expected current content marker was not found`);
    if (contentType === "application/json") assert.doesNotThrow(() => JSON.parse(body), `${path}: invalid JSON`);
    if (canonical) assert.match(body, new RegExp(`<link rel="canonical" href="${canonical.replaceAll("/", "\\/")}"\\s*\\/?>(?:\\s*)`), `${path}: canonical does not match`);
    results.push({ path, status: response.status, contentType: response.headers.get("content-type"), cacheControl: response.headers.get("cache-control"), etag: response.headers.get("etag"), lastModified: response.headers.get("last-modified") });
  }
  for (const path of PUBLISHED_SCHEMAS) {
    const response = await fetcher(new URL(path, origin), { redirect: "manual", signal: AbortSignal.timeout(30000) });
    const body = await response.text();
    assert.equal(response.status, 200, `${path}: expected HTTP 200, got ${response.status}`);
    assert.match(response.headers.get("content-type") || "", /^application\/schema\+json(?:;|$)/i, `${path}: unexpected content type`);
    let schema;
    assert.doesNotThrow(() => { schema = JSON.parse(body); }, `${path}: invalid JSON`);
    assert.equal(schema.$id, `https://gismap.online${path}`, `${path}: $id does not match its public URL`);
    assert.match(String(schema.$schema), /^https:\/\/json-schema\.org\//, `${path}: missing JSON Schema dialect`);
    results.push({ path, status: response.status, contentType: response.headers.get("content-type"), cacheControl: response.headers.get("cache-control"), etag: response.headers.get("etag"), lastModified: response.headers.get("last-modified") });
  }
  for (const path of PRIVATE_PATHS) {
    const response = await fetcher(new URL(path, origin), { redirect: "manual", signal: AbortSignal.timeout(30000) });
    await response.body?.cancel();
    assert.ok(response.status >= 400, `${path}: private path must not be served, got HTTP ${response.status}`);
    results.push({ path, status: response.status, private: true });
  }
  return results;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (!process.argv[2]) { console.error("Usage: node scripts/audit-deployment.mjs https://deployment.example"); process.exitCode = 2; }
  else auditDeployment(process.argv[2]).then((results) => console.log(JSON.stringify(results, null, 2))).catch((error) => { console.error(`Deployment audit failed: ${error.message}`); process.exitCode = 1; });
}
