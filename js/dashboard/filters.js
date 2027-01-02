// Shared dashboard filter state (spec §7.3). Filters are structured data that
// can be inspected, cleared and saved; they become SQL only here, with field
// names checked and every value written as a literal.

import { conditionComplete, conditionLabel } from "../briefing-conditions.js?v=0.131.0-discover-language";
import { conditionsToWhere } from "../filter-sql.js?v=0.131.0-discover-language";
import { fieldKind } from "../presentation-query.js?v=0.30.0";

const FIELD_NAME = /^[A-Za-z_][\w.]*$/;
export const FILTER_OPS = Object.freeze(["in", "between"]);

const literal = (value) => typeof value === "number" && Number.isFinite(value) ? String(value) : `'${String(value).replaceAll("'", "''")}'`;

/** A filter in its stored form, or an error message. */
export function normalizeFilter(input = {}) {
  const field = String(input.field || "");
  if (!FIELD_NAME.test(field)) return { error: `“${field}” is not a field name a filter can use.` };
  if (!FILTER_OPS.includes(input.op)) return { error: `Filter operator must be one of: ${FILTER_OPS.join(", ")}.` };
  const sourceId = String(input.sourceId || "");
  if (!sourceId) return { error: "A filter needs the data source it applies to (sourceId)." };
  const base = { id: String(input.id || `${input.owner || "filter"}:${field}`).slice(0, 120), sourceId, field, op: input.op, owner: input.owner ? String(input.owner) : null, label: String(input.label || "").slice(0, 160) };
  if (input.op === "in") {
    const values = (Array.isArray(input.values) ? input.values : [input.values]).filter((value) => value != null && value !== "" && ["string", "number", "boolean"].includes(typeof value)).slice(0, 500);
    if (!values.length) return { error: "An “in” filter needs at least one value." };
    return { filter: { ...base, values, label: base.label || values.slice(0, 3).join(", ") + (values.length > 3 ? ` +${values.length - 3}` : "") } };
  }
  const min = Number(input.min), max = Number(input.max);
  if (!Number.isFinite(min) || !Number.isFinite(max) || min > max) return { error: "A “between” filter needs numbers min ≤ max." };
  return { filter: { ...base, min, max, label: base.label || `${min}–${max}` } };
}

export function filterToSql(filter) {
  if (!filter || !FIELD_NAME.test(filter.field)) return null;
  if (filter.op === "in") return `${filter.field} IN (${filter.values.map(literal).join(", ")})`;
  if (filter.op === "between") return `${filter.field} >= ${filter.min} AND ${filter.field} <= ${filter.max}`;
  return null;
}

/**
 * The where clause for one data source. A widget that set a filter is not
 * filtered by it (`exceptOwner`), so a chart still shows its other bars after
 * one is clicked, the usual cross-filter behaviour.
 */
export function whereFor(filters = [], sourceId, { exceptOwner = null } = {}) {
  const parts = filters
    .filter((filter) => filter.sourceId === sourceId && (!exceptOwner || filter.owner !== exceptOwner))
    .map(filterToSql)
    .filter(Boolean);
  if (!parts.length) return null;
  return parts.length === 1 ? parts[0] : parts.map((part) => `(${part})`).join(" AND ");
}

/** Set (replace by id) or remove a filter, returning a new list. */
export function upsertFilter(filters = [], filter) {
  return [...filters.filter((item) => item.id !== filter.id), filter];
}

// --- widget filters ---------------------------------------------------------------
// A widget's own filter narrows only that widget, on top of its layer's filter on
// the map and the dashboard's filters. It is stored as the conditions of the
// shared filter builder ({ field, op, value, value2 } and Match all/any) and
// becomes SQL only when the widget queries, against the layer's real fields.

const CONDITION_OPS = new Set(["eq", "neq", "gt", "gte", "lt", "lte", "between", "in", "contains", "starts_with", "is_null", "is_not_null", "on", "before", "after"]);
export const WIDGET_FILTER_LIMIT = 10;

const kindFor = (fields, name) => fieldKind(fields.find((field) => field.name === name));

/**
 * A widget filter in its stored form ({ filter: null } when it has no condition),
 * or an error. With `fields`, incomplete conditions and unknown fields are refused.
 */
export function normalizeWidgetFilter(input, fields = null) {
  if (input == null) return { filter: null };
  if (typeof input !== "object" || !Array.isArray(input.conditions)) return { error: "A widget filter needs a list of conditions." };
  if (input.conditions.length > WIDGET_FILTER_LIMIT) return { error: `A widget filter can have at most ${WIDGET_FILTER_LIMIT} conditions.` };
  const conditions = [];
  for (const raw of input.conditions) {
    if (!raw || typeof raw !== "object") return { error: "Each condition must be an object." };
    const field = String(raw.field || "");
    if (!FIELD_NAME.test(field)) return { error: `“${field}” is not a field name a filter can use.` };
    if (!CONDITION_OPS.has(raw.op)) return { error: `Condition operator must be one of: ${[...CONDITION_OPS].join(", ")}.` };
    const text = (value) => value == null ? "" : String(value).slice(0, 500);
    const condition = { field, op: raw.op, value: text(raw.value), ...(raw.op === "between" ? { value2: text(raw.value2) } : {}) };
    if (fields) {
      if (!fields.some((item) => item.name === field)) return { error: `The data has no field “${field}”.` };
      if (!conditionComplete(condition, kindFor(fields, field))) continue;
    }
    conditions.push(condition);
  }
  if (!conditions.length) return { filter: null };
  return { filter: { conditions, logic: input.logic === "or" ? "or" : "and" } };
}

/** A widget filter as { where, label }, or { error } when it doesn't fit the data's fields. */
export function widgetFilterWhere(filter, fields = []) {
  if (!filter?.conditions?.length) return { where: null, label: "" };
  try {
    return { where: conditionsToWhere(filter.conditions, filter.logic, fields), label: widgetFilterLabel(filter, fields) };
  } catch (error) {
    return { error: `This widget's filter doesn't fit its data: ${error.message}` };
  }
}

/** A readable summary, such as “YEAR_ between 1960 and 1969 and STATE is CA”. */
export function widgetFilterLabel(filter, fields = []) {
  if (!filter?.conditions?.length) return "";
  return filter.conditions.map((condition) => {
    const field = fields.find((item) => item.name === condition.field);
    return conditionLabel(condition, fieldKind(field), field?.alias || condition.field);
  }).join(filter.logic === "or" ? " or " : " and ");
}

/** Where clauses joined with AND, or null. */
export function joinWhere(...parts) {
  const clauses = parts.filter(Boolean);
  if (clauses.length < 2) return clauses[0] || null;
  return clauses.map((part) => `(${part})`).join(" AND ");
}
