// A flow table typed or pasted into the editor: From, To, Weight and an
// optional Category. Pure helpers here; the grid itself lives in the editor.

import { parseDelimited } from "../spreadsheet-import.js?v=0.65.8-made-with";
import { tableFromCells } from "./flow-datasets.js";

export const GRID_COLUMNS = Object.freeze([
  { key: "from", label: "From" },
  { key: "to", label: "To" },
  { key: "weight", label: "Weight" },
  { key: "category", label: "Category" },
]);

const HEADER_WORDS = /^(from|to|origin|destination|source|target|weight|value|count|amount|category|type|exporter|importer|partner|reporter)$/i;
const isNumber = (value) => /^[-+]?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?$/i.test(String(value ?? "").replace(/[,\s]/g, ""));

/**
 * Rows pasted from a spreadsheet or typed as CSV: tab, comma, semicolon or
 * pipe separated. A first row of column names is dropped. Thousands
 * separators in the weight are removed.
 */
export function parsePastedRows(text) {
  const rows = parseDelimited(String(text ?? "")).map((row) => row.map((cell) => String(cell ?? "").trim()));
  if (!rows.length) return [];
  const [first] = rows;
  const looksLikeHeader = first.some((cell) => HEADER_WORDS.test(cell)) || (first.length >= 3 && first[2] && !isNumber(first[2]) && rows.slice(1).some((row) => isNumber(row[2])));
  return (looksLikeHeader ? rows.slice(1) : rows).map((row) => {
    const cells = row.slice(0, GRID_COLUMNS.length);
    while (cells.length < GRID_COLUMNS.length) cells.push("");
    if (cells[2]) cells[2] = cells[2].replace(/(?<=\d)[,\s](?=\d{3}\b)/g, "");
    return cells;
  });
}

/** Rows with anything in them, and a reason for each row that cannot become a flow. */
export function checkGridRows(rows) {
  const filled = rows.filter((row) => row.some((cell) => String(cell ?? "").trim()));
  const problems = [];
  filled.forEach((row, index) => {
    const [from, to, weight] = row.map((cell) => String(cell ?? "").trim());
    if (!from || !to) problems.push(`Row ${index + 1} needs both a From and a To.`);
    else if (weight && !isNumber(weight)) problems.push(`Row ${index + 1}: “${weight}” is not a number.`);
  });
  return { filled, problems };
}

/**
 * A typed table the editor can load like any other: fields from, to, weight
 * and category, with a recipe bound to them and the author's unit. Category is
 * bound only when some row has one. Places default to countries; the author
 * can choose a layer of their own places in the editor.
 */
export function typedFlowTable({ id, name = "My flows", unit = "", rows = [] }) {
  const { filled } = checkGridRows(rows);
  // "1,234" and "1 234" are thousands; the engine needs a plain number.
  const plain = (cell, column) => { const text = String(cell ?? "").trim(); return column === 2 && /^[-+]?\d{1,3}([,\s]\d{3})+(\.\d+)?$/.test(text) ? text.replace(/[,\s]/g, "") : text; };
  const table = tableFromCells({ headers: GRID_COLUMNS.map((column) => column.key), rows: filled.map((row) => row.map(plain)) }, { id, name: String(name).trim() || "My flows", credit: "Typed or pasted in the Flow Map editor", kind: "typed" });
  // Weight is always numeric for the editor, even when every cell was blank.
  table.fields = table.fields.map((field) => (field.name === "weight" ? { ...field, type: "double" } : field));
  const hasCategory = filled.some((row) => String(row[3] ?? "").trim());
  table.grid = { name: table.name, unit, rows: filled.map((row) => row.slice()) };
  table.recipe = {
    title: table.name,
    subtitle: "",
    bindings: {
      mode: "ids",
      origin: { idField: "from" }, destination: { idField: "to" },
      lookup: { id: "country-points", revision: "v1" },
      weight: { field: "weight", unit: String(unit).trim() },
      categoryField: hasCategory ? "category" : null,
    },
    design: { layout: "wide", theme: "editorial-light", topN: 30 },
  };
  return table;
}
