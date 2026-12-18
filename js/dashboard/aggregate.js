// Aggregations for dashboard widgets. Pure functions over plain attribute
// objects, so the same code runs in the main thread (small data) and in
// aggregate-worker.js (large data). Results always say how many records were
// used and how many had no value, so a zero is never confused with missing data.

const number = (value) => typeof value === "number" ? (Number.isFinite(value) ? value : null) : value != null && value !== "" && Number.isFinite(Number(value)) ? Number(value) : null;
const EPOCH_MS = 1e11; // values above this in a date field are epoch milliseconds

/** One number from `rows` (attribute objects): { value, records, missing } or { value: null } when nothing counts. */
export function aggregateMetric(rows = [], { aggregation = "count", field = null } = {}) {
  if (aggregation === "count") return { value: rows.length, records: rows.length, missing: 0 };
  let total = 0, count = 0, min = Infinity, max = -Infinity;
  for (const row of rows) {
    const value = number(row?.[field]);
    if (value == null) continue;
    total += value; count += 1;
    if (value < min) min = value;
    if (value > max) max = value;
  }
  const missing = rows.length - count;
  if (!count) return { value: null, records: rows.length, missing };
  const value = aggregation === "sum" ? total : aggregation === "avg" ? total / count : aggregation === "min" ? min : max;
  return { value, records: rows.length, missing };
}

function groupKey(value, { temporal }) {
  if (value == null || value === "") return null;
  if (temporal && typeof value === "number" && Math.abs(value) > EPOCH_MS) return String(new Date(value).getUTCFullYear());
  if (temporal && typeof value === "string" && /^\d{4}-\d{2}-\d{2}/.test(value)) return value.slice(0, 4);
  return String(value);
}

/**
 * Groups for a bar or line chart: [{ label, value, count }]. Bars are ranked
 * by value with the rest folded into "Other"; lines keep label order.
 * `values` keeps the raw category values behind each label so a click can filter on them.
 */
export function aggregateGroups(rows = [], { category, aggregation = "count", field = null, top = 12, ordered = false } = {}) {
  const groups = new Map();
  let missing = 0;
  for (const row of rows) {
    const raw = row?.[category];
    const key = groupKey(raw, { temporal: ordered });
    if (key == null) { missing += 1; continue; }
    let group = groups.get(key);
    if (!group) groups.set(key, group = { label: key, rows: [], raw: new Set() });
    group.rows.push(row);
    if (group.raw.size < 500) group.raw.add(raw);
  }
  let result = [...groups.values()].map((group) => {
    const metric = aggregateMetric(group.rows, { aggregation, field });
    return { label: group.label, value: metric.value ?? 0, count: group.rows.length, empty: metric.value == null, values: [...group.raw] };
  });
  if (ordered) {
    result.sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true }));
  } else {
    result.sort((a, b) => b.value - a.value || a.label.localeCompare(b.label, undefined, { numeric: true }));
    if (result.length > top) {
      const rest = result.slice(top - 1);
      result = result.slice(0, top - 1);
      // "Other" is only summed when summing is meaningful.
      const otherValue = ["count", "sum"].includes(aggregation) ? rest.reduce((sum, row) => sum + row.value, 0) : null;
      if (otherValue != null) result.push({ label: `Other (${rest.length})`, value: otherValue, count: rest.reduce((sum, row) => sum + row.count, 0), other: true, values: [] });
    }
  }
  return { rows: result, records: rows.length, missing, groups: groups.size };
}

/** Distinct values of a field with their counts, most common first. */
export function distinctValues(rows = [], field, limit = 200) {
  const counts = new Map();
  for (const row of rows) {
    const value = row?.[field];
    if (value == null || value === "") continue;
    counts.set(value, (counts.get(value) || 0) + 1);
  }
  return [...counts.entries()].sort((a, b) => b[1] - a[1] || String(a[0]).localeCompare(String(b[0]))).slice(0, limit).map(([value, count]) => ({ value, count }));
}

/** Runs one aggregation request: { kind: "metric" | "groups" | "distinct", rows, options }. */
export function runAggregation({ kind, rows, options = {} }) {
  if (kind === "metric") return aggregateMetric(rows, options);
  if (kind === "groups") return aggregateGroups(rows, options);
  if (kind === "distinct") return distinctValues(rows, options.field, options.limit);
  throw new Error(`Unknown aggregation “${kind}”.`);
}
