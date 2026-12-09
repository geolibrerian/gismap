import assert from "node:assert/strict";
import test from "node:test";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { AUDIT_RESOURCES, PRIVATE_PATHS, PUBLISHED_SCHEMAS, auditDeployment } from "../scripts/audit-deployment.mjs";

test("deployment audit requires current markers and canonical URLs", async () => {
  const textFor = (marker) => marker.source.replace(/^\^/, "").replaceAll("\\/", "/").replaceAll("\\?", "?").replaceAll("\\r?\\n", "\n").replaceAll("\\b", "").replaceAll("\\.", ".").replace(/\$$/, "");
  const bodies = new Map(AUDIT_RESOURCES.map(([path, type, marker, canonical]) => [path, type === "application/json" ? `{"apiVersion":"test","manifestVersion":"test","recipes":[]}` : type === "application/xml" ? "https://gismap.online/chatgpt-map-generator/" : `${canonical ? `<link rel="canonical" href="${canonical}">` : ""}${textFor(marker)}`]));
  const site = (overrides = {}) => async (url) => {
    if (url.pathname in overrides) return new Response("exposed", { status: overrides[url.pathname] });
    if (PRIVATE_PATHS.includes(url.pathname)) return new Response("not found", { status: 404 });
    if (PUBLISHED_SCHEMAS.includes(url.pathname)) return new Response(JSON.stringify({ $schema: "https://json-schema.org/draft/2020-12/schema", $id: `https://gismap.online${url.pathname}` }), { status: 200, headers: { "content-type": "application/schema+json; charset=utf-8" } });
    return new Response(bodies.get(url.pathname), { status: 200, headers: { "content-type": url.pathname === "/sitemap.xml" ? "application/xml" : AUDIT_RESOURCES.find(([path]) => path === url.pathname)[1] } });
  };
  const results = await auditDeployment("https://preview.example", { fetcher: site() });
  assert.equal(results.length, AUDIT_RESOURCES.length + PUBLISHED_SCHEMAS.length + PRIVATE_PATHS.length);
  await assert.rejects(() => auditDeployment("https://preview.example", { fetcher: site({ "/.wrangler/cache/cf.json": 200 }) }), /\/\.wrangler\/cache\/cf\.json: private path must not be served/);
  await assert.rejects(() => auditDeployment("https://preview.example", { fetcher: site({ "/gismap-audit-missing-path-0f3c": 200 }) }), /private path must not be served/);
  const wrongId = async (url) => url.pathname === "/schemas/map-v1.schema.json" ? new Response(JSON.stringify({ $schema: "https://json-schema.org/draft/2020-12/schema", $id: "https://example.com/map.json" }), { headers: { "content-type": "application/schema+json" } }) : site()(url);
  await assert.rejects(() => auditDeployment("https://preview.example", { fetcher: wrongId }), /map-v1\.schema\.json: \$id does not match/);
  const plainJson = async (url) => url.pathname === "/schemas/map-v1.schema.json" ? new Response("{}", { headers: { "content-type": "text/html" } }) : site()(url);
  await assert.rejects(() => auditDeployment("https://preview.example", { fetcher: plainJson }), /map-v1\.schema\.json: unexpected content type/);
  await assert.rejects(() => auditDeployment("https://preview.example", { fetcher: async () => new Response("old", { status: 200, headers: { "content-type": "text/html" } }) }), /current content marker/);
});

// Minimal gitignore matching for the slash-free patterns .assetsignore uses.
function assetIgnored(path, lines) {
  let ignored = false;
  for (const line of lines) {
    const negate = line.startsWith("!");
    const pattern = negate ? line.slice(1) : line;
    assert.ok(!pattern.includes("/"), `.assetsignore: extend this test before using path patterns (${line})`);
    const regex = new RegExp(`^${pattern.replace(/[.+^${}()|[\]\\]/g, "\\$&").replaceAll("*", "[^/]*").replaceAll("?", "[^/]")}$`);
    if (path.split("/").some((segment) => regex.test(segment))) ignored = !negate;
  }
  return ignored;
}

test(".assetsignore keeps repository and tooling files off the public site", () => {
  const lines = readFileSync(new URL("../.assetsignore", import.meta.url), "utf8").split("\n").map((line) => line.trim()).filter((line) => line && !line.startsWith("#"));
  const tracked = execFileSync("git", ["ls-files", "-z"], { cwd: new URL("..", import.meta.url), encoding: "utf8" }).split("\0").filter(Boolean);
  const privatePaths = tracked.filter((path) => path === "wrangler.json" || path.split("/").some((segment) => segment.startsWith(".") && segment !== ".well-known"));
  assert.ok(privatePaths.length > 0);
  for (const path of [...privatePaths, ".git/config", ".env"]) assert.ok(assetIgnored(path, lines), `${path} would be served as a public asset`);
  for (const path of ["index.html", "llms.txt", "skills/gismap/SKILL.md", "api/manifest.json", ".well-known/security.txt"]) assert.ok(!assetIgnored(path, lines), `${path} must stay public`);
});

test("deployment audit markers match the checked-in files", () => {
  for (const [path, , marker, canonical] of AUDIT_RESOURCES) {
    const body = readFileSync(new URL(`..${path}${path.endsWith("/") ? "index.html" : ""}`, import.meta.url), "utf8");
    assert.match(body, marker, `${path}: marker is not in the checkout`);
    if (canonical) assert.match(body, new RegExp(`<link rel="canonical" href="${canonical.replaceAll("/", "\\/")}"\\s*\\/?>`), `${path}: canonical is not in the checkout`);
  }
  for (const path of PUBLISHED_SCHEMAS) {
    const schema = JSON.parse(readFileSync(new URL(`..${path}`, import.meta.url), "utf8"));
    assert.equal(schema.$id, `https://gismap.online${path}`, `${path}: $id does not match its public URL`);
  }
});

test("deployment audit covers every schema the agent entry points link to", () => {
  const sources = ["api/manifest.json", "api/capabilities.json", "api/catalog.json", "api/url-parameters.json", "llms.txt", "skills/gismap/SKILL.md"];
  const linked = new Set(sources.flatMap((file) => [...readFileSync(new URL(`../${file}`, import.meta.url), "utf8").matchAll(/schemas\/[a-z0-9-]+\.schema\.json/g)].map(([match]) => `/${match}`)));
  assert.deepEqual([...PUBLISHED_SCHEMAS].sort(), [...linked].sort());
});
