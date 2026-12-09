// Shared dashboard filter state (spec §7.3). Filters are structured data that
// can be inspected, cleared and saved; they become SQL only here, with field
// names checked and every value written as a literal.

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
