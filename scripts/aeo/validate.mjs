import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";

const categories = new Map([["workflow", 20], ["constraint", 15], ["comparison", 10], ["audience", 10], ["branded", 5]]);
const statuses = new Set(["completed", "failed", "skipped", "inconclusive"]);
const surfaces = new Set(["consumer", "api"]);
const gapTypes = new Set(["missing-answer", "insufficient-evidence", "crawl-index", "external-coverage", "product-mismatch", "unknown"]);
const outcomeTypes = new Set(["qualified_map_load", "artifact_created"]);
const outcomeResults = new Set(["success", "failure"]);
const referralCategories = new Set(["ai", "other", "direct/unknown"]);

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

/**
 * The category panel: unbranded "which tool" prompts, kept apart from the fixed
 * 60-question buyer panel. A prompt with no owner page names the gap instead.
 */
export function validateCategoryQuestions(document, buyerQuestionIds) {
  assert(document?.$schema === "gismap.aeo.category-questions.v1", "category questions have the wrong schema");
  string(document.panelVersion, "category panelVersion");
  assert(Array.isArray(document.questions) && document.questions.length, "category questions must be a non-empty list");
  const ids = new Set();
  for (const question of document.questions) {
    string(question.id, "category question id"); assert(question.id.startsWith("category-"), `${question.id} must start with category-`);
    assert(!ids.has(question.id) && !buyerQuestionIds.has(question.id), `duplicate question id: ${question.id}`); ids.add(question.id);
    for (const key of ["prompt", "intent"]) string(question[key], `${question.id}.${key}`);
    assert(!/gismap/i.test(question.prompt), `${question.id} must not name GISMap`);
    if (question.targetPage === null) string(question.gap, `${question.id}.gap`);
    else { string(question.targetPage, `${question.id}.targetPage`); assert(question.targetPage.startsWith("/"), `${question.id}.targetPage must be a site path`); }
    const overlap = question.overlapsBuyerQuestion;
    assert(overlap === null || buyerQuestionIds.has(overlap), `${question.id} overlaps unknown buyer question ${overlap}`);
  }
  return { questionIds: ids };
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

/** Sanitized Search Console aggregates only: no raw queries, user data or URLs. */
export function validateSearchConsole(document) {
  assert(document?.$schema === "gismap.aeo.search-console.v1" && Array.isArray(document.rows), "Search Console aggregates have the wrong schema");
  string(document.periodStart, "searchConsole.periodStart"); string(document.periodEnd, "searchConsole.periodEnd");
  const dimensions = new Set();
  for (const row of document.rows) {
    for (const key of ["pageId", "queryCluster"]) string(row[key], `searchConsole.${key}`);
    assert(typeof row.branded === "boolean", "searchConsole.branded must be boolean");
    for (const key of ["impressions", "clicks"]) assert(Number.isInteger(row[key]) && row[key] >= 0, `searchConsole.${key} must be a non-negative integer`);
    assert(typeof row.averagePosition === "number" || row.averagePosition === null, "searchConsole.averagePosition must be a number or null");
    assert(row.clicks <= row.impressions, "searchConsole.clicks cannot exceed impressions");
    const key = `${row.pageId}:${row.queryCluster}:${row.branded}`;
    assert(!dimensions.has(key), `duplicate Search Console aggregate: ${key}`); dimensions.add(key);
  }
  return { rows: document.rows.length };
}

/** Product outcomes are aggregate event counts, never sessions, users or raw event payloads. */
export function validateProductOutcomes(document) {
  assert(document?.$schema === "gismap.aeo.product-outcomes.v1" && Array.isArray(document.outcomes), "product outcomes have the wrong schema");
  string(document.periodStart, "productOutcomes.periodStart"); string(document.periodEnd, "productOutcomes.periodEnd");
  const dimensions = new Set();
  for (const row of document.outcomes) {
    string(row.pageId, "productOutcomes.pageId");
    assert(outcomeTypes.has(row.eventType) && outcomeResults.has(row.result) && referralCategories.has(row.referralCategory), "product outcome has an invalid enum");
    assert((row.exampleId === null || typeof row.exampleId === "string") && (row.artifactType === null || typeof row.artifactType === "string"), "product outcome optional fields must be strings or null");
    assert(Number.isInteger(row.count) && row.count >= 0, "product outcome count must be a non-negative integer");
    const key = [row.eventType, row.pageId, row.exampleId, row.artifactType, row.result, row.referralCategory].join(":");
    assert(!dimensions.has(key), `duplicate product outcome aggregate: ${key}`); dimensions.add(key);
  }
  return { outcomes: document.outcomes.length };
}

export async function validateRepository({ root = new URL("../../", import.meta.url), observationPath } = {}) {
  const resolve = (path) => new URL(path, root);
  const questions = await readJson(resolve("docs/aeo/buyer-questions.json"));
  const questionResult = validateQuestions(questions);
  const category = validateCategoryQuestions(await readJson(resolve("docs/aeo/category-questions.json")), questionResult.questionIds);
  validateFacts(await readJson(resolve("docs/aeo/product-facts.json")));
  validateInventory(await readJson(resolve("docs/aeo/page-inventory.json")), new Set([...questionResult.questionIds, ...category.questionIds]));
  if (observationPath) validateObservations(await readJson(observationPath), new Set([...questionResult.questionIds, ...category.questionIds]));
  return { questions: questions.questions.length, priorityQuestions: questionResult.priorityQuestions, categoryQuestions: category.questionIds.size };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try { console.log(JSON.stringify(await validateRepository({ observationPath: process.argv[2] }), null, 2)); }
  catch (error) { console.error(error.message); process.exitCode = 1; }
}
