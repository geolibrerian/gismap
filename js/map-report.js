// Map reports: a PDF of findings about the whole map, its layers or many places at
// once, with tables. An assistant writes the findings and the tables; the app adds
// the map's layers (with their filters), a snapshot of the map and its link. A report
// about one place is js/location-report.js, whose sections and limits this one shares.
import { PdfDocument } from "./pdf-document.js?v=0.110.0-skins";
import { AUTHORED_SECTIONS, addReportInferences, addReportMapPage, isSectionHeading, normalizeLocationReport, plainText, readAuthoredSections } from "./location-report.js?v=0.130.0-assistant-reports";

/** What one report's tables may hold; the rest is left out and said so. */
export const MAP_REPORT_LIMITS = Object.freeze({ tables: 4, columns: 8, rows: 30 });
const CELL = 120;
const TEXT_WIDTH = 516;

// Headings in the report's own words: these findings are about layers, not a place.
const TITLES = { summary: "Summary", tables: "Results", observations: "What the data shows", inferences: "Inferences", context: "Context", limitations: "Limitations", nextSteps: "Suggested next steps", layers: "Layers on the map" };

const MARKDOWN_TABLE = /^[ \t]*(\|.+\|)[ \t]*\n[ \t]*\|[ \t:|-]+\|[ \t]*((?:\n[ \t]*\|.*\|[ \t]*)*)/m;
const rowCells = (line) => line.trim().replace(/^\||\|$/g, "").split("|").map((cell) => cell.trim());

/** Takes the Markdown tables out of `text`, with the heading right above each: { text, tables }. */
export function takeMarkdownTables(text) {
  const tables = [];
  let rest = String(text ?? "").replace(/\r/g, "");
  for (let found = rest.match(MARKDOWN_TABLE); found; found = rest.match(MARKDOWN_TABLE)) {
    let before = rest.slice(0, found.index).trimEnd();
    const line = before.slice(before.lastIndexOf("\n") + 1).trim();
    const isHeading = /^#{1,6}\s|^\*\*.+\*\*:?$|:$/.test(line) && line.length <= 160 && !isSectionHeading(line);
    if (isHeading) before = before.slice(0, before.length - line.length).trimEnd();
    tables.push({ ...(isHeading ? { title: plainText(line).replace(/:$/, "") } : {}), columns: rowCells(found[1]), rows: found[2].split("\n").filter((row) => row.trim()).map(rowCells) });
    rest = `${before}\n\n${rest.slice(found.index + found[0].length).trimStart()}`;
  }
  return { text: rest.trim(), tables };
}

const cellText = (value) => {
  if (value === null || value === undefined) return "";
  // Whole numbers stay as they are: a year or a code takes no thousands separator.
  if (typeof value === "number") return String(Number.isInteger(value) ? value : Number(value.toPrecision(8)));
  const text = typeof value === "object" ? JSON.stringify(value) : plainText(String(value)).replace(/\s+/g, " ");
  return text.length > CELL ? `${text.slice(0, CELL - 1)}…` : text;
};

/** A table as a model gives it (arrays, objects or Markdown) as { title, columns, rows, note }, or null. */
function readTable(input, path, issues) {
  const source = typeof input === "string" ? takeMarkdownTables(input).tables[0] : input;
  const given = Array.isArray(source?.rows) ? source.rows.filter((row) => row && typeof row === "object") : [];
  const named = given.find((row) => !Array.isArray(row));
  const keys = (Array.isArray(source?.columns) && source.columns.length ? source.columns : Object.keys(named || {})).map((column) => String(column?.name ?? column?.label ?? column));
  if (!keys.length || !given.length) {
    issues.push({ path, message: "A table needs columns (a list of names) and rows (a list of lists of values); it was left out." });
    return null;
  }
  const columns = keys.slice(0, MAP_REPORT_LIMITS.columns);
  if (keys.length > columns.length) issues.push({ path: `${path}.columns`, message: `Only the first ${columns.length} of ${keys.length} columns are kept.` });
  if (given.some((row) => Array.isArray(row) && row.length !== keys.length)) issues.push({ path: `${path}.rows`, message: `Some rows do not have ${keys.length} values, one for each column; check the table.` });
  const rows = given.slice(0, MAP_REPORT_LIMITS.rows).map((row) => columns.map((key, index) => cellText(Array.isArray(row) ? row[index] : row[key])));
  const trimmed = given.length > rows.length ? `First ${rows.length} of ${given.length} rows.` : "";
  if (trimmed) issues.push({ path: `${path}.rows`, message: trimmed });
  const note = [source.note ? plainText(source.note).slice(0, 400) : "", trimmed].filter(Boolean).join(" ");
  return { ...(source.title ? { title: plainText(source.title).slice(0, 160) } : {}), columns: columns.map(cellText), rows, ...(note ? { note } : {}) };
}

/**
 * A map report as an assistant supplies it, checked and trimmed: { title, summary, observations,
 * tables, inferences, context, limitations, nextSteps }, or the same under `sections` (an object,
 * JSON or Markdown). Markdown tables in the text become tables. Returns { report: { title, author?,
 * sections, tables }, issues }; nothing is thrown for bad parts, they are left out.
 */
export function normalizeMapReport(input = {}) {
  const issues = [];
  let sections = input.sections;
  let tables = input.tables;
  if (typeof sections === "string") { try { sections = JSON.parse(sections); } catch { /* Markdown. */ } }
  if (typeof tables === "string") { try { tables = JSON.parse(tables); } catch { /* Markdown. */ } }
  const inText = [];
  const withoutTables = (value) => {
    if (typeof value !== "string") return value;
    const taken = takeMarkdownTables(value);
    inText.push(...taken.tables);
    return taken.text;
  };
  let written;
  if (typeof sections === "string") written = readAuthoredSections(withoutTables(sections));
  else {
    const flat = Object.fromEntries(AUTHORED_SECTIONS.filter((id) => input[id] !== undefined).map((id) => [id, input[id]]));
    const { tables: nested, ...nestedText } = sections && typeof sections === "object" && !Array.isArray(sections) ? sections : {};
    tables ??= nested;
    written = readAuthoredSections(Object.fromEntries(Object.entries({ ...flat, ...nestedText }).map(([id, value]) => [id, withoutTables(value)])));
  }
  const checked = normalizeLocationReport({ title: input.title, author: input.author, sections: written });
  issues.push(...checked.issues);
  const listed = tables === undefined || tables === null ? [] : Array.isArray(tables) ? tables : typeof tables === "string" ? takeMarkdownTables(tables).tables : [tables];
  const all = [...listed, ...inText];
  if (all.length > MAP_REPORT_LIMITS.tables) issues.push({ path: "tables", message: `Only the first ${MAP_REPORT_LIMITS.tables} of ${all.length} tables are kept.` });
  const { title, author, sections: kept } = checked.report;
  return {
    report: { title: title || "Map report", ...(author ? { author } : {}), sections: kept, tables: all.slice(0, MAP_REPORT_LIMITS.tables).map((table, index) => readTable(table, `tables[${index}]`, issues)).filter(Boolean) },
    issues,
  };
}

/** Column widths in points: each fits its longest word, and the rest goes where the text is longest. */
export function columnWidths(columns, rows, { total = TEXT_WIDTH, size = 8, padding = 4 } = {}) {
  const points = (length) => length * size * 0.56 + padding * 2;
  const measure = columns.map((label, index) => {
    const texts = [label, ...rows.map((row) => row[index] ?? "")];
    const word = Math.max(3, ...texts.flatMap((text) => text.split(/\s+/)).map((part) => part.length));
    return { least: points(Math.min(word, 24)), want: points(Math.min(40, Math.max(word, ...texts.map((text) => text.length)))) };
  });
  const sum = (key) => measure.reduce((all, column) => all + column[key], 0);
  const least = sum("least");
  if (least >= total) return measure.map((column) => column.least * total / least);
  const want = sum("want");
  if (want <= total) return measure.map((column) => column.want * total / want);
  return measure.map((column) => column.least + (column.want - column.least) * (total - least) / (want - least));
}

/**
 * The report as a PDF (Blob). `report` comes from normalizeMapReport; `layers` are { title, url, filter,
 * count, truncated, sentinels, note }; `links.map` opens the map (`partial` when it leaves out layers made
 * in the browser); `mapImage`, `logo` and `geo` are as in location-report.js buildLocationReportPdf.
 */
export function buildMapReportPdf({ report, layers = [], links = {}, mapImage = null, logo = null, geo = null, generatedAt = new Date() } = {}) {
  const pdf = new PdfDocument({ heading: "MAP REPORT", logo });
  const { sections = {}, tables = [] } = report;
  const muted = { size: 8.5, leading: 13, color: pdf.colors.muted };
  const body = { size: 10, leading: 15 };
  const room = (points) => { if (pdf.y - points < pdf.margin) pdf.newPage(); };
  const heading = (id) => { pdf.gap(10); room(40); pdf.heading2(TITLES[id]); };
  const text = (id) => { if (sections[id]) { heading(id); pdf.addLines(sections[id], body); } };
  const bullets = (id, items) => { if (items.length) { heading(id); items.forEach((item) => pdf.addLines(`- ${item}`, body)); } };

  pdf.addLines(report.title, { size: 15, leading: 20, bold: true, maxChars: 62 });
  pdf.addLines(`Generated ${generatedAt.toLocaleString()}${report.author ? ` · Analysis by ${report.author}` : ""}`, { size: 9, leading: 14, color: pdf.colors.muted });
  if (links.map) pdf.addLines("Open this map in GISMap Online", { ...body, link: links.map });
  text("summary");

  if (tables.length) {
    heading("tables");
    tables.forEach((table) => {
      // A table's title stays with its header and first row.
      room(80);
      if (table.title) pdf.addLines(table.title, { size: 10.5, leading: 16, bold: true });
      const widths = columnWidths(table.columns, table.rows);
      pdf.addTable(table.columns.map((label, index) => ({ label, width: widths[index] })), table.rows, { size: 8, leading: 10.5 });
      if (table.note) pdf.addLines(table.note, muted);
      pdf.gap(6);
    });
  }

  text("observations");
  if (sections.inferences?.length) { heading("inferences"); addReportInferences(pdf, sections.inferences); }
  text("context");
  bullets("limitations", [
    ...(sections.limitations || []),
    ...(links.partial ? ["The map link does not carry layers made in the browser (such as hexagons or dots); it reopens the layers they were made from."] : []),
    ...layers.flatMap((layer) => [
      ...(layer.truncated ? [`${layer.title}: the map holds only part of this layer.`] : []),
      ...(layer.sentinels?.length ? [`${layer.title}: some values are codes (such as ${layer.sentinels[0].value} = ${layer.sentinels[0].label}), not measurements.`] : []),
    ]),
  ]);
  bullets("nextSteps", sections.nextSteps || []);

  if (layers.length) {
    heading("layers");
    layers.forEach((layer) => {
      room(44);
      pdf.addLines(layer.title || "Layer", { ...body, bold: true });
      if (/^https?:\/\//.test(layer.url || "")) pdf.addLines(layer.url, { size: 8.5, leading: 13, link: layer.url, maxChars: 110 });
      const facts = [Number.isFinite(layer.count) ? `${layer.count.toLocaleString("en-US")} features` : "", layer.filter ? `Filter: ${layer.filter}` : "", layer.note || ""].filter(Boolean).join(" · ");
      if (facts) pdf.addLines(facts, { ...muted, maxChars: 105 });
    });
  }
  if (mapImage) addReportMapPage(pdf, { mapImage, links, geo, title: report.title });
  return pdf.toBlob();
}

/** A file name for a map report. */
export function mapReportFileName(title) {
  const slug = String(title || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "").slice(0, 60).replace(/-$/, "");
  return slug && slug !== "map-report" ? `map-report-${slug}.pdf` : "map-report.pdf";
}
