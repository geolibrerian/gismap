import assert from "node:assert/strict";
import test from "node:test";
import { ANALYSIS_TOOLS, buildAnalysisInstructions, createAnalysisTools, describeAnalysisToolCall } from "../js/analysis-assistant.js";
import { describeToolCall } from "../js/assistant-panel.js";
import { ASSISTANT_TOOLS, LOCATION_REPORT_TOOL, MAP_REPORT_TOOL, buildAssistantInstructions, createAssistantTools } from "../js/map-assistant.js";
import { MAP_REPORT_LIMITS, buildMapReportPdf, columnWidths, mapReportFileName, normalizeMapReport, takeMarkdownTables } from "../js/map-report.js";

const MARKDOWN = "Readings differ.\n\n**Highest reading:**\n\n| Country | Max µg/m³ |\n|---|---:|\n| United States | 985.6 |\n| **Ghana** | 934.4 |\n\nThey look like outliers.";
const RANKING = { title: "Highest average", columns: ["Country", "Stations", "Average"], rows: [["Afghanistan", 2, 459.9], ["Nepal", 69, 89.8]] };
const pdfText = async (blob) => Buffer.from(await blob.arrayBuffer()).toString("latin1");

test("Markdown tables leave the text with their heading", () => {
  const { text, tables } = takeMarkdownTables(MARKDOWN);
  assert.equal(text, "Readings differ.\n\nThey look like outliers.");
  assert.deepEqual(tables, [{ title: "Highest reading", columns: ["Country", "Max µg/m³"], rows: [["United States", "985.6"], ["**Ghana**", "934.4"]] }]);
  assert.deepEqual(takeMarkdownTables("An ordinary sentence.\n\n| A | B |\n|---|---|\n| 1 | 2 |").text, "An ordinary sentence.", "a sentence above a table stays in the text");
  assert.deepEqual(takeMarkdownTables("no | table").tables, []);
});

test("a map report is read however a model nests it", () => {
  const expected = { title: "PM2.5", sections: { summary: "High.", limitations: ["Few stations"] }, tables: [RANKING].map((table) => ({ ...table, rows: [["Afghanistan", "2", "459.9"], ["Nepal", "69", "89.8"]] })) };
  const text = { summary: "**High.**", limitations: ["Few stations"] };
  const asObjects = { ...RANKING, rows: RANKING.rows.map(([Country, Stations, Average]) => ({ Country, Stations, Average })) };
  for (const input of [
    { title: "PM2.5", ...text, tables: [RANKING] },
    { title: "PM2.5", ...text, tables: RANKING },
    { title: "PM2.5", ...text, tables: JSON.stringify([RANKING]) },
    { title: "PM2.5", ...text, tables: [asObjects] },
    { title: "PM2.5", ...text, tables: [{ title: asObjects.title, rows: asObjects.rows }] },
    { title: "PM2.5", sections: { ...text, tables: [RANKING] } },
    { title: "PM2.5", sections: JSON.stringify(text), tables: [RANKING] },
  ]) assert.deepEqual(normalizeMapReport(input), { report: expected, issues: [] });
  const fromMarkdown = normalizeMapReport({ title: "x", sections: `## Summary\nHigh.\n## What the map data shows\n${MARKDOWN}` }).report;
  assert.equal(fromMarkdown.sections.summary, "High.");
  assert.deepEqual(fromMarkdown.tables[0].rows[1], ["Ghana", "934.4"]);
  const underHeading = normalizeMapReport({ sections: "## Summary\nHigh.\n## Limitations\n| A | B |\n|---|---|\n| 1 | 2 |\n- Few stations" }).report;
  assert.deepEqual(underHeading.sections, { summary: "High.", limitations: ["Few stations"] }, "a section's heading stays a heading when a table follows it");
  assert.equal(underHeading.tables[0].title, undefined);
  assert.equal(normalizeMapReport().report.title, "Map report");
});

test("tables are bounded, and whatever is left out is said", () => {
  const rows = Array.from({ length: 40 }, (_, index) => [index, 2024, 1 / 3, null]);
  const { report, issues } = normalizeMapReport({ summary: "x", tables: [{ columns: ["a", "Year", "b", "c"], rows, note: "Mean." }, { columns: [], rows: [] }, { columns: ["a", "b"], rows: [["short"]] }, { columns: Array.from({ length: 10 }, (_, index) => `c${index}`), rows: [Array(10).fill(1)] }, RANKING] });
  assert.equal(report.tables[0].rows.length, MAP_REPORT_LIMITS.rows);
  assert.deepEqual(report.tables[0].rows[1], ["1", "2024", "0.33333333", ""], "a year keeps its digits");
  assert.equal(report.tables[0].note, "Mean. First 30 of 40 rows.");
  assert.deepEqual(report.tables[1].rows, [["short", ""]]);
  assert.equal(report.tables[2].columns.length, MAP_REPORT_LIMITS.columns);
  assert.deepEqual(issues.map((item) => item.path), ["tables", "tables[0].rows", "tables[1]", "tables[2].rows", "tables[3].columns"]);
});

test("column widths fill the page and fit the longest word", () => {
  for (const [columns, rows] of [[["A", "B"], [["x", "y"]]], [RANKING.columns, [["Democratic Republic of the Congo and neighbours", "2", "459.9"]]], [Array(8).fill("Measurement"), [Array(8).fill("a".repeat(40))]]]) {
    const widths = columnWidths(columns, rows);
    assert.ok(Math.abs(widths.reduce((sum, width) => sum + width, 0) - 516) < 0.01);
    assert.ok(widths.every((width) => width > 20), String(widths));
  }
});

test("the PDF has ruled tables, the layers they rest on, and nothing about a place", async () => {
  const { report } = normalizeMapReport({ title: "PM2.5 by country", author: "AI (test)", summary: "High.", observations: MARKDOWN, tables: [RANKING], limitations: ["Few stations."], nextSteps: ["Add wind."] });
  const mapImage = { bytes: new Uint8Array([255, 216, 255, 217]), width: 1600, height: 1000 };
  const text = await pdfText(buildMapReportPdf({ report, mapImage, layers: [{ title: "OpenAQ", url: "https://example.org/0", filter: "value >= 0", count: 10176, truncated: true }], links: { map: "https://gismap.online/#map=x", partial: true } }));
  const order = ["(MAP REPORT)", "(PM2.5 by country)", "(Summary)", "(Results)", "(Highest average)", "(Afghanistan)", "(Highest reading)", "(Ghana)", "(What the data shows)", "(Limitations)", "(Suggested next steps)", "(Layers on the map)", "(Map - PM2.5 by country)"].map((part) => text.indexOf(part));
  assert.ok(order.every((index, position) => index > 0 && (position === 0 || index > order[position - 1])), `in order: ${order}`);
  assert.match(text, /\(459\.9\) Tj/, "each value has its own cell");
  assert.match(text, /10,176 features - Filter: value >= 0/);
  assert.match(text, /the map holds only part of this layer/);
  assert.match(text, /does not carry layers made in the browser/);
  assert.match(text, /\/MediaBox \[0 0 792 612\]/, "the map has a landscape page");
  assert.doesNotMatch(text, /this place|Coordinates|LOCATION INTELLIGENCE/);
  assert.equal(mapReportFileName("PM2.5 by country: Côte d'Ivoire"), "map-report-pm2-5-by-country-cote-d-ivoire.pdf");
  assert.equal(mapReportFileName(""), "map-report.pdf");
});

test("both assistants offer the map report, and refuse an empty one", async () => {
  const made = [];
  const host = { api: {}, createMapReport: async (report) => { made.push(report); return { file: { name: "map-report-pm2-5.pdf" } }; } };
  for (const tools of [createAssistantTools(host), createAnalysisTools(host)]) {
    const result = await tools.create_map_report({ title: "PM2.5", summary: "High.", tables: [RANKING] });
    assert.deepEqual(result, { downloaded: "map-report-pm2-5.pdf", tables: [{ title: "Highest average", rows: 2 }], sections: ["summary"] });
    for (const describe of [describeToolCall, describeAnalysisToolCall]) assert.equal(describe({ name: "create_map_report" }, result, true), "Downloaded the PDF report “map-report-pm2-5.pdf”");
    const count = made.length;
    await assert.rejects(() => tools.create_map_report({ title: "PM2.5", tables: [{ columns: ["a"] }] }), (error) => /no findings/.test(error.message) && /columns/.test(error.hint));
    assert.equal(made.length, count);
  }
  await assert.rejects(() => createAssistantTools({ api: {} }).create_map_report({ summary: "x" }), /not available/);
});

test("the instructions say which report is for what", () => {
  for (const tools of [ASSISTANT_TOOLS, ANALYSIS_TOOLS]) assert.deepEqual(tools.map((tool) => tool.name).filter((name) => /report/.test(name)), ["create_location_report", "create_map_report"]);
  for (const text of [buildAssistantInstructions(), buildAnalysisInstructions()]) {
    assert.match(text, /create_map_report, with tables, whether or not a place is clicked/);
    assert.match(text, /create_location_report is only for a report about one place/);
  }
  assert.match(buildAssistantInstructions(), /download this map as a PDF.*is download with format pdf, not a report/);
  assert.doesNotMatch(buildAnalysisInstructions(), /download with format pdf/, "the Analysis assistant has no download tool");
  assert.match(MAP_REPORT_TOOL.description, /even when a place is clicked/);
  assert.match(LOCATION_REPORT_TOOL.description, /go in create_map_report/);
});
