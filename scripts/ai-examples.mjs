// Worked examples for chatbots and AI agents (/examples/ai/), as data, so the
// web pages and llms-full.txt say the same thing. Every link, briefing and map
// spec here was opened in GISMap Online and checked slide by slide; the
// committed files beside each page (link.txt, map.json, briefing.json, qr.png)
// are what the pages offer, and tests/ai-examples.test.mjs keeps them in step.
import { CORN_LINK, CORN_SPEC, CORN_URL, MCP_ENDPOINT, readableLink } from "./agent-docs.mjs";

const SITE = "https://gismap.online";
const PHILLY_DIVISIONS = "https://services.arcgis.com/P3ePLMYs2RVChkJx/ArcGIS/rest/services/Philadelphia_Crime_Map_WFL1/FeatureServer/1";
const PHILLY_DISTRICTS = "https://services.arcgis.com/P3ePLMYs2RVChkJx/ArcGIS/rest/services/Philadelphia_Crime_Map_WFL1/FeatureServer/2";
const STATES = "https://services.arcgis.com/P3ePLMYs2RVChkJx/arcgis/rest/services/USA_States_Generalized_Boundaries/FeatureServer/0";
const BALLPARKS = "https://services.arcgis.com/P3ePLMYs2RVChkJx/arcgis/rest/services/Major_League_Baseball_Stadiums/FeatureServer/0";
const WILDFIRES = "https://services9.arcgis.com/RHVPKKiFTONKtxq3/ArcGIS/rest/services/USA_Wildfires_v1/FeatureServer/0";

// A map with two linked chart panels. The map colours the ten states with the
// most incidents; the bar chart inherits those colours, so a state's bar and
// its points match.
export const WILDFIRE_CHART_SPEC = Object.freeze({
  version: 1,
  title: "U.S. wildfire incidents by state",
  basemap: "dark-gray-vector",
  skin: "dark-analytical",
  layers: [{ url: WILDFIRES, title: "Current wildfire incidents", renderer: { type: "categories", field: "POOState", maxCategories: 10 } }],
  charts: [
    { type: "bar", title: "Incidents by state", layer: 0, dimension: "POOState", placement: "right", style: { topN: 10, theme: "futuristic" } },
    { type: "column", title: "Acres burned today: wildfire or prescribed", layer: 0, dimension: "IncidentTypeCategory", measure: { field: "DailyAcres", aggregation: "sum" }, placement: "bottom", size: "compact", style: { theme: "futuristic" } },
  ],
});

const QUAKES_WEEK = "https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/all_week.geojson";
const MCP_QUAKES_CONFIG = { version: 1, basemap: "dark-gray-vector", layers: [{ url: QUAKES_WEEK, type: "geojson", title: "USGS earthquakes, past week", renderer: { type: "graduated-symbols", field: "mag" } }] };
// Two calls to the live MCP server on 2026-12-17. The links are its answers, stored
// byte for byte: do not rebuild them with readableLink, so the page shows real output.
// `status` and `checked` are what scripts/capture-prompt-examples.mjs reached with that
// exact link, and when. `engine` names the map engine a turn needs to draw as asked: its
// screenshot and QR code use the same link with ?engine= added (turnDrawLink).
const MCP_QUAKES_TURNS = [
  {
    prompt: "Show me this week's earthquakes, sized by magnitude.",
    tool: "gismap_create_map",
    arguments: { config: MCP_QUAKES_CONFIG },
    note: "The server answers with the link, status: prepared and executionStatus: not_opened, and one warning: fields, CORS and rendering were not checked.",
    label: "Earthquakes sized by magnitude",
    link: "https://gismap.online/#map=json:%7B%22version%22%3A1%2C%22basemap%22%3A%22dark-gray-vector%22%2C%22layers%22%3A%5B%7B%22url%22%3A%22https%3A%2F%2Fearthquake.usgs.gov%2Fearthquakes%2Ffeed%2Fv1.0%2Fsummary%2Fall_week.geojson%22%2C%22type%22%3A%22geojson%22%2C%22title%22%3A%22USGS%20earthquakes%2C%20past%20week%22%2C%22renderer%22%3A%7B%22type%22%3A%22graduated-symbols%22%2C%22field%22%3A%22mag%22%7D%7D%5D%7D",
    screenshot: "screenshot-symbols.png",
    qr: { file: "qr-symbols.png", caption: "Scan to open the sized earthquakes on a phone." },
    status: "loaded",
    checked: "2026-12-18",
  },
  {
    prompt: "Make it a heat map instead.",
    tool: "gismap_style_layer",
    arguments: { config: MCP_QUAKES_CONFIG, layer_index: 0, renderer: { type: "heatmap", field: "mag" } },
    note: "The client sends the first map back with a new renderer. Only the renderer changes: source, title and basemap stay.",
    label: "Earthquakes as a heat map",
    link: "https://gismap.online/#map=json:%7B%22version%22%3A1%2C%22basemap%22%3A%22dark-gray-vector%22%2C%22layers%22%3A%5B%7B%22url%22%3A%22https%3A%2F%2Fearthquake.usgs.gov%2Fearthquakes%2Ffeed%2Fv1.0%2Fsummary%2Fall_week.geojson%22%2C%22type%22%3A%22geojson%22%2C%22title%22%3A%22USGS%20earthquakes%2C%20past%20week%22%2C%22renderer%22%3A%7B%22type%22%3A%22heatmap%22%2C%22field%22%3A%22mag%22%7D%7D%5D%7D",
    screenshot: "screenshot-heatmap.png",
    qr: { file: "qr-heatmap.png", caption: "Scan to open the heat map on a phone, drawn by the ArcGIS engine." },
    engine: "arcgis",
    engineNote: "GISMap Online's default map engine, MapLibre, cannot draw a link's heat map style yet. The server's link therefore opens with a notice and plain points. The ArcGIS engine draws the heat map, as in the screenshot.",
    status: "loaded, but without the heat map style",
    checked: "2026-12-18",
  },
];

// An example has either a chatbot prompt and agent code (`chat`, `agent`, one link
// and QR code), or `turns`: a conversation with an MCP client, each turn with its
// tool call, link, screenshot and QR code.
export const AI_EXAMPLES = Object.freeze([
  {
    slug: "mcp-earthquakes",
    openLabel: "Open the first map",
    title: "Earthquakes in two turns, through the MCP server",
    seoTitle: "Earthquake map made by an MCP client",
    seoDescription: "An AI client connected to the GISMap Online MCP server maps this week's earthquakes, then turns them into a heat map: prompts, tool calls and links.",
    short: "This week's earthquakes through MCP",
    kind: "MCP client",
    eyebrow: "MCP client · two tool calls · two links",
    description: "A two-turn conversation with an AI client connected to the GISMap Online MCP server: this week's earthquakes sized by magnitude, then the same map as a heat map.",
    intro: "Ask for a map, then ask for a change. The client calls GISMap Online's tools directly, and each answer is a complete new link. These are the real calls and the exact links the server returned on 2026-12-17.",
    shows: [
      "gismap_create_map turns a map-v1 spec into a link, checked against the production schema",
      "gismap_style_layer changes one layer's style and returns a new map, so the first link still opens the first map",
      "No session to keep: the client sends the whole map with each edit, and the server stores nothing",
    ],
    link: MCP_QUAKES_TURNS[0].link,
    setup: `In Claude, choose Settings → Connectors → Add custom connector and paste ${MCP_ENDPOINT}. Then ask:`,
    turns: MCP_QUAKES_TURNS,
    caveats: [
      "A prepared link can still need the right engine: the heat map draws with the ArcGIS engine, not the default one.",
      "The server says prepared: it checked the map's structure, not the data or the drawing. Open the link before you share it.",
      "Magnitudes in the feed mix several scales and can be revised by USGS.",
      "A heat map shows where reported events cluster, weighted by magnitude. It is not a hazard map.",
    ],
    dataNote: "The feed covers the past 7 days, so the map changes every time it opens.",
    sources: [{ label: "USGS earthquake feed, all events, past 7 days (GeoJSON)", url: QUAKES_WEEK }],
  },
  {
    slug: "philadelphia-police-divisions",
    openLabel: "Present the briefing",
    title: "A police divisions briefing, from one prompt or one click",
    seoTitle: "Philadelphia police divisions briefing",
    seoDescription: "Philadelphia's six police divisions and their districts as a nine-slide interactive briefing on a dark 3D map, opened from one link or QR code.",
    short: "Philadelphia police divisions briefing",
    kind: "Chatbot",
    eyebrow: "Chatbot or agent · two layers · briefing link and QR code",
    description: "Philadelphia's six police divisions, with the police districts inside them, as a nine-slide interactive briefing on a dark 3D map, opened from one link or QR code.",
    intro: "Nine slides on a dark 3D map: a title slide, a count, one slide framed on each of Philadelphia's six police divisions with the police districts drawn over them, and a sources slide. This version was drafted in GISMap Online itself, with Make a briefing from this view; the prompt and the agent recipe below make the same kind of briefing from scratch. Either way, the whole presentation travels in one link: layers, styles, basemap, look and slides.",
    shows: [
      "Two layers in one briefing: the divisions it is about, and the districts as context",
      "A slide per division, each framed on its feature, with its attributes",
      "A key number computed from the data (six divisions)",
      "A full briefing link that carries the layers, styles, 3D basemap, look and camera with the slides",
      "A QR code that opens the same presentation on a phone",
    ],
    linkFile: "link.txt",
    files: [{ label: "Briefing slides (JSON)", file: "briefing.json" }, { label: "Map spec with the slides (JSON)", file: "map.json" }],
    qr: { file: "qr.png", caption: "Scan to present the nine slides on a phone." },
    chat: {
      intro: "Paste this into a chatbot that can run code (so it can compress the result into a link). It names both layers, the slides, what not to load and what not to claim.",
      prompt: `Use GISMap Online (https://gismap.online) to make an interactive briefing of Philadelphia's police divisions. Main layer: ${PHILLY_DIVISIONS} (Police_Divisions). Second layer, as context: ${PHILLY_DISTRICTS} (Police_Districts) at 75% opacity. Do not load the crime incident points (layer 0). Slides: a title slide, an "At a glance" slide counting the divisions, one feature slide per division framed on it (DIV_NAME is the division name), and a sources slide linking the layers. Use a dark 3D basemap. Write it as one map-v1 spec with the briefing inside (${SITE}/schemas/map-v1.schema.json, ${SITE}/schemas/briefing-v1.schema.json; see ${SITE}/guides/ai-agents/) and return the link and a QR code. Do not invent crime totals or imply the boundaries are current.`,
    },
    agent: {
      heading: "For a code-running agent",
      intro: "An agent with Node, Deno or a browser writes the map and its slides as one map-v1 spec, validates it, and makes the link with the GISMap Online core. A link whose spec carries slides opens presenting them.",
      lang: "js",
      code: `import { mapSpec } from "https://gismap.online/js/gismap-core.js";

// Two layers, a dark 3D basemap and the nine slides (see map.json for the full spec).
const spec = await (await fetch("https://gismap.online/examples/ai/philadelphia-police-divisions/map.json")).json();
// spec.layers: [{ url: ".../FeatureServer/1", title: "Police Divisions" },
//               { url: ".../FeatureServer/2", title: "Police Districts", opacity: 0.75 }]
// spec.briefing.slides: title, "At a glance", one { template: "feature", featureId, fit: "feature" } per division, sources

const { valid, issues } = mapSpec.validate(spec); // check before sharing
const { url, qr } = await mapSpec.createLink(spec); // qr: true when the link fits a QR code`,
    },
    caveats: [
      "The layers show police division and district boundaries, not reported crime. No slide shows crime rates or incident counts.",
      "The division slides list the layer's fields as published: DIV_NAME, and geometry measurements such as PERIMETER and Shape__Area.",
      "The source layers were last edited on September 22, 2021; check for newer boundaries before operational use.",
    ],
    sources: [
      { label: "Police_Divisions (layer 1), Philadelphia_Crime_Map_WFL1", url: PHILLY_DIVISIONS },
      { label: "Police_Districts (layer 2), Philadelphia_Crime_Map_WFL1", url: PHILLY_DISTRICTS },
    ],
  },
  {
    slug: "mlb-ballparks-by-state",
    openLabel: "Present the finished briefing",
    title: "A two-layer briefing with spatial queries, built by an agent",
    seoTitle: "MLB ballparks briefing built by an AI agent",
    seoDescription: "An AI agent builds a two-layer briefing of MLB ballparks by state, using spatial queries to count stadiums and report the numbers on each slide.",
    short: "Major League ballparks by state",
    kind: "AI agent",
    eyebrow: "AI agent · two layers · spatial relationships",
    description: "An AI agent built a ten-slide briefing that shows each state with only the Major League ballparks inside it, using a spatial query per slide, an automatic style and cut transitions.",
    intro: "U.S. states are the briefing's main layer; Major League ballparks are a second layer. On each state slide the ballparks layer is limited to the ballparks the state contains, answered by the ballparks service itself. The agent checked those answers before writing the slides, and found two places where geography needed care.",
    shows: [
      "Other layers on each slide: the ballparks are shown with the states and limited per slide",
      "Spatial relationships as the ArcGIS REST API defines them (contains), with a distance where needed",
      "\"method\": \"auto\": the states' population density classes are chosen from the data",
      "\"transition\": \"cut\": slides jump between states instead of flying across the country",
      "A whole map and briefing in one map-v1 spec, opened from one link or QR code",
    ],
    linkFile: "link.txt",
    files: [{ label: "Map spec with the briefing (JSON)", file: "map.json" }],
    qr: { file: "qr.png", caption: "Scan to present the ten slides on a phone." },
    chat: {
      intro: "The same request to a chatbot that can run code:",
      prompt: `Make a GISMap Online (https://gismap.online) briefing of Major League ballparks by state. Main layer: ${STATES} (shade POP_SQMI as a choropleth with method "auto"). Second layer: ${BALLPARKS} (colour by LEAGUE). Add a title slide, one feature slide for each state with two or more teams, and a closing "how this was built" slide. On each state slide show only the ballparks the state contains (slide layers with relation type "contains"); use transition "cut". Before writing the slides, query the ballparks service with each state's geometry and compare the result with each ballpark's STATE field; fix any mismatch and say how. Put it all in one map-v1 spec (${SITE}/schemas/map-v1.schema.json) and return the link and a QR code.`,
    },
    agent: {
      heading: "For an AI agent: check the relationship, then write the spec",
      intro: "The agent asked the ballparks service the same question each slide will ask, before relying on it. Ohio's generalized outline leaves Cincinnati's ballpark (on the Ohio River, the state line) in Kentucky, so the Ohio slide grows Ohio by 1 mile; growing Illinois the same way would wrongly pick up St. Louis's Busch Stadium across the Mississippi, so only Ohio is grown.",
      lang: "js",
      code: `import { mapSpec } from "https://gismap.online/js/gismap-core.js";

const STATES = "${STATES}";
const PARKS = "${BALLPARKS}";

// The same query a slide runs: which ballparks does this state contain?
async function ballparksIn(stateId, miles = 0) {
  const state = await (await fetch(\`\${STATES}/query?objectIds=\${stateId}&returnGeometry=true&f=json\`)).json();
  const body = new URLSearchParams({
    geometry: JSON.stringify(state.features[0].geometry), geometryType: "esriGeometryPolygon",
    inSR: JSON.stringify(state.spatialReference), spatialRel: "esriSpatialRelContains",
    outFields: "NAME,STATE", returnGeometry: "false", f: "json",
    ...(miles ? { distance: String(miles), units: "esriSRUnit_StatuteMile" } : {}),
  });
  const result = await (await fetch(\`\${PARKS}/query\`, { method: "POST", body })).json();
  return result.features.map((feature) => feature.attributes.NAME);
}
await ballparksIn(36);    // Ohio: ["Progressive Field"], Cincinnati's park is missing
await ballparksIn(36, 1); // Ohio grown by 1 mile: both Ohio ballparks
await ballparksIn(14, 1); // Illinois grown by 1 mile: also Busch Stadium (Missouri), so don't

// Two layers, and slides that limit the ballparks per state (see map.json).
const spec = await (await fetch("https://gismap.online/examples/ai/mlb-ballparks-by-state/map.json")).json();
const { valid, issues } = mapSpec.validate(spec);
const { url, qr } = await mapSpec.createLink(spec); // compressed #map= link; qr: true when it fits a QR code`,
      after: "Each state slide's layer setting is one line of the spec:",
      extra: { lang: "json", code: JSON.stringify({ layers: [{ layer: BALLPARKS, visible: true, relation: { type: "contains", distance: 1, units: "miles" } }] }, null, 2) },
    },
    caveats: [
      "Rogers Centre (Toronto Blue Jays) is in Canada, so no state slide shows it.",
      "Public data has small errors (this source spells Chase Field's city \"Phoeniz\"); check a field before quoting it on a slide.",
      "State outlines are generalized; spatial answers near rivers and coasts are worth checking, as above.",
      "Ballpark data last edited May 30, 2025.",
    ],
    sources: [
      { label: "USA States Generalized Boundaries", url: STATES },
      { label: "Major League Baseball Stadiums", url: BALLPARKS },
    ],
  },
  {
    slug: "wildfires-by-state-chart",
    openLabel: "Open the map and its charts",
    title: "A map with linked charts, in one link",
    seoTitle: "Wildfire map with linked charts in one link",
    seoDescription: "A readable GISMap Online link that opens current U.S. wildfire incidents with two linked chart panels: incidents by state and acres burned by incident type.",
    short: "U.S. wildfire incidents with linked charts",
    kind: "Chatbot",
    eyebrow: "Chatbot or agent · one layer · linked chart panels",
    description: "Current U.S. wildfire incidents coloured by state, with a bar chart of incidents by state and a column chart of today's acres, wildfire against prescribed fire, both opened and linked to the map by one readable link.",
    intro: "The map spec's charts list opens chart panels beside the map when the link opens. Each chart names its layer, its fields and its look; the numbers are counted from the live layer in the browser, so the link stays short and carries no data. The map colours the ten states with the most incidents and the bar chart takes the same colours; hovering a bar highlights that state's incidents and clicking it zooms to them.",
    shows: [
      "\"charts\": two chart panels, docked right and bottom, each linked to layers[0]",
      "\"palette\" left at inherit: the bars take the map's category colours, so a state looks the same in both",
      "\"topN\": 10 with the rest grouped as Other, matching the map's ten categories",
      "\"theme\": \"futuristic\": the HUD chart look on a dark skin and basemap",
      "A readable #map=json: link that a chat-only model can write by hand, with no record data in it",
    ],
    link: readableLink(WILDFIRE_CHART_SPEC),
    files: [{ label: "Map spec with the charts (JSON)", file: "map.json" }],
    qr: { file: "qr.png", caption: "Scan to open the map and its charts on a phone." },
    chat: {
      intro: "Any chatbot can write this one; it needs the layer's field names, which it can read with ?f=pjson or be given:",
      prompt: `Make a GISMap Online (https://gismap.online) link of current U.S. wildfire incidents with a linked chart dashboard. Layer: ${WILDFIRES}. Colour the points by POOState (a "categories" renderer, maxCategories 10). Add two charts in the map spec's "charts" list: a bar chart "Incidents by state" grouped by POOState, counting features, top 10, docked right; and a compact column chart of DailyAcres summed by IncidentTypeCategory (WF is wildfire, RX prescribed fire), docked bottom. Use the futuristic chart theme, the dark-analytical skin and the dark-gray-vector basemap. Write it as one map-v1 spec (${SITE}/schemas/map-v1.schema.json), URI-encode it after ${SITE}/#map=json: and give me the link. Do not put any counts in the link; the app computes them.`,
    },
    agent: {
      heading: "For a code-running agent",
      intro: "An agent can check the fields, validate the charts with the map and make the link. A chart whose field or layer is wrong is left out with a warning, so read the issues before sharing.",
      lang: "js",
      code: `import { sources, mapSpec } from "https://gismap.online/js/gismap-core.js";

const url = "${WILDFIRES}";
const { fields } = await sources.inspect(url); // POOState, IncidentTypeCategory, DailyAcres…
const spec = {
  version: 1, basemap: "dark-gray-vector", skin: "dark-analytical",
  layers: [{ url, renderer: { type: "categories", field: "POOState", maxCategories: 10 } }],
  charts: [
    { type: "bar", title: "Incidents by state", layer: 0, dimension: "POOState", style: { topN: 10, theme: "futuristic" } },
    { type: "column", layer: 0, dimension: "IncidentTypeCategory", measure: { field: "DailyAcres", aggregation: "sum" }, placement: "bottom", size: "compact" },
  ],
};
const { valid, issues } = mapSpec.validate(spec); // a chart with a bad field or layer is reported here
const { url: link } = await mapSpec.createLink(spec, { compress: false }); // the readable #map=json: form`,
      after: "In a running GISMap Online page, gisMapOnline.mapSpec.fromCurrent() writes the open chart panels back into charts, so a dashboard made in the app can be shared the same way.",
    },
    caveats: [
      "The incidents are a live feed: counts and acres change through the day, and the chart shows what the layer holds when the link is opened.",
      "Incidents include prescribed fires (IncidentTypeCategory RX) as well as wildfires (WF); filter with \"where\": \"IncidentTypeCategory = 'WF'\" for wildfires only.",
      "DailyAcres is empty for many incidents, so the acres chart sums only the incidents that report it.",
      "POOState is the state of the point of origin, written like US-CA.",
    ],
    sources: [{ label: "USA Current Wildfires (incidents), Esri Disaster Response Program", url: WILDFIRES }],
  },
  {
    slug: "corn-sales-one-link",
    openLabel: "Open the finished map",
    title: "A styled map in one link, written by a chatbot",
    short: "U.S. corn sales by county",
    kind: "Chatbot",
    eyebrow: "Chatbot · no code · readable link",
    seoDescription: "Any chatbot can make a styled county map of corn sales by writing one JSON object into a link, with undisclosed counties kept out of the classes.",
    description: "Any chatbot, even one that cannot run code, can make a styled county map by writing one JSON object into a link: corn sales by county, with \"Not Disclosed\" counties kept out of the colour classes.",
    intro: "The whole map is one JSON object after #map=json: in the address. A model that can only write text can produce it; GISMap Online validates it, opens whatever is valid and lists anything it skipped. Two details make the map honest: -1 means \"Not Disclosed\" in this data, so it is excluded, and \"method\": \"auto\" lets the app choose class breaks that suit the skewed values.",
    shows: [
      "A readable #map=json: link that a chat-only model can write by hand",
      "\"exclude\": [-1]: the publisher's \"Not Disclosed\" code is drawn as No data instead of distorting the classes",
      "\"method\": \"auto\": the app picks quantile classes because corn sales are heavily skewed",
    ],
    link: CORN_LINK,
    files: [{ label: "Map spec (JSON)", file: "map.json" }],
    qr: { file: "qr.png", caption: "Scan to open the map on a phone." },
    chat: {
      intro: "This works in any chatbot, with or without tools:",
      prompt: `Make a GISMap Online link for U.S. corn sales by county. The layer is ${CORN_URL}; look at its fields with ?f=pjson and use CORN_SALES_IN_DOLLARS. Write a map-v1 spec (${SITE}/schemas/map-v1.schema.json) with a choropleth renderer, ramp "greens", method "auto" and a gray basemap. The publisher codes undisclosed counties as -1, so exclude -1. URI-encode the JSON and put it after ${SITE}/#map=json: and give me the link.`,
    },
    agent: {
      heading: "For a code-running agent",
      intro: "An agent can find the -1 code itself instead of being told: sources.inspect reads the publisher's own style and reports it as a sentinel.",
      lang: "js",
      code: `import { sources, mapSpec } from "https://gismap.online/js/gismap-core.js";

const url = "${CORN_URL}";
const meta = await sources.inspect(url);
const exclude = meta.sentinels.filter((code) => code.field === "CORN_SALES_IN_DOLLARS" && code.source !== "heuristic").map((code) => code.value); // [-1]
const spec = { version: 1, basemap: "gray-vector", layers: [{ url, renderer: { type: "choropleth", field: "CORN_SALES_IN_DOLLARS", method: "auto", ramp: "greens", exclude } }] };
const { valid } = mapSpec.validate(spec);
const { url: link } = await mapSpec.createLink(spec, { compress: false }); // the readable #map=json: form`,
    },
    caveats: [
      "546 of 3,074 counties are \"Not Disclosed\" (-1); they appear grey, as No data.",
      "Corn sales data last edited in August 2022.",
      "The layer hides itself when zoomed in past 1:144,447; add \"ignoreServiceScaleRange\": true to draw it at every zoom.",
    ],
    sources: [{ label: "Corn (USDA Census of Agriculture), Esri Living Atlas", url: CORN_URL }],
  },
]);

export const aiExamplePath = (example) => `/examples/ai/${example.slug}/`;

/** The finished link of each example: written inline, or read from its committed link.txt. */
export async function aiExampleLinks(readText) {
  const links = {};
  for (const example of AI_EXAMPLES) {
    links[example.slug] = example.link || (await readText(`examples/ai/${example.slug}/${example.linkFile}`)).trim();
  }
  return links;
}

/** The link that draws a turn as asked: the server's own, plus ?engine= when it needs one. */
export const turnDrawLink = ({ link, engine }) => engine ? link.replace(`${SITE}/#`, `${SITE}/?engine=${engine}#`) : link;

/** A turn's tool call as an MCP client sends it. */
export const toolCallJson = ({ tool, arguments: input }) => JSON.stringify({ name: tool, arguments: input }, null, 2);

const turnsMarkdown = (example) => [
  `### ${example.title}`,
  `${example.kind}. ${example.description}`,
  `Page: ${SITE}${aiExamplePath(example)}`,
  "What it shows:",
  example.shows.map((item) => `- ${item}`).join("\n"),
  ...example.turns.flatMap((turn, index) => [
    `Turn ${index + 1}:\n\n> ${turn.prompt}`,
    `The client calls \`${turn.tool}\`:\n\n\`\`\`json\n${toolCallJson(turn)}\n\`\`\``,
    turn.note,
    `Link returned: ${turn.link}`,
    ...(turn.engine ? [`${turn.engineNote} Link with that engine: ${turnDrawLink(turn)}`] : []),
    `Status reached in headless Chrome: ${turn.status}, ${turn.checked}.`,
  ]),
  "Caveats:",
  [...example.caveats, example.dataNote].map((item) => `- ${item}`).join("\n"),
].join("\n\n");

export function aiExamplesMarkdown(links) {
  return AI_EXAMPLES.map((example) => example.turns ? turnsMarkdown(example) : [
    `### ${example.title}`,
    `${example.kind}. ${example.description}`,
    `Open it: ${links[example.slug]}`,
    `Page: ${SITE}${aiExamplePath(example)}`,
    "What it shows:",
    example.shows.map((item) => `- ${item}`).join("\n"),
    `Prompt for a chatbot:\n\n> ${example.chat.prompt}`,
    `${example.agent.heading}: ${example.agent.intro}`,
    `\`\`\`${example.agent.lang}\n${example.agent.code}\n\`\`\``,
    "Caveats:",
    example.caveats.map((item) => `- ${item}`).join("\n"),
  ].join("\n\n")).join("\n\n");
}

// Kept as an export for tests: the corn example is the documented worked example.
export const CORN_EXAMPLE_SPEC = CORN_SPEC;
