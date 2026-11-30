import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { baselineReport } from "../scripts/aeo/report.mjs";
import { validateFacts, validateInventory, validateObservations, validateQuestions } from "../scripts/aeo/validate.mjs";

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
