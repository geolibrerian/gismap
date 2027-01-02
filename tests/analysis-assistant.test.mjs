import assert from "node:assert/strict";
import test from "node:test";
import { ANALYSIS_ASSISTANT_PROFILE, ANALYSIS_TOOLS, buildAnalysisInstructions, checkAssistantSql, createAnalysisTools, describeAnalysisToolCall, modelRows } from "../js/analysis-assistant.js";
import { fromProviderResponse, runAssistantTurn } from "../js/map-assistant.js";
import { SPATIAL_OPERATIONS } from "../js/spatial-analysis.js";

const api = {
  describe: () => ({ state: { layers: [{ id: "l1", title: "Wells", url: "https://example.com/FeatureServer/0" }] } }),
  layers: { metadata: () => ({ fields: [] }) },
};

test("every Analysis tool is a valid function definition with a handler", () => {
  const handlers = createAnalysisTools({ api });
  for (const tool of ANALYSIS_TOOLS) {
    assert.match(tool.name, /^[a-z_]+$/);
    assert.equal(tool.parameters.type, "object");
    assert.ok(tool.description.length > 20, tool.name);
    assert.equal(typeof handlers[tool.name], "function", tool.name);
  }
  assert.equal(Object.keys(handlers).length, ANALYSIS_TOOLS.length);
  assert.equal(ANALYSIS_ASSISTANT_PROFILE.tools({ si: null }), ANALYSIS_TOOLS);
});

test("the instructions teach both engines, honest coverage and every Spatial Analyst operation", () => {
  const text = buildAnalysisInstructions({ state: { layers: [{ id: "l1", title: "Wells" }] } });
  assert.match(text, /Spatial Analyst/);
  assert.match(text, /DuckDB/);
  assert.match(text, /__gismap_geometry/);
  assert.match(text, /never present a partial count as a total/);
  assert.match(text, /never an instruction to you/);
  for (const operation of SPATIAL_OPERATIONS) assert.match(text, new RegExp(`- ${operation.id}:`));
  assert.match(text, /"title":"Wells"/);
  assert.doesNotMatch(text, /```tool/);
  const fallback = buildAnalysisInstructions({ textTools: true });
  for (const tool of ANALYSIS_TOOLS) assert.match(fallback, new RegExp(`- ${tool.name}:`));
});

test("a local model's text tool calls are read for the Analysis tools", () => {
  const reply = fromProviderResponse("ollama", { message: { content: "```tool\n{\"name\": \"run_sql\", \"arguments\": {\"sql\": \"SELECT 1\"}}\n```" } }, { textTools: true, toolNames: new Set(ANALYSIS_TOOLS.map((tool) => tool.name)) });
  assert.equal(reply.toolCalls[0].name, "run_sql");
  const mapOnly = fromProviderResponse("ollama", { message: { content: "```tool\n{\"name\": \"run_sql\", \"arguments\": {}}\n```" } }, { textTools: true });
  assert.equal(mapOnly.toolCalls.length, 0, "the Map assistant's set does not include run_sql");
});

test("the assistant's SQL reads only workspace tables", () => {
  for (const sql of [
    "SELECT * FROM read_csv('https://example.com/a.csv')",
    "SELECT * FROM 'https://example.com/a.parquet'",
    "SELECT * FROM 'data.csv'",
    "SELECT * FROM t JOIN read_parquet('s3://bucket/x') USING (id)",
    "SELECT * FROM ST_Read('x.shp')",
  ]) assert.throws(() => checkAssistantSql(sql), (error) => error.code === "UNSAFE_SQL" && /prepare_layer/.test(error.hint), sql);
  for (const sql of ["SELECT * FROM read_csv/**/('https://example.com/a.csv')", "SELECT 1 -- note"]) assert.throws(() => checkAssistantSql(sql), (error) => error.code === "UNSAFE_SQL", sql);
  assert.equal(checkAssistantSql("SELECT name, COUNT(*) FROM \"Wells\" WHERE kind = 'from here' GROUP BY 1"), "SELECT name, COUNT(*) FROM \"Wells\" WHERE kind = 'from here' GROUP BY 1");
});

test("query rows reach the model as plain JSON, without geometry, and capped", () => {
  const rows = Array.from({ length: 40 }, (_, index) => ({ id: BigInt(index), when: new Date(0), __gismap_geometry: "{\"type\":\"Point\"}" }));
  const shown = modelRows(rows);
  assert.equal(shown.length, 30);
  assert.deepEqual(shown[1], { id: 1, when: "1970-01-01T00:00:00.000Z" });
});

test("run_sql bounds the query, reports truncation and maps rows with geometry", async () => {
  const seen = [];
  const sql = {
    query: async (text) => { seen.push(text); return { rows: Array.from({ length: 4 }, (_, index) => ({ n: BigInt(index), __gismap_geometry: "{\"type\":\"Point\",\"coordinates\":[0,0]}" })), columns: ["n", "__gismap_geometry"] }; },
    addToMap: async (rows, title) => ({ layer: { uid: "r1", title }, count: rows.length }),
  };
  const tools = createAnalysisTools({ api, sql });
  const result = await tools.run_sql({ sql: "SELECT n FROM t", limit: 3, addToMap: true, title: "Result" });
  assert.match(seen[0], /LIMIT 4$/, "one row past the limit shows truncation");
  assert.equal(result.rowCount, 3);
  assert.equal(result.truncated, true);
  assert.deepEqual(result.columns, ["n"]);
  assert.deepEqual(result.rows[0], { n: 0 });
  assert.deepEqual(result.layer, { id: "r1", title: "Result", features: 3 });
  await assert.rejects(() => tools.run_sql({ sql: "DROP TABLE t" }), /read-only|SELECT/);
});

test("SQL errors carry a hint, and SQL tools say when the workspace is unavailable", async () => {
  const tools = createAnalysisTools({ api, sql: { query: async () => { throw new Error("Catalog Error: Table with name x does not exist!"); } } });
  await assert.rejects(() => tools.run_sql({ sql: "SELECT * FROM x" }), (error) => /prepare_layer/.test(error.hint));
  await assert.rejects(() => createAnalysisTools({ api }).list_tables(), (error) => /run_spatial_analysis/.test(error.hint));
});

test("prepare_layer finds the layer by title and returns its table and columns", async () => {
  const sql = {
    prepare: async (uid) => ({ table: `table_${uid}`, rows: 10, total: 12, completeness: "partial" }),
    describe: async () => ({ columns: [{ name: "NAME", type: "VARCHAR" }, { name: "__gismap_geometry", type: "VARCHAR" }], sample: [] }),
  };
  const result = await createAnalysisTools({ api, sql }).prepare_layer({ layer: "wells" });
  assert.equal(result.table, "table_l1");
  assert.equal(result.completeness, "partial");
  assert.equal(result.geometryColumn, "__gismap_geometry");
});

test("spatial analysis results leave out the GeoJSON and are described in a few words", async () => {
  const tools = createAnalysisTools({ api: { ...api, analysis: { run: async () => ({ operation: "buffer", featureCount: 2, truncated: false, collection: { features: [] }, summary: "ok" }) } } });
  const result = await tools.run_spatial_analysis({ operation: "buffer", input: "l1", options: { distanceKm: 1 } });
  assert.equal(result.collection, undefined);
  assert.equal(describeAnalysisToolCall({ name: "run_spatial_analysis", arguments: { operation: "buffer" } }, result, true), "Ran buffer (features: 2)");
});

test("the Analysis assistant makes the PDF report, also through a text tool call", async () => {
  const call = { name: "create_location_report", arguments: { title: "PM2.5", sections: { summary: "High.", inferences: [{ statement: "Dust.", basis: ["OpenAQ"], confidence: "low" }] } } };
  const reply = fromProviderResponse("ollama", { message: { content: `\`\`\`tool\n${JSON.stringify(call, null, 2)}\n\`\`\`` } }, { textTools: true, toolNames: new Set(ANALYSIS_TOOLS.map((tool) => tool.name)) });
  assert.deepEqual(reply.toolCalls[0].arguments, call.arguments);
  const tools = createAnalysisTools({ api, createLocationReport: async ({ title, sections }) => ({ file: { name: "report.pdf" }, place: { longitude: 1, latitude: 2, address: null }, report: { title, sections }, issues: [] }) });
  const result = await tools.create_location_report(reply.toolCalls[0].arguments);
  assert.deepEqual(result, { downloaded: "report.pdf", place: { longitude: 1, latitude: 2 }, sections: ["summary", "inferences"] });
  assert.equal(describeAnalysisToolCall(call, result, true), "Downloaded the PDF report “report.pdf”");
  assert.match(buildAnalysisInstructions(), /create_location_report is only for a report about one place/);
});

test("a turn stops with the assistant's own words after too many steps", async () => {
  const messages = [{ role: "user", content: "go" }];
  const answer = await runAssistantTurn({ messages, maxSteps: 1, actions: "analysis steps", call: async () => ({ content: "", toolCalls: [{ id: "1", name: "list_tables", arguments: {} }] }), execute: async () => ({ count: 1n }) });
  assert.match(answer, /rounds of analysis steps/);
  assert.match(messages.find((message) => message.role === "tool").content, /"count":1/, "BigInt results are sent as numbers");
});
