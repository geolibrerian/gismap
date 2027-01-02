// Labels the Briefing tools show for stored ids, in the interface language. The ids
// (and English) stay in the data; BRIEFING_LABELS lists every pair so that
// tests/i18n-locales.test.mjs can match them with locales/en/briefing.json.
import { CONDITION_OPERATORS } from "./briefing-conditions.js?v=0.131.0-discover-language";
import { ISSUE_TEXT, SLIDE_TEMPLATES, SLIDE_TYPES, slideTypeOf } from "./briefing-document.js?v=0.131.0-discover-language";
import { t } from "./i18n/index.js?v=0.131.0-discover-language";

export const STAT_LABELS = { count: "Count", sum: "Sum", average: "Average", min: "Minimum", max: "Maximum" };
// What each REST spatialRel means for "show only the features that …" (the slide's feature is the query geometry).
const RELATION_LABELS = {
  intersects: "Intersect the feature",
  contains: "Lie inside the feature",
  within: "Contain the feature",
  crosses: "Cross the feature",
  overlaps: "Overlap the feature",
  touches: "Touch its boundary",
  "envelope-intersects": "Touch its bounding box",
  "index-intersects": "Touch its bounding box (fast, approximate)",
  disjoint: "Do not touch the feature",
  relation: "Match a DE-9IM pattern",
};
export const FILTER_LABELS = { eq: "equals", neq: "is not", contains: "contains", gt: "greater than", gte: "at least", lt: "less than", lte: "at most", is_not_null: "has a value" };
const LOGO_LABELS = { "top-left": "Top left", "top-center": "Top center", "top-right": "Top right", "bottom-left": "Bottom left", "bottom-center": "Bottom center", "bottom-right": "Bottom right", hidden: "Hidden" };
const CONTEXT_LABELS = { overview: "Overview", surroundings: "Surroundings", ai: "AI context", sources: "Sources" };
const FEATURE_TYPE = slideTypeOf({ template: "feature" });

const GROUPS = { stat: STAT_LABELS, relation: RELATION_LABELS, filter: FILTER_LABELS, logo: LOGO_LABELS, context: CONTEXT_LABELS };
const text = (key, english, values = {}) => t(`briefing:${key}`, { defaultValue: english, ...values });

/** The label of an id in one of the groups above. */
export const briefingLabel = (group, id) => text(`${group}.${id}`, GROUPS[group][id] ?? id);

/** A slide type (SLIDE_TYPES) or template (SLIDE_TEMPLATES) with its words in the interface language. */
const worded = (kind) => (item) => item && { ...item, label: text(`${kind}.${item.id}.label`, item.label), description: text(`${kind}.${item.id}.description`, item.description) };
export const slideTypeText = worded("type");
export const slideTemplateText = worded("template");

/** An operator of CONDITION_OPERATORS; symbols such as ≥ are the same in every language. */
export const operatorText = (key, english) => (/[a-z]/i.test(english) ? text(key, english) : english);

/** A check from validateBriefing, in words. */
export const issueText = (key, english, values) => text(`issue.${key}`, english, values);

/** Every [key, English] above. */
export const BRIEFING_LABELS = Object.freeze([
  ...Object.entries(GROUPS).flatMap(([group, labels]) => Object.entries(labels).map(([id, label]) => [`${group}.${id}`, label])),
  ...[["type", [...SLIDE_TYPES, FEATURE_TYPE]], ["template", SLIDE_TEMPLATES]].flatMap(([kind, items]) => items.flatMap(({ id, label, description }) => [[`${kind}.${id}.label`, label], [`${kind}.${id}.description`, description]])),
  ...Object.entries(CONDITION_OPERATORS).flatMap(([kind, operators]) => operators.filter(([, label]) => /[a-z]/i.test(label)).map(([op, label]) => [`op.${kind}.${op}`, label])),
  ["op.and", "and"],
  ...Object.entries(ISSUE_TEXT).map(([key, label]) => [`issue.${key}`, label]),
]);
