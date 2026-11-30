import { pathToFileURL } from "node:url";
import { readJson, validateObservations, validateQuestions } from "./validate.mjs";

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

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    if (!process.argv[2]) throw new Error("Usage: node scripts/aeo/report.mjs <observations.json>");
    const root = new URL("../../", import.meta.url);
    const questions = await readJson(new URL("docs/aeo/buyer-questions.json", root));
    console.log(baselineReport(questions, await readJson(process.argv[2])));
  } catch (error) { console.error(error.message); process.exitCode = 1; }
}
