import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { sendBetaInterest } from "../js/si-beta.js";

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), "utf8");
const apiBase = "https://api.example/api/v1";

test("Add a Server offers GISMap SI and links to the beta page", async () => {
  const ui = await read("js/ui.js");
  assert.match(ui, /<option value="gismap-si">GISMap SI \(beta\)<\/option>/);
  const section = ui.split('data-connection-config="gismap-si"')[1].split("</section>")[0];
  assert.match(section, /href="https:\/\/gismap\.online\/gismap-si\/" target="_blank" rel="noopener"/);
});

test("the beta page has the form, its script and a privacy link", async () => {
  const html = await read("gismap-si/index.html");
  for (const part of ['id="si-beta-form" method="post"', 'type="email"', 'src="../js/si-beta.js"', 'href="../privacy/"']) assert.ok(html.includes(part), `missing ${part}`);
  assert.match(await read("privacy/index.html"), /GISMap SI beta/);
});

test("a signup is posted as JSON, never in the address", async () => {
  const calls = [];
  await sendBetaInterest({ email: "a@example.com" }, { apiBase, fetch: async (...args) => { calls.push(args); return { ok: true }; } });
  const [[url, options]] = calls;
  assert.equal(url, `${apiBase}/beta-interest`);
  assert.equal(options.method, "POST");
  assert.deepEqual(JSON.parse(options.body), { email: "a@example.com", website: "" });
});

test("a failed signup says so", async () => {
  const send = (fetch) => sendBetaInterest({ email: "a@example.com" }, { apiBase, fetch });
  await assert.rejects(send(async () => { throw new TypeError("offline"); }), /not saved/);
  await assert.rejects(send(async () => ({ ok: false, status: 401 })), /not saved/);
  await assert.rejects(send(async () => ({ ok: false, status: 422 })), /Check the email/);
  await assert.rejects(send(async () => ({ ok: false, status: 429 })), /Too many/);
});
