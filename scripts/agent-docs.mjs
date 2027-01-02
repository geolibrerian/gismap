// Documentation for language models and agents, generated from the code's own
// contracts so it cannot drift: llms.txt, llms-full.txt, api/url-parameters.json,
// api/catalog.json and the /guides/ai-agents/ guide. Pure functions; files are
// read through readText(path).
import { POPULAR_SERVICES } from "../js/catalog.js";
import { EMBED_MODES } from "../js/embed-options.js";
import { MAP_SPEC_JSON_LIMIT, QR_SAFE_LENGTH } from "../js/map-share.js";
import { MARKER_GROUPS, MARKER_SYMBOLS } from "../js/renderer-spec.js";
import { SHARE_BASEMAPS, SHARE_CAMERA_ZOOM_MODES, SHARE_LAYER_TYPES, SHARE_LIMITS, SHARE_STYLE_NAMES } from "../js/share.js";

const SITE = "https://gismap.online";
export const MCP_ENDPOINT = "https://mcp.gismap.online/mcp";
export const CORN_URL = "https://services.arcgis.com/P3ePLMYs2RVChkJx/ArcGIS/rest/services/Corn/FeatureServer/0";

/** The worked example: U.S. county corn sales, with -1 ("Not Disclosed") kept out of the classes. */
export const CORN_SPEC = Object.freeze({
  version: 1,
  basemap: "gray-vector",
  layers: [{
    url: CORN_URL,
    renderer: { type: "choropleth", field: "CORN_SALES_IN_DOLLARS", method: "auto", ramp: "greens", exclude: [-1] },
  }],
});
/** A briefing about places rather than a dataset: each slide is a camera view of the basemap with text, so there are no layers. */
export const PLACES_BRIEFING_SPEC = Object.freeze({
  version: 1,
  title: "California landmarks",
  basemap: "usgs-imagery",
  camera: { center: [-120.4, 37], zoom: 5.3 },
  briefing: {
    slides: [
      { template: "title", title: "California landmarks", subtitle: "North to south" },
      { template: "map-narrative", title: "Yosemite Valley", camera: { center: [-119.57, 37.74], zoom: 12, tilt: 45 }, blocks: [{ type: "text", markdown: "A glacier-carved valley in the Sierra Nevada." }] },
    ],
  },
});
export const readableLink = (spec) => `${SITE}/#map=json:${encodeURIComponent(JSON.stringify(spec))}`;
export const CORN_LINK = readableLink(CORN_SPEC);
export const MICHIGAN_SPEC = Object.freeze({ version: 1, title: "Michigan county health", basemap: "gray-vector", camera: { center: [-85.5, 44.6], zoom: 5.5 }, layers: [{ url: "https://services.arcgis.com/P3ePLMYs2RVChkJx/ArcGIS/rest/services/County%20Health%20Rankings%202024/FeatureServer/2", type: "feature", where: "statecode = '26'", renderer: { type: "choropleth", field: "v001_rawvalue", method: "quantile", classes: 5, ramp: "greens" } }] });
export const MICHIGAN_LINK = readableLink(MICHIGAN_SPEC);
export const CORN_STYLED_LAYER_LINK = `${SITE}/?layer=${encodeURIComponent(CORN_URL)}&layerType=feature&style=choropleth&field=CORN_SALES_IN_DOLLARS&method=auto&ramp=greens&exclude=-1&basemap=gray-vector`;

/** Field names read from each service's metadata on 2026-11-01; a model with no tools can use these without guessing. */
const CURATED_KEY_FIELDS = Object.freeze({
  "usa-wildfires": ["IncidentName", "DailyAcres", "PercentContained"], "modis-active-fires": ["BRIGHTNESS", "FRP", "ACQ_DATE"],
  "active-hurricanes": ["STORMNAME", "MAXWIND"], "recent-hurricanes": ["STORMNAME", "INTENSITY"],
  "air-quality-pm25": ["city", "country", "value"], "california-fire-perimeters": ["FIRE_NAME", "YEAR_", "DECADES", "GIS_ACRES"],
  "usgs-seismic-activity": ["mag", "place", "eventTime"], "usgs-recent-earthquakes-map-service": ["mag", "place", "depth"],
  "ndfd-wind-gusts": ["label", "fromdate"], "ndfd-precipitation": ["label", "fromdate"], "ndfd-daily-temperature": ["Temp", "Period"],
  "historical-quakes": ["mag", "magType"], "usgs-earthquakes": ["mag", "place", "time"], "world-countries-generalized": ["COUNTRY", "ISO"],
});

export const REPORTING_RULE = "**Reporting.** Always return the actual URL. Then state one status (prepared, validated, loaded or verified) and one line listing what you could not check. Don't withhold a link because you couldn't verify it.";

/** The no-tools path, for llms.txt and SKILL.md. */
export function noToolsPath() {
  const list = POPULAR_SERVICES.map((item) => {
    const slug = item.slug || item.id;
    const fields = CURATED_KEY_FIELDS[slug];
    return `- \`${SITE}/?example=${slug}\`: ${item.description}${fields ? ` Key fields: ${fields.join(", ")}.` : ""}`;
  }).join("\n");
  return `- If you cannot fetch URLs: use a layer URL the user gave you or a curated dataset below, use \`style=auto\`, and don't invent field names.
- If the user gave places, not a layer: build a guided tour (\`#tour=json:\`) with their places as stops, and say the coordinates came from your own knowledge and should be checked.
- Report the result as prepared.

Curated datasets (the link needs no field names):

${list}`;
}

/** SKILL.md with its generated no-tools list brought up to date. */
export function generateSkillMarkdown(text) {
  const pattern = /(<!-- generated: no-tools path -->\n)[\s\S]*?(\n<!-- end generated -->)/;
  if (!pattern.test(text)) throw new Error("SKILL.md has lost its generated no-tools block.");
  return text.replace(pattern, (_, start, end) => `${start}${noToolsPath()}\n\n${REPORTING_RULE}${end}`);
}

/** Every link parameter, from share.js's own constants. */
export function buildUrlParameters() {
  const aligned = (description, example, extra = {}) => ({ type: "string", repeatable: true, indexAligned: "layer", description, example, ...extra });
  return {
    $comment: "Generated by scripts/build-examples.mjs from js/share.js. Query parameters go after ?, fragment parameters after #.",
    base: `${SITE}/`,
    limits: { maxLayers: SHARE_LIMITS.maxLayers, readableMapSpecCharacters: MAP_SPEC_JSON_LIMIT, qrSafeUrlLength: QR_SAFE_LENGTH },
    query: {
      layer: { type: "string", format: "uri", repeatable: true, maxItems: SHARE_LIMITS.maxLayers, description: "HTTPS URL of a public layer, service or GeoJSON file. No tokens or keys.", example: CORN_URL },
      layerType: aligned("Layer type; arcgis-auto detects it.", "feature", { values: [...SHARE_LAYER_TYPES], default: "arcgis-auto" }),
      title: aligned("Layer title.", "Corn sales"),
      where: aligned("Read-only SQL filter on the layer's fields.", "CORN_SALES_IN_DOLLARS >= 0"),
      style: aligned("A style without JSON.", "choropleth", { values: [...SHARE_STYLE_NAMES] }),
      field: aligned("The field a style uses (exactly as the service names it).", "CORN_SALES_IN_DOLLARS"),
      classes: aligned("Number of classes for choropleth and graduated styles.", "5", { type: "integer", minimum: 2, maximum: 9 }),
      method: aligned("How class breaks are chosen; auto picks from the values (quantile when skewed, natural breaks when clustered, equal interval when even).", "auto", { values: ["natural-breaks", "quantile", "equal-interval", "auto"], default: "natural-breaks" }),
      breaks: aligned("Comma-separated class upper bounds, for fixed classes that look the same whenever the map opens.", "1000000,10000000,50000000"),
      ramp: aligned("A named colour ramp.", "greens", { values: ["greens", "blues", "reds", "oranges", "purples", "viridis", "magma", "red-blue-diverging", "brown-teal-diverging"] }),
      exclude: aligned("Comma-separated codes drawn as \"No data\" and kept out of the classes.", "-1"),
      color: aligned("Hex colour for simple and graduated styles.", "d9951e"),
      opacity: aligned("0 (transparent) to 1 (opaque).", "0.8", { type: "number", minimum: 0, maximum: 1 }),
      basemap: { type: "string", values: [...SHARE_BASEMAPS], description: "The background map, applied before the scene starts.", example: "gray-vector" },
      zoom: { type: "string", values: [...SHARE_CAMERA_ZOOM_MODES], default: "layers", description: "layers fits the loaded data; none keeps the starting view.", example: "none" },
      center: { type: "string", pattern: "lon,lat", description: "View centre in degrees; use with scale or level.", example: "-93.6,42" },
      scale: { type: "number", minimum: 1, description: "Map scale denominator, with center.", example: "500000" },
      level: { type: "number", minimum: 0, maximum: 24, description: "Zoom level, with center.", example: "7" },
      example: { type: "string", values: POPULAR_SERVICES.map((item) => item.slug || item.id), description: "A curated dataset (see /api/catalog.json).", example: "usa-wildfires" },
      briefingExample: { type: "string", values: ["historical-quakes"], description: "Launch a finished, editable briefing example. historical-quakes loads the bounded Historical Quakes layer, source style, slides, and observed cinematic clip.", example: "historical-quakes" },
      tutorial: { type: "string", values: ["1"], description: "With briefingExample=historical-quakes, begin its step-by-step walkthrough after the finished briefing loads.", example: "1" },
      spec: { type: "string", format: "uri", description: "HTTPS URL of a CORS-enabled map-v1 JSON file.", example: "https://example.org/corn.map.json" },
      briefing: { type: "string", format: "uri", description: "HTTPS URL of a briefing file (briefing-v1 document, project or the app's briefing file).", example: "https://example.org/corn.briefing.json" },
      workflow: { type: "string", values: ["briefing", "tours", "tasks"], description: "Open in this mode instead of on the plain map. With modes, it must be one of those (tasks belongs to notes).", example: "briefing" },
      modes: { type: "string", list: "comma-separated", values: [...EMBED_MODES, "none"], description: "For a page that embeds the whole app: offer only these modes, comma-separated. notes covers field tasks, field notes and map notes; field is the separate Field collection page; none leaves only the map. Without it, all are offered. It hides controls and is not access control; a link that carries a briefing, tour or task still opens it.", example: "briefing,tours" },
      news: { type: "string", values: ["0"], description: "0 removes What's new from the side panel, and its setting. Nothing is saved in the browser.", example: "0" },
      via: { type: "string", pattern: "^[a-z0-9-]{1,32}$", description: "Optional name of the agent or tool that wrote the link, for aggregate counts only. Never personal data.", example: "claude" },
    },
    fragment: {
      map: { type: "string", description: `json:<URI-encoded map-v1 JSON> (readable, at most ${MAP_SPEC_JSON_LIMIT} characters) or the compressed z… form from mapSpec.createLink.`, example: CORN_LINK.split("#")[1].slice(4) },
      briefing: { type: "string", description: "A briefing link payload (from the app or briefing.createLink)." },
      slide: { type: "string", description: "Open a briefing at this slide id." },
    },
  };
}

/** A ?layer= link for a catalog entry; a service root is left to arcgis-auto to resolve. */
export const layerLink = (item) => `${SITE}/?layer=${encodeURIComponent(item.url)}&layerType=${/\/\d+$/.test(item.url) ? item.serviceType || "arcgis-auto" : "arcgis-auto"}`;

/** The curated datasets, with ready links. */
export function buildCatalog() {
  return {
    $comment: "Generated by scripts/build-examples.mjs from js/catalog.js.",
    count: POPULAR_SERVICES.length,
    datasets: POPULAR_SERVICES.map((item) => ({
      slug: item.slug || item.id,
      title: item.title,
      url: item.url,
      type: item.serviceType || "arcgis-auto",
      category: item.category || null,
      provider: item.provider || null,
      description: item.description || "",
      tags: item.tags || [],
      link: `${SITE}/?example=${encodeURIComponent(item.slug || item.id)}`,
      layerLink: layerLink(item),
      ...(item.featured ? { page: `${SITE}/examples/${item.slug}/` } : {}),
      ...(item.briefingTutorial ? { briefingTutorial: `${SITE}/?briefingExample=${encodeURIComponent(item.briefingTutorial)}&tutorial=1` } : {}),
    })),
  };
}

const code = (lang, text) => ({ code: { lang, text } });

/** The agent guide as data, so the web page and llms-full.txt say the same thing. */
export function agentGuide({ errorCodes = {} } = {}) {
  return {
    title: "Making maps with an AI agent",
    description: "How a language model or agent makes a GISMap Online map: a link written by hand, code that builds one, or a browser it drives.",
    intro: "GISMap Online opens a map from a link. An agent that can only write text can make a map by writing one JSON object into a URL; agents that run code or drive a browser get validation, statistics and live control. No API key, account or server call is needed.",
    sections: [
      {
        heading: "0. MCP client: call the tools",
        paragraphs: [
          `If your client supports MCP, connect it to \`${MCP_ENDPOINT}\` (Streamable HTTP, no authentication) and call the tools instead of writing the link yourself. \`gismap_create_map\` takes a map-v1 spec and returns a checked link. \`gismap_add_layer\` and \`gismap_style_layer\` take the whole map back and return a new one. Open its links as returned: a heat map link includes \`?engine=arcgis\`, because the default engine cannot draw heat maps. \`gismap_validate_config\` checks a spec without making a link.`,
          "The server keeps nothing between calls and never fetches the data, so its links are prepared, not verified. Briefings, guided tours, field tasks, embed links, location reports and analysis steps are not available over MCP yet: write those links with the workflows below.",
        ],
        ...code("json", JSON.stringify({ name: "gismap_create_map", arguments: { config: CORN_SPEC } }, null, 2)),
        after: [`Worked example, two turns with the real calls and links: ${SITE}/examples/ai/mcp-earthquakes/`, "Setup for Claude, VS Code, Cursor and other clients: https://mcp.gismap.online/"],
      },
      {
        heading: "1. Chat-only model: write a link",
        paragraphs: [
          "Look at the service's fields first by opening the layer URL with ?f=pjson appended, and pick a numeric field. Then write a map-v1 spec and put it after #map=json: in the address (URI-encode it when you can).",
          "Worked example: U.S. county corn sales. The publisher's own style labels -1 as \"Not Disclosed\" (546 of 3,074 counties), so -1 is listed in exclude: those counties are drawn grey as \"No data\" instead of pulling the colour classes down. sources.inspect reports codes like this as sentinels.",
          "\"method\": \"auto\" lets the app choose the class breaks from the data (corn sales are skewed, so it picks quantile classes). Not sure which style suits a field at all? Write { \"type\": \"auto\", \"field\": \"CORN_SALES_IN_DOLLARS\" } and the app chooses. Saving or sharing from the app records the chosen classes, so the map then looks the same for everyone.",
        ],
        ...code("json", JSON.stringify(CORN_SPEC, null, 2)),
        after: [`Link: ${CORN_LINK}`, `For one layer and one field there is a shorter form with no JSON: ${CORN_STYLED_LAYER_LINK}`],
      },
      {
        heading: "2. Code-running agent: inspect, validate, link",
        paragraphs: ["Import the pure core (a browser, Deno, or Node with a clone of the repository: import ./js/gismap-core.js), inspect the source, validate the spec, and create a link. Python can build the readable link by hand."],
        ...code("js", `import { sources, mapSpec } from "https://gismap.online/js/gismap-core.js";

const url = "${CORN_URL}";
const meta = await sources.inspect(url); // fields, scale range, freshness, sentinels
const exclude = meta.sentinels
  .filter((code) => code.field === "CORN_SALES_IN_DOLLARS" && code.source !== "heuristic")
  .map((code) => code.value); // [-1]
const spec = { version: 1, basemap: "gray-vector", layers: [{ url, renderer: { type: "choropleth", field: "CORN_SALES_IN_DOLLARS", exclude } }] };
const { valid, issues } = mapSpec.validate(spec);
const { url: link, qr } = await mapSpec.createLink(spec); // compressed; { compress: false } gives #map=json:`),
        after: [],
        extra: code("python", `import json, urllib.parse

spec = {"version": 1, "basemap": "gray-vector", "layers": [{"url": "${CORN_URL}",
        "renderer": {"type": "choropleth", "field": "CORN_SALES_IN_DOLLARS", "exclude": [-1]}}]}
link = "https://gismap.online/#map=json:" + urllib.parse.quote(json.dumps(spec, separators=(",", ":")), safe="")`),
      },
      {
        heading: "3. Browser-automation agent: drive the page",
        paragraphs: ["Wait for gisMapOnline.ready (or the gismap:ready event, or <html data-gismap-state=\"ready\">), add layers, fit the camera, and read describe() to check the result. layers.suggestStyles ranks the styles that suit a field, each with a reason and its class breaks; apply one with its pinnedSpec."],
        ...code("js", `await gisMapOnline.ready;
const layer = await gisMapOnline.layers.add("${CORN_URL}", {
  renderer: { type: "choropleth", field: "CORN_SALES_IN_DOLLARS", ramp: "greens" }, // sentinels excluded by default
});
await gisMapOnline.camera.fitTo(layer.id);
const { options } = await gisMapOnline.layers.suggestStyles(layer.id, { field: "CORN_SALES_IN_DOLLARS" });
await gisMapOnline.layers.update(layer.id, { renderer: options[0].pinnedSpec }); // the recommended style
console.log(gisMapOnline.describe().state); // layers, basemap, camera, issues
const { url } = await gisMapOnline.mapSpec.createLink(gisMapOnline.mapSpec.fromCurrent());`),
        after: ["Discover the live registry with gisMapOnline.actions.list() and actions.describe(id). Execute an action with actions.execute({ id, input, expectedRevision }); the revision is optional and only detects changes in the public state projection, not all private or camera changes. Inputs are checked against the declared schema and the existing tool validator before execution; unsupported schema keywords fail closed. Tools without input schemas remain available through the legacy application.runTool but cannot be executed through actions.execute. Outputs are not yet schema-validated; action results can contain session data, so invoke explicitly in a trusted page context. The public state snapshot remains privacy-preserving. The in-page action registry has no REST or MCP endpoint. For remote MCP, use `https://mcp.gismap.online/mcp`."],
      },
      {
        heading: "Verify the artifact: Michigan county health",
        paragraphs: [
          "Inspect the layer metadata and query actual values before choosing fields. The 2024 County Health Rankings layer 2 is polygon geometry; statecode is a string containing state FIPS, and v001_rawvalue is age-adjusted years of potential life lost per 100,000. On 2026-10-20, statecode = '26' returned 83 Michigan counties. Counts and service availability can change.",
          "Source metadata: https://services.arcgis.com/P3ePLMYs2RVChkJx/ArcGIS/rest/services/County%20Health%20Rankings%202024/FeatureServer/2?f=pjson. Test each where clause using that layer's /query endpoint with f=json and returnCountOnly=true. A successful service query does not prove the GISMap Online layer loaded, rendered or reopened.",
          "The following filters were accepted by that layer on 2026-10-20. IS NULL tests database null, not missing-value codes; inspect the publisher's metadata and sentinels before deciding which values to exclude. Do not assume other services use these names or codes.",
          "Use mapSpec.prepareVerification(spec) in the browser or core for an offline report; not_checked means exactly that. In a browser, await mapSpec.load(spec).ready, examine issues, layer configuration and rendered features, then open the generated URL in a fresh page and verify again. Report any unavailable steps. Always provide the actual URL, not just a button label.",
        ],
        ...code("sql", `statecode = '26'
v001_rawvalue > 0
statecode = '26' AND v001_rawvalue > 0
statecode = '26' AND v001_rawvalue IS NULL
statecode = '26' AND v001_rawvalue IS NOT NULL`),
        after: [`Michigan share URL (prepared; browser rendering and reopening not independently verified): ${MICHIGAN_LINK}`, "Prepared: spec or URL constructed. Validated: GISMap Online's validator accepted it (review warnings). Loaded: required layers loaded in the application. Verified: intended features, filter, style and camera were confirmed, including reopening the share link. Do not imply a later stage was completed when it was not."],
      },
      {
        heading: "Refine an existing map into multiple views",
        paragraphs: [
          "Choose the simplest working interface: simple ?layer= parameters for basic filtering and a supported style; map-v1 JSON for independent layers, categorized colors, camera, opacity and legends; or the in-page API for the currently open map. Do not stop at advice when a requested change can be expressed declaratively.",
          "For an existing #map= link use mapSpec.decode(payload), which also handles supported compressed map payloads. For a simple ?layer= URL, parseShareParameters and mapSpec.fromShareParameters reconstruct the spec. For a hosted ?spec= fetch the trusted file; for an open map use gisMapOnline.mapSpec.fromCurrent(). If compressed decoding is unavailable, ask for the original JSON or an uncompressed #map=json: link rather than guessing. Preserve filters, camera and basemap, check validation warnings, and don't replace the user's source with a different one.",
          "The example begins with a California historical fire-perimeters filter and derives two independent maps. On 2026-10-20 the layer metadata identified polygon geometry, numeric YEAR_ and GIS_ACRES fields, and its service accepted the filter. These links are prepared and statically validated; rendered styles and share-link reopening still need a browser check.",
        ],
        ...code("js", `import { mapSpec } from "https://gismap.online/js/gismap-core.js";
import { parseShareParameters } from "https://gismap.online/js/share.js";
const previous = new URL("https://gismap.online/?layer=https%3A%2F%2Fservices1.arcgis.com%2FjUJYIo9tSA7EHvfZ%2FArcGIS%2Frest%2Fservices%2FCalifornia_Historic_Fire_Perimeters%2FFeatureServer%2F0&layerType=feature&where=YEAR_%20%3E%3D%202000%20AND%20YEAR_%20%3C%3D%202010&basemap=gray-vector&center=-120%2C37.5&level=5");
const payload = new URLSearchParams(previous.hash.slice(1)).get("map");
const base = payload ? await mapSpec.decode(payload) : mapSpec.fromShareParameters(parseShareParameters(previous.search));
const colors = ["#8e0152", "#d73027", "#f46d43", "#fdae61", "#fee08b", "#66a61e", "#1b9e77", "#1f78b4", "#6a3d9a", "#a6761d", "#4d4d4d"];
const year = structuredClone(base), acres = structuredClone(base);
year.layers[0].renderer = { type: "categories", field: "YEAR_", maxCategories: 11, colors: Object.fromEntries(colors.map((c, i) => [String(2000 + i), c])) };
acres.layers[0].renderer = { type: "choropleth", field: "GIS_ACRES", classes: 5, method: "quantile", classColors: ["#ffffb2", "#fecc5c", "#fd8d3c", "#f03b20", "#bd0026"] };
for (const spec of [year, acres]) {
  const report = await mapSpec.prepareVerification(spec);
  console.log(report.url, report.checks, report.warnings, report.errors);
}`),
        after: ["Inspect source fields and validate both renderers against them; then open each URL in GISMap Online, confirm the filter, map, legend, categories and acreage classes, and reopen it. Category and class generation can use sampled data. A generated URL alone is not verified. Numeric year-slider authoring is not defined in map-v1; treat it as an enhancement rather than claiming support.", "Prepared examples and source JSON: https://gismap.online/examples/ai/california-fire-refinement/"],
      },
      {
        heading: "4. Handling errors",
        paragraphs: ["Every error from the API is a GisMapError with a code and a hint written for agents. When a map spec opens, problems are listed in describe().state.issues instead of stopping the map."],
        table: { columns: ["Code", "What to do"], rows: Object.entries(errorCodes) },
      },
      {
        heading: "5. Data caveats",
        list: [
          "Sentinels: some services store codes such as -1 or -9999 for \"not disclosed\" or \"no data\". sources.inspect and layers.list() report them; statistics leave them out and choropleths draw them as \"No data\". Sample-based guesses (source: heuristic) are reported but never applied.",
          "Scale ranges: a publisher can hide a layer above or below a scale (Corn hides itself zoomed in past 1:144,447). Set ignoreServiceScaleRange: true to draw it at every zoom.",
          "Record limits: services return at most maxRecordCount features per request. Statistics computed from loaded features are labelled as a sample when the layer has more.",
          "Freshness: sources.inspect and layers.list() give dataLastEditDate; say how current the data is when you describe it.",
          "Access: services must be public, HTTPS and allow browser (CORS) access. URLs with tokens or keys are refused.",
        ],
      },
    ],
  };
}

const escapeHtml = (value = "") => String(value).replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);
// Text in backticks becomes code and is never a link; other URLs become links.
const linkify = (text) => escapeHtml(text).replace(/`([^`]+)`|(https:\/\/[^\s<]+)/g, (_, codeText, url) => codeText ? `<code>${codeText}</code>` : `<a href="${url}">${url.length > 90 ? `${url.slice(0, 87)}…` : url}</a>`);

export function renderGuideHtml(guide) {
  return guide.sections.map((section) => [
    `<h2>${escapeHtml(section.heading)}</h2>`,
    ...(section.paragraphs || []).map((text) => `<p>${linkify(text)}</p>`),
    section.code ? `<pre><code class="language-${section.code.lang}">${escapeHtml(section.code.text)}</code></pre>` : "",
    ...(section.after || []).map((text) => `<p>${linkify(text)}</p>`),
    section.extra?.code ? `<pre><code class="language-${section.extra.code.lang}">${escapeHtml(section.extra.code.text)}</code></pre>` : "",
    section.table ? `<table><thead><tr>${section.table.columns.map((column) => `<th>${escapeHtml(column)}</th>`).join("")}</tr></thead><tbody>${section.table.rows.map((row) => `<tr>${row.map((cell, index) => `<td>${index === 0 ? `<code>${escapeHtml(cell)}</code>` : escapeHtml(cell)}</td>`).join("")}</tr>`).join("")}</tbody></table>` : "",
    section.list ? `<ul>${section.list.map((item) => `<li>${escapeHtml(item)}</li>`).join("")}</ul>` : "",
  ].filter(Boolean).join("\n")).join("\n");
}

export function renderGuideMarkdown(guide) {
  return guide.sections.map((section) => [
    `### ${section.heading}`,
    ...(section.paragraphs || []),
    section.code ? `\`\`\`${section.code.lang}\n${section.code.text}\n\`\`\`` : "",
    ...(section.after || []),
    section.extra?.code ? `\`\`\`${section.extra.code.lang}\n${section.extra.code.text}\n\`\`\`` : "",
    section.table ? [`| ${section.table.columns.join(" | ")} |`, `| ${section.table.columns.map(() => "---").join(" | ")} |`, ...section.table.rows.map((row) => `| \`${row[0]}\` | ${row[1]} |`)].join("\n") : "",
    section.list ? section.list.map((item) => `- ${item}`).join("\n") : "",
  ].filter(Boolean).join("\n\n")).join("\n\n");
}

/** The marker names by group, as one line. */
const markerNames = () => Object.entries(MARKER_GROUPS).map(([group, heading]) => `${heading}: ${Object.keys(MARKER_SYMBOLS).filter((name) => MARKER_SYMBOLS[name].group === group).join(", ")}.`).join(" ");

/**
 * `examples` (optional): the worked examples for chatbots and agents,
 * { items: [{ title, url, summary }], markdown } (scripts/ai-examples.mjs).
 */
export function buildLlmsTxt({ capabilities, examples = null }) {
  return `# GISMap Online

> GISMap Online is a free, open-source, browser-based GIS workspace for people and AI agents to explore, style and share geographic data in 2D and 3D. A language model can make a map for someone by producing a URL: no API key, account or server call is needed. It opens public ArcGIS REST (FeatureServer, MapServer, ImageServer), GeoJSON, WMS, WFS and KML sources over HTTPS.

## If you have no tools

${noToolsPath()}

The map in a link is one JSON object (map-v1): layers with filters and styles, basemap, camera. It can also carry "analysis" steps the browser runs after loading, such as [{"operation":"buffer","input":0,"options":{"distanceKm":5}}]; the operations are in /api/capabilities.json under map.analysisOperations. It can open linked chart panels beside the map with "charts", such as [{"type":"bar","layer":0,"dimension":"POOState","style":{"topN":10}}]: field names only, and the numbers are computed from the layer when the link opens. It can offer a Location Intelligence Report (PDF) about one place with "report": {"type":"location","at":[lon,lat],"sections":{"summary":"…","inferences":[{"statement":"…","basis":["<layer>"],"confidence":"medium"}],"context":"…"}}: you write the analysis after reading the layers at the place, and the viewer's browser adds the data there, the sources and links back to the map (${SITE}/skills/gismap/references/location-report.md). Write it after #map=json: in the URL. Invalid parts are skipped and reported; the rest of the map still opens.

## If your client supports MCP

Connect to \`${MCP_ENDPOINT}\` (Streamable HTTP, no authentication) and call the tools instead of writing links by hand:

- \`gismap_create_map\`: a map-v1 spec in, a checked link out
- \`gismap_add_layer\`: add a public HTTPS layer to a map
- \`gismap_style_layer\`: restyle one layer of a map. Keep the \`?engine=arcgis\` that a heat map link includes: the default engine cannot draw heat maps
- \`gismap_validate_config\`: check a spec without making a link

Each edit takes the whole map and returns a new one; nothing is stored. The links are prepared, not verified: the server does not load the data. Guided tours, briefings, field tasks and location reports still use links, written as described below. Setup for each client: https://mcp.gismap.online/. Worked example: [earthquakes in two turns](${SITE}/examples/ai/mcp-earthquakes/).

## Links a chatbot can write (no code, no account)

Every GISMap Online artifact can be written as one link: URI-encode the JSON (encodeURIComponent) after \`json:\`. Return the link to the user; it opens the finished result. To credit the agent that wrote it, start the link with \`?via=<agent>\`, as in \`${SITE}/?via=<agent>#map=json:…\` (lowercase letters, digits and hyphens; aggregate counts only, never personal data).

- Map: \`https://gismap.online/#map=json:{"version":1,"layers":[{"url":"<layer URL>","where":"<filter>","renderer":{"type":"choropleth","field":"<FIELD>","ramp":"purples"}}],"basemap":"gray-vector"}\`
- Map with a linked chart: add \`"charts":[{"type":"bar","title":"…","layer":0,"dimension":"<CATEGORY FIELD>","measure":{"field":"<NUMERIC FIELD>","aggregation":"sum"},"placement":"right","style":{"topN":10,"theme":"futuristic"}}]\` to the map JSON (leave \`measure\` out to count features). The chart's colours follow the layer's style; hovering a mark highlights its features and clicking zooms to them.
- Hexagon map from points: add \`"analysis":[{"operation":"hexbin","input":0,"options":{"method":"h3","resolution":7,"statistic":"mean","field":"<NUMERIC FIELD>","extrude":true}}]\` to the map JSON. Points are summarised in H3 cells (resolution 0 to 15, higher is finer; 7 is about 5 km², 9 about 0.1 km²) and coloured by the statistic: count, density (points per km²), or the sum, mean, min or max of a numeric field. \`"method":"turf","cellKm":2\` makes hexagons of a chosen side instead. \`"keepEmpty":true\` keeps cells with no points, and an \`"overlay"\` polygon layer limits the bins to a study area. Each cell records h3_id or cell_id, point_count, cell_area_km2, density_km2, the field's statistics and complete (false when the layer had more than 100,000 features and only the first were read).
- Dot-density points from polygons: \`{"operation":"random-points","input":0,"options":{"field":"<POPULATION FIELD>","unitsPerPoint":100}}\` places one random point per 100 of the field inside each polygon (leave unitsPerPoint out for about 10,000 points). The points are the same each time the link opens (\`"seed"\` changes them). Each point records polygon_index and represents (the amount it stands for). A later step can use an earlier step's result as its input with \`{"step":0}\`, and \`"visible":false\` hides a step's layer: random points followed by \`{"operation":"hexbin","input":{"step":0},"options":{"statistic":"sum","field":"represents","extrude":true}}\` makes a 3D population hexagon map. Random points read up to 50,000 polygons and hexbin up to 100,000 points; for bigger layers add \`"area":"view"\` to the options, which reads only the features in the map view (set "camera" to the area).
- Briefing (slides): add \`"briefing":{"layerId":"<layer URL>","selection":{"useAll":true},"slides":[{"template":"title","title":"…"},{"template":"key-numbers","title":"At a glance","blocks":[{"type":"stat","stat":"count","label":"Features"}]},{"template":"feature","title":"…","featureId":"<OBJECTID>","fit":"feature","blocks":[{"type":"text","markdown":"…"}]}]}\` to the map JSON; the link opens presenting (schema: [briefing-v1](${SITE}/schemas/briefing-v1.schema.json)).
- Briefing about places, with no dataset: leave \`layers\` out and give each \`map-narrative\` slide its own camera, such as \`${JSON.stringify(PLACES_BRIEFING_SPEC)}\`. Only a map with briefing slides can leave \`layers\` out. \`feature\` slides and \`stat\` blocks read a layer, so they need one; if a public dataset fits the question, use it.
- Guided tour: \`https://gismap.online/?tourOnly=1#tour=json:{"title":"…","autoplay":true,"stops":[{"name":"Coit Tower","caption":"…","lat":37.80238,"lon":-122.40583,"zoom":17,"tilt":55,"heading":200,"basemap":"usgs-imagery","seconds":6}]}\`
- LiDAR or 3D model (MapLibre engine): a map layer with \`"type":"pointcloud"\` (COPC or EPT, streamed; LAS, LAZ, XYZ, read whole) or \`"type":"model"\` (glTF/GLB, OBJ, PLY) and \`"scene3d":{"crs":"EPSG:26910","classes":[3,4,5,14],"colorBy":"classification"}\` or, for models, \`"scene3d":{"anchor":[lon,lat,0],"heading":0,"scale":1}\`. A photographic capture (Gaussian splats: SPZ, SOG, PLY, SPLAT, KSPLAT) is \`"type":"splat"\` with the same placement plus \`pitch\` and \`roll\`.
- Field task: \`https://gismap.online/?workflow=tasks#fieldTask=json:{"title":"…","location":"…","lat":37.75972,"lon":-122.42713,"notes":"…","steps":["…","…"]}\` (up to 10 steps and 5 features: \`{"layerUrl","objectId","lat","lon","label"}\`).

Readable links hold up to 8,192 characters. Inspect real fields first (\`<layer URL>?f=pjson\`) when you can fetch. Use \`usgs-imagery\` for aerial imagery on the default MapLibre engine; it covers the United States only and is blank elsewhere. Step-by-step: [agent recipes](${SITE}/agent-recipes/).

## What can AI agents create with GISMap Online?

Print-ready PDFs and branded Smart Images come from \`gisMapOnline.print\` in a running page; see the [print reference](${SITE}/skills/gismap/references/print.md).

Location Intelligence Reports are PDFs about one place in fixed sections. You write the summary, inferences (each with its basis layers and a confidence), context and next steps after reading the layers there. The app adds the data at the place, the sources and a full-page map linking back. Put them in a map link's \`report\`, or call \`gisMapOnline.reports.location\` in a running page. See the [location reports reference](${SITE}/skills/gismap/references/location-report.md) and the [worked example](${SITE}/agent-recipes/location-report/).

Finished maps, linked charts and Instant Dashboards, briefings, guided tours, field task packages, 3D maps, cinematic presentations and themed maps. Start with [Discover](${SITE}/discover/) and the [examples](${SITE}/examples/) when choosing a public workflow. Each recipe gives the interface to use (a URL you write, a standalone JavaScript module, or the in-page API; never a hosted REST endpoint), how to verify the result, and its limits: [recipe pages](${SITE}/agent-recipes/) · [recipe catalog (JSON)](${SITE}/api/agent-recipes/index.json). For engine-specific work, read the [Map engines guide](${SITE}/discover/engines/) before selecting styling or 3D behavior.


| User asks for… | Agent selects… | Primary artifact |
| --- | --- | --- |
| Map this data and color it by population | [interactive-map](${SITE}/skills/#recipe-interactive-map) | Filtered, styled interactive map |
| Create slides about these districts | [interactive-briefing](${SITE}/skills/#recipe-interactive-briefing) | Map-based briefing |
| Show me these locations in sequence | [geographic-tour](${SITE}/skills/#recipe-geographic-tour) | Guided geographic tour |
| Inspect this location and complete these tasks | [field-tasks](${SITE}/skills/#recipe-field-tasks) | Five-task fieldwork package |
| Make the county heights represent acreage | [3d-extrusion](${SITE}/skills/#recipe-3d-extrusion) | 3D extruded map |
| Make a hexagon map of these points, in 2D or 3D | [hexagon-binning](${SITE}/skills/#recipe-hexagon-binning) | H3 or custom hexagon map with statistics |
| Make a dot-density map, one dot per 50 people | [dot-density](${SITE}/skills/#recipe-dot-density) | Random dots from polygon counts, optionally binned into hexagons |
| Write a report on this place from these layers, as a PDF | [location-report](${SITE}/skills/#recipe-location-report) | Sectioned Location Intelligence Report with inferences and links back to the map |
| Separate overlapping events by year and height | [spatial-3d-chart](${SITE}/skills/#recipe-spatial-3d-chart) | 3D spatial chart and five-scene Brief |
| Show this LiDAR or CAD model in 3D | [lidar-and-3d-models](${SITE}/skills/#recipe-lidar-and-3d-models) | Point cloud or 3D model map |
| Make a printable map, poster or Smart Map Image | [print-map](${SITE}/agent-recipes/print-map/) | Branded PDF or Smart Image |
| Give me the project file for this derived data | [project-package](${SITE}/agent-recipes/project-package/) | Verified .gisx project package |
| Make the map feel like Halloween in California | [vibe-map](${SITE}/skills/#recipe-vibe-map) | Coordinated theme and styled map |
| Make a Brief from our GISMap SI data and publish it | [si-publishing](${SITE}/agent-recipes/si-publishing/) (experimental, GISMap SI alpha) | Draft link for the person; they sign in and press Publish |
| Turn this layer into an interactive dashboard | [dashboard workflow](${SITE}/skills/gismap/references/dashboard-chart-animation.md) | Linked chart panel, skin, basemap and map filtering |
| Animate observed changes in this layer | [cinematic animation](${SITE}/skills/gismap/references/dashboard-chart-animation.md#cinematic-animation) | Evidence-preserving playback, clip or poster |
| Put this configured map on my website | [embedding](${SITE}/skills/gismap/references/sharing.md#embeds) | Public map link and ready-to-paste iframe |

Combine recipes for one request: a 3D fire-history map with chronological strata, a linked dashboard, a five-slide briefing and a QR uses interactive-map, spatial-3d-chart, vibe-map and interactive-briefing. Check compatibility, virtual-Z semantics, actual outputs and reopening; do not assume every combination is portable.

## Charts, Instant Dashboards and animation

Inspect the actual layer before choosing a chart. Use category or time values for grouping and a verified numeric measure for sum/mean/min/max; otherwise use count. Chart Builder supports bar, column, line, area, histogram, scatter, bubble, box, donut, metric, conventional 3D bar/scatter and map-chart presets. Its destinations are Chart panel, Instant Dashboard, On the map and Brief slide. A chart scope can be filtered, all, viewport or selected data; label a bounded browser query, sample or partial response honestly.

For a fast, coherent dashboard in an active GISMap Online session, use \`create_instant_dashboard\` only after inspecting a loaded queryable layer. Choose a skin and basemap based on the subject and data density: \`skin\` basemap follows the selected skin on MapLibre, while the renderer must still keep meaningful data colours and readable contrast. The resulting chart marks must filter/select the matching map records; activate a bar, donut segment or grouped mark, then clear the map filter and verify both states.

A map-v1 link carries chart panels in its \`charts\` list: type, dimension, measure, the layer (its position in \`layers\` or its URL), \`style\` (palette, theme, topN, other, hidden) and placement (right or bottom). Opening it adds each chart beside the map, linked to its layer, and leaves the sidebar as it is; \`mapSpec.fromCurrent()\` writes the open chart panels back into \`charts\`. Worked example: [wildfires by state](${SITE}/examples/ai/wildfires-by-state-chart/). The link does not carry the skin chosen by an Instant Dashboard unless \`skin\` is set, nor other application panels, floating positions or panel sizes in pixels; the app's Share menu link carries no charts. Reopen the link and check the chart before calling the dashboard shared.

Chart colours follow the layer's map style by default (\`style.palette: "inherit"\`): a chart grouped by the styled category field takes the map's category colours, classed and ramped styles colour marks along the same ramp, and a single symbol (including a 3D extrusion) colours every mark. Keep that link when the colours carry meaning; \`theme\` (the interface skin) and \`neon\` are the alternatives. \`style.topN\` sets how many categories show (0 = all), \`style.other\` groups the rest as one clickable "Other" mark (\`group\`) or leaves them out (\`hide\`), and \`style.hidden\` lists categories left out by name; say so when categories are left out. \`create_instant_dashboard\` accepts \`chartTheme\`: \`futuristic\` draws a neon HUD for operations, tech or night-time subjects, and \`auto\` (default) uses it with the violet-circuit, velvet-orbit and wavelength skins. Hovering a chart mark highlights its features on the map and clicking one also zooms to them. Adding a chart to the ordinary workspace leaves the sidebar panels as they were.

Cinematic mode is for observed records or explicit numeric scenarios, not an inference engine. Confirm the source date/time or numeric field, units and time zone; disclose whether playback is instant, cumulative, rolling or scenario-based. Keep effects subordinate to the source data, test local and overview scales, respect reduced-motion behavior, and pause/remove an effect before removing its layer. Verify that no derived or ghost overlay remains. Effects are primarily a MapLibre capability; another engine may render the source without the animated effect.

## Embed a configured public map

When a user wants to publish a configured map on another site, use \`get_map_embed\` if you are the in-app Map assistant (input: optional \`title\` and \`height\`; output: the embed URL and iframe HTML) or \`createEmbedUrl\` / \`createEmbedIframe\` from [embed-share.js](${SITE}/js/embed-share.js). A map embed preserves public layers, styles, filters, camera, basemap and skin from the share URL. It cannot carry local files, device-only layers, private service URLs, credentials or tokens. Test the final iframe in its destination page.

## Make a map from a URL (no code)
- One layer: \`${SITE}/?layer=<HTTPS service URL>&layerType=feature\`
- Styled: add \`&style=choropleth&field=<FIELD>&method=auto&ramp=greens&exclude=-1&basemap=gray-vector\` (\`method=auto\` picks the class breaks from the data)
- Not sure which style suits the field: \`&style=auto&field=<FIELD>\` lets the app choose
- Full control: \`${SITE}/#map=json:<URI-encoded map-v1 JSON>\` (at most ${MAP_SPEC_JSON_LIMIT} characters) or \`?spec=<URL of a hosted map-v1 JSON file>\`
- Inspect a service's fields first: append \`?f=pjson\` to the layer URL.
- Worked example: ${CORN_LINK}

## Finish and verify the map
1. Retrieve source metadata (append ?f=pjson), inspect actual fields and query real filter values; do not guess field names. Check the publisher's null and sentinel conventions.
2. Construct a map-v1 spec and validate it and its renderer. In code, mapSpec.prepareVerification(spec) returns a URL and an offline report; metadata, filtering, rendering and reopening remain not_checked until independently tested.
3. Generate the canonical URL using mapSpec.createLink or URI-encoded #map=json: JSON. Return the actual URL to the user.
4. With browser access, open it, wait for layers, check issues and the intended features, filter, style and camera, then reopen the share URL.
5. ${REPORTING_RULE} Definitions: [sharing](${SITE}/skills/gismap/references/sharing.md#status-definitions).

Follow-up refinement: [derive year and acreage maps from one filtered California fire map](${SITE}/examples/ai/california-fire-refinement/). Preserve the source, filter, basemap and camera; use map-v1 when a simple URL is insufficient. The linked example reports which checks remain unverified.

## Contracts
- [Map spec schema](${SITE}/schemas/map-v1.schema.json): layers, renderers, filters, linked charts, camera, basemap
- [Renderer schema](${SITE}/schemas/renderer-v1.schema.json): choropleth, graduated symbols, categories, heat map, simple
- [Briefing schema](${SITE}/schemas/briefing-v1.schema.json): slides that present a map
- [Layer style schema](${SITE}/schemas/layer-style-v1.schema.json): a reusable 2D or 3D layer file from Style › Advanced (colour, 3D height, filter, opacity); \`gisMapOnline.layerStyles\` saves, applies and turns it into a map link or briefing
- [Agent recipe schema](${SITE}/schemas/agent-recipe-v1.schema.json): the format of /api/agent-recipes/*.json
- Tours and field tasks without the app: \`createEmbeddedTourUrl\` from [tour-share.js](${SITE}/js/tour-share.js) and \`createFieldTaskUrl\` from [field-task-share.js](${SITE}/js/field-task-share.js) build their links (see the [tour](${SITE}/agent-recipes/geographic-tour/) and [field task](${SITE}/agent-recipes/field-tasks/) recipes)
- Public embeds: \`createEmbedUrl\` and \`createEmbedIframe\` from [embed-share.js](${SITE}/js/embed-share.js) make map, briefing or tour iframe URLs; the share URL remains authoritative
- [URL parameters](${SITE}/api/url-parameters.json): every query and fragment parameter
- [Capabilities](${SITE}/api/capabilities.json): in-page API, tools, error codes, limits
- [Application manifest](${SITE}/api/manifest.json) and [API explorer](${SITE}/api/explorer/): privacy-safe state and live registry discovery
- [TypeScript types](${SITE}/js/gismap-core.d.ts)

## Guides
- [GISMap Online Agent Skill](${SITE}/skills/): installable instructions, validation and implementation proposal
- [Making maps with an AI agent](${SITE}/guides/ai-agents/): chat-only, code-running and browser-driving recipes
- [AI ArcGIS map generator](${SITE}/ai-arcgis-map-generator/): inspect a FeatureServer, style a map, and share a working link
- [ArcGIS FeatureServer viewer](${SITE}/arcgis-feature-service-viewer/)
${examples?.items?.length ? `\n## Worked examples\n${examples.items.map((item) => `- [${item.title}](${item.url}): ${item.summary}`).join("\n")}\n` : ""}
## Data
- [Curated public datasets (JSON)](${SITE}/api/catalog.json): ${POPULAR_SERVICES.length} services with ready links

## Limits
- At most ${SHARE_LIMITS.maxLayers} layers per map; HTTPS only; URLs containing tokens or keys are refused; sources must allow browser (CORS) access.
- Layer types: ${(capabilities.layerTypes || []).join(", ")}.
- Renderer types: ${(capabilities.rendererTypes || []).join(", ")}.
- Marker pictures: on point layers, \`simple\` and \`graduated-symbols\` styles take \`marker\`, a built-in picture drawn in place of the circle, and \`categories\` takes \`markers\`, a picture per value: \`{ "type": "categories", "field": "SPECIES", "markers": { "Oak": "broadleaf", "Trout": "fish" } }\`. The animated ones move on the MapLibre engine and stand still on ArcGIS. ${markerNames()}
- Basemaps: ${(capabilities.basemaps || [...SHARE_BASEMAPS]).join(", ")}.
- Colour ramps: ${(capabilities.ramps || []).join(", ")}.

## GISMap SI (planned server side)
GISMap Online stores nothing on a server: a map lives in its link. GISMap SI (https://gismap.si) is a planned companion server-side application for data storage and map storage: datasets uploaded once and kept in a team workspace, and saved maps and Briefs that reopen by ID instead of by a long link. It is in private alpha, not a public API.
- Keep returning map links. Don't tell people their data or maps were saved, and don't send their data anywhere expecting it to be stored.
- "Sign in to GISMap SI" in GISMap Online connects an SI account for a few hours. While those connections are off, the sign-in window offers a waiting list instead.
- The one agent workflow today is the experimental [si-publishing](${SITE}/agent-recipes/si-publishing/) recipe.

## Who makes it
GISMap Online was created by Silas Toms, published author of Python for ArcGIS Pro and experienced GIS software developer. More: [About GISMap Online](${SITE}/discover/about/) (what it is, cost, license, where data is kept, common questions) · [Silas Toms](${SITE}/discover/about/silas-toms/)

## Optional
- [Full documentation in one file](${SITE}/llms-full.txt)
`;
}

/** The text of a README section, from its heading to the next heading of the same level. */
function readmeSection(readme, heading) {
  const start = readme.indexOf(`\n${heading}\n`);
  if (start < 0) return "";
  const level = heading.match(/^#+/)[0];
  const rest = readme.slice(start + heading.length + 2);
  const next = rest.search(new RegExp(`\\n${level} `));
  return (next < 0 ? rest : rest.slice(0, next)).trim();
}

function schemaProperties(schema, prefix = "") {
  return Object.entries(schema.properties || {}).filter(([name]) => name !== "$schema").map(([name, property]) => {
    const values = property.enum ? ` One of: ${property.enum.filter((value) => value !== null).join(", ")}.` : "";
    return `- \`${prefix}${name}\`: ${property.description || ""}${values}`.trimEnd();
  }).join("\n");
}

export function buildLlmsFull({ capabilities, readme, mapSchema, rendererSchema, examples = null }) {
  const parameters = buildUrlParameters();
  const parameterLines = (group) => Object.entries(parameters[group]).map(([name, item]) => `- \`${name}\`${item.indexAligned ? " (index-aligned with layer)" : ""}: ${item.description}${item.values ? ` Values: ${item.values.join(", ")}.` : ""}${item.example ? ` Example: \`${item.example}\`.` : ""}`).join("\n");
  const guide = agentGuide({ errorCodes: capabilities.errorCodes || {} });
  const renderers = (rendererSchema.oneOf || []).map((variant) => `- \`${variant.properties.type.const}\`: ${variant.description}${Object.keys(variant.properties).length > 1 ? ` Properties: ${Object.keys(variant.properties).filter((key) => key !== "type").join(", ")}.` : ""}`).join("\n");
  return `${buildLlmsTxt({ capabilities, examples }).trim()}

---

# Full reference

## Agent guide: ${guide.title}

${guide.intro}

${renderGuideMarkdown(guide)}

## Map spec (map-v1)

${mapSchema.description}

Top-level properties:

${schemaProperties(mapSchema)}

Layer properties:

${schemaProperties(mapSchema.$defs.layer, "layers[].")}

Chart properties:

${schemaProperties(mapSchema.$defs.chart, "charts[].")}

## RendererSpec (styles)

${rendererSchema.description}

${renderers}

Named ramps: ${(capabilities.ramps || []).join(", ")}.

## URL parameters

Query (after ?):

${parameterLines("query")}

Fragment (after #):

${parameterLines("fragment")}

## Error codes

${Object.entries(capabilities.errorCodes || {}).map(([codeName, hint]) => `- \`${codeName}\`: ${hint}`).join("\n")}

## In-page API (globalThis.gisMapOnline)

${readmeSection(readme, "## Agent API")}

## Print Editor

\`gisMapOnline.print\` renders the Print Editor's pages and returns files without downloading: templates(), getOptions(), setOptions(options), preview(options), exportPdf(options), exportSmartImage(options), open(options). Exports wait for the map and throw PRINT_LAYERS_NOT_LOADED, PRINT_RENDER_TIMEOUT, PRINT_CANVAS_TAINTED, WEBGL_UNAVAILABLE or UNKNOWN_TEMPLATE rather than render a blank or partial page. When the map is flat and north up, each PDF page's map frame is georeferenced (a GeoPDF in EPSG:3857), so GDAL, QGIS, ArcGIS and Avenza open it in place; the result's georeferenced says whether it was, and the georeference option (default true) turns it off.

\`\`\`js
const { file, warnings } = await gisMapOnline.print.exportPdf({ template: "poster", title: "Potholes" });
\`\`\`

Create Smart Images only with print.exportSmartImage() or smartImages.createCurrent() in a running GISMap Online page. Do not draw your own map image or write giMp chunks yourself. If export fails, report the error code and return the live share link instead. Use \`.gisx\` (project.exportPackage()) when local datasets must travel with the project; \`.gis\` (project.exportFile()) is the compact project file. Legacy .gmo and .gmop files still import. Options and templates: ${SITE}/skills/gismap/references/print.md

## Briefing API

${readmeSection(readme, "## Client-side Briefing API")}

${examples?.markdown ? `## Worked examples\n\n${examples.markdown}\n\n` : ""}## Curated datasets

${buildCatalog().datasets.map((item) => `- ${item.title} (${item.type}${item.provider ? `, ${item.provider}` : ""}): ${item.link}`).join("\n")}
`;
}

/** Every agent-facing generated file, as { path: contents }. */
export async function buildAgentOutputs({ readText, examples = null }) {
  const json = async (path) => JSON.parse(await readText(path));
  const [capabilities, readme, mapSchema, rendererSchema] = await Promise.all([
    json("api/capabilities.json"),
    readText("README.md"),
    json("schemas/map-v1.schema.json"),
    json("schemas/renderer-v1.schema.json"),
  ]);
  return {
    "llms.txt": buildLlmsTxt({ capabilities, examples }),
    "llms-full.txt": buildLlmsFull({ capabilities, readme, mapSchema, rendererSchema, examples }),
    "api/url-parameters.json": `${JSON.stringify(buildUrlParameters(), null, 2)}\n`,
    "api/catalog.json": `${JSON.stringify(buildCatalog(), null, 2)}\n`,
  };
}
