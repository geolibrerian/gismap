import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";

const categories = new Map([["workflow", 20], ["constraint", 15], ["comparison", 10], ["audience", 10], ["branded", 5]]);
const statuses = new Set(["completed", "failed", "skipped", "inconclusive"]);
const surfaces = new Set(["consumer", "api"]);
const gapTypes = new Set(["missing-answer", "insufficient-evidence", "crawl-index", "external-coverage", "product-mismatch", "unknown"]);

export async function readJson(path) {
  return JSON.parse(await readFile(path, "utf8"));
}

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

function string(value, label) {
  assert(typeof value === "string" && value.trim(), `${label} must be a non-empty string`);
}

export function validateQuestions(document) {
  assert(document?.$schema === "gismap.aeo.buyer-questions.v1", "buyer questions have the wrong schema");
  assert(Array.isArray(document.questions) && document.questions.length === 60, "buyer questions must contain exactly 60 records");
  const ids = new Set(); const totals = new Map(); let priority = 0;
  for (const question of document.questions) {
    string(question.id, "question id"); assert(!ids.has(question.id), `duplicate question id: ${question.id}`); ids.add(question.id);
    assert(categories.has(question.category), `invalid category for ${question.id}`); totals.set(question.category, (totals.get(question.category) || 0) + 1);
    for (const key of ["prompt", "googleQuery", "intent", "targetPage"]) string(question[key], `${question.id}.${key}`);
    assert(question.targetPage.startsWith("/"), `${question.id}.targetPage must be a site path`);
    assert(typeof question.priorityPanel === "boolean" && typeof question.discoveryNeutral === "boolean", `${question.id} panel flags must be booleans`);
    if (question.priorityPanel) { priority++; assert(question.discoveryNeutral && question.category !== "branded", `${question.id} priority question must be neutral and non-branded`); }
  }
  for (const [category, expected] of categories) assert(totals.get(category) === expected, `${category} must have ${expected} records`);
  assert(priority === 20, "buyer questions must have exactly 20 priority records");
  return { questionIds: ids, priorityQuestions: priority };
}

export function validateFacts(document) {
  assert(document?.$schema === "gismap.aeo.product-facts.v1" && Array.isArray(document.facts), "product facts have the wrong schema");
  const ids = new Set();
  for (const fact of document.facts) {
    for (const key of ["id", "wording", "scope", "source", "versionChecked", "limitations", "status"]) string(fact[key], `fact.${key}`);
    assert(!ids.has(fact.id), `duplicate fact id: ${fact.id}`); ids.add(fact.id);
    assert(["verified", "needs-verification", "unsupported"].includes(fact.status), `invalid status for ${fact.id}`);
    if (fact.status === "verified") string(fact.verifiedOn, `${fact.id}.verifiedOn`);
  }
  return { factIds: ids };
}

export function validateInventory(document, questionIds) {
  assert(document?.$schema === "gismap.aeo.page-inventory.v1" && Array.isArray(document.pages), "page inventory has the wrong schema");
  const urls = new Set();
  for (const page of document.pages) {
    string(page.url, "page url"); assert(/^https:\/\/gismap\.online\//.test(page.url), `invalid canonical URL: ${page.url}`); assert(!urls.has(page.url), `duplicate page URL: ${page.url}`); urls.add(page.url);
    for (const key of ["source", "primaryDecision", "previewStatus", "liveStatus", "metadataStatus", "incomingLinks"]) string(page[key], `${page.url}.${key}`);
    assert(typeof page.generatedOutput === "boolean", `${page.url}.generatedOutput must be boolean`);
    assert(Array.isArray(page.questionIds) && page.questionIds.length, `${page.url} needs question IDs`);
    for (const id of page.questionIds) assert(questionIds.has(id), `${page.url} references unknown question ${id}`);
  }
  return { pageUrls: urls };
}

export function validateObservations(document, questionIds) {
  assert(document?.$schema === "gismap.aeo.baseline-observations.v1" && Array.isArray(document.observations), "observations have the wrong schema");
  const unique = new Set();
  for (const record of document.observations) {
    for (const key of ["runId", "questionId", "product", "surface", "model", "retrievalMode", "locale", "observedAt", "status", "gapType"]) string(record[key], `observation.${key}`);
    assert(questionIds.has(record.questionId), `observation uses unknown question ${record.questionId}`);
    assert(surfaces.has(record.surface) && statuses.has(record.status) && gapTypes.has(record.gapType), `observation ${record.runId} has an invalid enum`);
    assert(Number.isInteger(record.repeat) && record.repeat > 0, `observation ${record.runId} repeat must be a positive integer`);
    assert(!Number.isNaN(Date.parse(record.observedAt)), `observation ${record.runId} observedAt must be an ISO date`);
    const key = `${record.product}:${record.questionId}:${record.repeat}:${record.panelVersion || document.panelVersion}`;
    assert(!unique.has(key), `duplicate observation: ${key}`); unique.add(key);
    for (const keyName of ["brandMention", "brandRecommended", "firstPartyCitation"]) assert(record[keyName] === true || record[keyName] === false || record[keyName] === null, `observation ${record.runId}.${keyName} must be true, false or null`);
    assert(Array.isArray(record.citationUrls) && Array.isArray(record.competitors) && Array.isArray(record.accuracyIssues), `observation ${record.runId} lists must be arrays`);
    if (record.status === "skipped") string(record.skipReason, `observation ${record.runId}.skipReason`);
    if (record.status === "completed") string(record.evidenceRef, `observation ${record.runId}.evidenceRef`);
  }
  return { observationCount: document.observations.length };
}

export async function validateRepository({ root = new URL("../../", import.meta.url), observationPath } = {}) {
  const resolve = (path) => new URL(path, root);
  const questions = await readJson(resolve("docs/aeo/buyer-questions.json"));
  const questionResult = validateQuestions(questions);
  validateFacts(await readJson(resolve("docs/aeo/product-facts.json")));
  validateInventory(await readJson(resolve("docs/aeo/page-inventory.json")), questionResult.questionIds);
  if (observationPath) validateObservations(await readJson(observationPath), questionResult.questionIds);
  return { questions: questions.questions.length, priorityQuestions: questionResult.priorityQuestions };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try { console.log(JSON.stringify(await validateRepository({ observationPath: process.argv[2] }), null, 2)); }
  catch (error) { console.error(error.message); process.exitCode = 1; }
}
