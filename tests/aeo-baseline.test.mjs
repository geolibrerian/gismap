import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { readdir } from "node:fs/promises";
import test from "node:test";
import { baselineReport, measurementReport } from "../scripts/aeo/report.mjs";
import { validateFacts, validateInventory, validateObservations, validateProductOutcomes, validateQuestions, validateSearchConsole } from "../scripts/aeo/validate.mjs";

const json = async (path) => JSON.parse(await readFile(new URL(path, import.meta.url), "utf8"));

test("AEO registers define a complete, neutral priority panel", async () => {
  const questions = await json("../docs/aeo/buyer-questions.json");
  const result = validateQuestions(questions);
  assert.equal(result.priorityQuestions, 20);
  validateFacts(await json("../docs/aeo/product-facts.json"));
  validateInventory(await json("../docs/aeo/page-inventory.json"), result.questionIds);
  assert.equal(questions.questions.filter(question => question.category === "branded" && question.priorityPanel).length, 0);
});

test("AEO observations preserve nulls and report zero baselines honestly", async () => {
  const questions = await json("../docs/aeo/buyer-questions.json");
  const records = await json("../docs/aeo/baseline-observations.example.json");
  const { questionIds } = validateQuestions(questions);
  validateObservations(records, questionIds);
  const report = baselineReport(questions, records);
  assert.match(report, /Mention rate: not observed \(0\/0\)/);
  assert.match(report, /Skipped: 1/);
  const broken = structuredClone(records); broken.observations[0].status = "completed"; broken.observations[0].evidenceRef = null;
  assert.throws(() => validateObservations(broken, questionIds), /evidenceRef/);
});

test("AEO external-coverage preparation is review-only and disclosure-ready", async () => {
  const csv = await readFile(new URL("../docs/aeo/external-coverage.csv", import.meta.url), "utf8");
  const rows = csv.trim().split("\n");
  assert.equal(rows.length, 6, "five review opportunities plus the header");
  assert.match(rows[0], /source_url.*citation_evidence.*disclosure_needed.*status/);
  for (const row of rows.slice(1)) {
    assert.match(row, /Baseline pending; do not infer that this source cites GISMap Online\.|No outreach or post has been made\.|No external listing has been changed\.|No dataset page has been contacted or edited\./);
    assert.match(row, /Yes:|source-review/);
  }
  const drafts = await readdir(new URL("../docs/aeo/contribution-drafts/", import.meta.url));
  assert.equal(drafts.filter(name => name.endsWith(".md")).length, 3);
});

test("AEO aggregate reporting keeps Google and product outcomes distinct", async () => {
  const questions = await json("../docs/aeo/buyer-questions.json");
  const observations = await json("../docs/aeo/baseline-observations.example.json");
  const searchConsole = { $schema: "gismap.aeo.search-console.v1", periodStart: "2026-11-01", periodEnd: "2026-11-30", rows: [{ pageId: "/online-gis/", queryCluster: "online-gis", branded: false, impressions: 20, clicks: 4, averagePosition: 8.5 }] };
  const productOutcomes = { $schema: "gismap.aeo.product-outcomes.v1", periodStart: "2026-11-01", periodEnd: "2026-11-30", outcomes: [{ eventType: "qualified_map_load", pageId: "/online-gis/", exampleId: null, artifactType: null, result: "success", referralCategory: "ai", count: 3 }] };
  validateSearchConsole(searchConsole); validateProductOutcomes(productOutcomes);
  const report = measurementReport({ questions, observations, searchConsole, productOutcomes });
  assert.match(report, /## Google Search Console[\s\S]*Impressions: 20/);
  assert.match(report, /## Product outcomes[\s\S]*Successful events: 3/);
  const duplicate = structuredClone(productOutcomes); duplicate.outcomes.push({ ...duplicate.outcomes[0] });
  assert.throws(() => validateProductOutcomes(duplicate), /duplicate product outcome/);
});
