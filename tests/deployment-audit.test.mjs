import assert from "node:assert/strict";
import test from "node:test";
import { AUDIT_RESOURCES, auditDeployment } from "../scripts/audit-deployment.mjs";

test("deployment audit requires current markers and canonical URLs", async () => {
  const textFor = (marker) => marker.source.replace(/^\^/, "").replaceAll("\\/", "/").replaceAll("\\?", "?").replaceAll("\\r?\\n", "\n").replaceAll("\\b", "");
  const bodies = new Map(AUDIT_RESOURCES.map(([path, type, marker, canonical]) => [path, type === "application/json" ? `{"apiVersion":"test","manifestVersion":"test","recipes":[]}` : type === "application/xml" ? "https://gismap.online/chatgpt-map-generator/" : `${canonical ? `<link rel="canonical" href="${canonical}">` : ""}${textFor(marker)}`]));
  const results = await auditDeployment("https://preview.example", { fetcher: async (url) => new Response(bodies.get(url.pathname), { status: 200, headers: { "content-type": url.pathname === "/sitemap.xml" ? "application/xml" : AUDIT_RESOURCES.find(([path]) => path === url.pathname)[1] } }) });
  assert.equal(results.length, AUDIT_RESOURCES.length);
  await assert.rejects(() => auditDeployment("https://preview.example", { fetcher: async () => new Response("old", { status: 200, headers: { "content-type": "text/html" } }) }), /current content marker/);
});
