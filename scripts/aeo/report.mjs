import { pathToFileURL } from "node:url";
import { readJson, validateCategoryQuestions, validateObservations, validateProductOutcomes, validateQuestions, validateSearchConsole } from "./validate.mjs";

const rate = (numerator, denominator) => denominator ? `${((numerator / denominator) * 100).toFixed(1)}% (${numerator}/${denominator})` : "not observed (0/0)";

export function baselineReport(questions, observations) {
  const { questionIds } = validateQuestions(questions);
  validateObservations(observations, questionIds);
  const completed = observations.observations.filter(record => record.status === "completed");
  const neutral = completed.filter(record => questions.questions.find(question => question.id === record.questionId)?.discoveryNeutral);
  const branded = completed.filter(record => questions.questions.find(question => question.id === record.questionId)?.category === "branded");
  const skips = observations.observations.filter(record => record.status === "skipped").length;
  const failures = observations.observations.filter(record => record.status === "failed").length;
  const mentions = neutral.filter(record => record.brandMention === true).length;
  const recommendations = neutral.filter(record => record.brandRecommended === true).length;
  const citations = neutral.filter(record => record.firstPartyCitation === true).length;
  return [
    "# GISMap Online AEO baseline report",
    "",
    `Panel: ${observations.panelVersion || questions.panelVersion}`,
    `Completed neutral observations: ${neutral.length}`,
    `Branded factual observations: ${branded.length}`,
    `Skipped: ${skips}; failed: ${failures}; total records: ${observations.observations.length}`,
    "",
    "## Neutral discovery panel",
    "",
    `- Mention rate: ${rate(mentions, neutral.length)}`,
    `- Recommendation rate: ${rate(recommendations, neutral.length)}`,
    `- First-party citation rate: ${rate(citations, neutral.length)}`,
    "",
    "This report treats missing, skipped and failed observations separately. It does not infer recommendation rank, Google performance, activation, causation or total AI influence.",
  ].join("\n");
}

/**
 * The category panel asks "which tool?" without naming GISMap Online, so the
 * useful measures are whether it is named at all, per answer engine, and which
 * tools are named instead (share of voice across completed answers).
 */
export function categoryReport(categoryQuestions, buyerQuestions, observations) {
  const { questionIds } = validateQuestions(buyerQuestions);
  const category = validateCategoryQuestions(categoryQuestions, questionIds);
  validateObservations(observations, category.questionIds);
  const completed = observations.observations.filter(record => record.status === "completed");
  const count = (records, field) => records.filter(record => record[field] === true).length;
  const products = [...new Set(completed.map(record => record.product))].sort();
  const named = new Map();
  for (const record of completed) for (const name of new Set(record.competitors.map(value => String(value).trim()).filter(Boolean))) named.set(name, (named.get(name) || 0) + 1);
  const voices = [["GISMap Online", count(completed, "brandMention")], ...named].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  const asked = new Set(completed.map(record => record.questionId));
  const unasked = categoryQuestions.questions.filter(question => !asked.has(question.id)).length;
  return [
    "# GISMap Online AEO category report",
    "",
    `Panel: ${observations.panelVersion || categoryQuestions.panelVersion}`,
    `Completed observations: ${completed.length}; prompts without a completed observation: ${unasked}`,
    `Skipped: ${observations.observations.filter(record => record.status === "skipped").length}; failed: ${observations.observations.filter(record => record.status === "failed").length}`,
    "",
    "## All answer engines",
    "",
    `- Unbranded mention rate: ${rate(count(completed, "brandMention"), completed.length)}`,
    `- Recommendation rate: ${rate(count(completed, "brandRecommended"), completed.length)}`,
    `- First-party citation rate: ${rate(count(completed, "firstPartyCitation"), completed.length)}`,
    "",
    "## By answer engine",
    "",
    ...(products.length ? products.map(product => { const rows = completed.filter(record => record.product === product); return `- ${product}: mentioned ${rate(count(rows, "brandMention"), rows.length)}, recommended ${rate(count(rows, "brandRecommended"), rows.length)}`; }) : ["- No completed observations."]),
    "",
    "## Share of voice (answers naming each tool)",
    "",
    ...voices.slice(0, 15).map(([name, answers]) => `- ${name}: ${rate(answers, completed.length)}`),
    "",
    "Share of voice counts answers that name a tool, not its rank in the answer. Consumer interfaces and APIs can differ; compare like with like.",
  ].join("\n");
}

const sum = (rows, field) => rows.reduce((total, row) => total + row[field], 0);

export function measurementReport({ questions, observations, searchConsole = null, productOutcomes = null }) {
  const sections = [baselineReport(questions, observations)];
  if (searchConsole) {
    validateSearchConsole(searchConsole);
    const rows = searchConsole.rows;
    const nonBranded = rows.filter(row => !row.branded);
    const impressions = sum(rows, "impressions"), clicks = sum(rows, "clicks");
    sections.push(["## Google Search Console", "", `Period: ${searchConsole.periodStart} to ${searchConsole.periodEnd}`, `- Impressions: ${impressions}`, `- Clicks: ${clicks}`, `- CTR: ${rate(clicks, impressions)}`, `- Non-branded rows: ${nonBranded.length}`, "Google AI-feature appearances are not reported as a separate Search Console metric. These aggregates do not establish AI visibility or causation."].join("\n"));
  }
  if (productOutcomes) {
    validateProductOutcomes(productOutcomes);
    const rows = productOutcomes.outcomes;
    const successes = rows.filter(row => row.result === "success");
    const failures = rows.filter(row => row.result === "failure");
    const aiSuccesses = successes.filter(row => row.referralCategory === "ai");
    sections.push(["## Product outcomes", "", `Period: ${productOutcomes.periodStart} to ${productOutcomes.periodEnd}`, `- Successful events: ${sum(successes, "count")}`, `- Failed events: ${sum(failures, "count")}`, `- Successful events with AI referral category: ${sum(aiSuccesses, "count")}`, "These are event counts, not users, sessions or activation rates. AI referrals are a lower bound and do not measure all AI influence."].join("\n"));
  }
  return sections.join("\n\n");
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    if (!process.argv[2]) throw new Error("Usage: node scripts/aeo/report.mjs <observations.json> [--search-console file.json] [--product-outcomes file.json]\n       node scripts/aeo/report.mjs --category <category-observations.json>");
    const root = new URL("../../", import.meta.url);
    const questions = await readJson(new URL("docs/aeo/buyer-questions.json", root));
    if (process.argv[2] === "--category") {
      if (!process.argv[3]) throw new Error("--category requires an observations file");
      console.log(categoryReport(await readJson(new URL("docs/aeo/category-questions.json", root)), questions, await readJson(process.argv[3])));
      process.exit();
    }
    const fileAfter = (flag) => { const index = process.argv.indexOf(flag); return index >= 0 ? process.argv[index + 1] : null; };
    const searchConsolePath = fileAfter("--search-console"); const productOutcomesPath = fileAfter("--product-outcomes");
    if ((searchConsolePath === undefined || productOutcomesPath === undefined)) throw new Error("Each report option requires a file path");
    console.log(measurementReport({ questions, observations: await readJson(process.argv[2]), searchConsole: searchConsolePath ? await readJson(searchConsolePath) : null, productOutcomes: productOutcomesPath ? await readJson(productOutcomesPath) : null }));
  } catch (error) { console.error(error.message); process.exitCode = 1; }
}
