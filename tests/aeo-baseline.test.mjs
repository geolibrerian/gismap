import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { readdir } from "node:fs/promises";
import test from "node:test";
import { baselineReport, categoryReport, measurementReport } from "../scripts/aeo/report.mjs";
import { validateCategoryQuestions, validateFacts, validateInventory, validateObservations, validateProductOutcomes, validateQuestions, validateSearchConsole } from "../scripts/aeo/validate.mjs";

const json = async (path) => JSON.parse(await readFile(new URL(path, import.meta.url), "utf8"));

test("AEO registers define a complete, neutral priority panel", async () => {
  const questions = await json("../docs/aeo/buyer-questions.json");
  const result = validateQuestions(questions);
  assert.equal(result.priorityQuestions, 20);
  validateFacts(await json("../docs/aeo/product-facts.json"));
  const category = validateCategoryQuestions(await json("../docs/aeo/category-questions.json"), result.questionIds);
  validateInventory(await json("../docs/aeo/page-inventory.json"), new Set([...result.questionIds, ...category.questionIds]));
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
  assert.equal(rows.length, 11, "ten review opportunities plus the header");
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

test("AEO category panel stays unbranded and reports share of voice", async () => {
  const questions = await json("../docs/aeo/buyer-questions.json");
  const category = await json("../docs/aeo/category-questions.json");
  const { questionIds } = validateQuestions(questions);
  const { questionIds: categoryIds } = validateCategoryQuestions(category, questionIds);
  assert.equal(categoryIds.size, 20);
  const example = await json("../docs/aeo/category-observations.example.json");
  assert.match(categoryReport(category, questions, example), /Unbranded mention rate: not observed \(0\/0\)/);
  const base = example.observations[0];
  const answer = (repeat, product, brandMention, competitors) => ({ ...base, runId: `run-${repeat}`, repeat, product, status: "completed", evidenceRef: "private/ref", brandMention, brandRecommended: false, firstPartyCitation: false, competitors });
  const observed = { ...example, observations: [answer(1, "ChatGPT", false, ["Google My Maps", "uMap", "Felt"]), answer(2, "ChatGPT", true, ["Google My Maps"]), answer(3, "Perplexity", false, ["Felt"])] };
  const report = categoryReport(category, questions, observed);
  assert.match(report, /Unbranded mention rate: 33\.3% \(1\/3\)/);
  assert.match(report, /ChatGPT: mentioned 50\.0% \(1\/2\)/);
  assert.match(report, /- Felt: 66\.7% \(2\/3\)\n- Google My Maps: 66\.7% \(2\/3\)\n- GISMap Online: 33\.3% \(1\/3\)/);
  const branded = structuredClone(category); branded.questions[0].prompt = "Is GISMap Online a good map tool?";
  assert.throws(() => validateCategoryQuestions(branded, questionIds), /must not name GISMap/);
  const buyerObservation = structuredClone(example); buyerObservation.observations[0].questionId = "workflow-featureserver-share";
  assert.throws(() => categoryReport(category, questions, buyerObservation), /unknown question/);
});
