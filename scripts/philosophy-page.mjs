// The philosophy page (/philosophy/): why GISMap Online is built the way it is. Plain
// HTML, reviewed by the operator. Each section names real features, so check it again
// when sign-in, databases, sharing, the modes or the AI interfaces change.
const link = (href, label) => `<a href="${href}">${label}</a>`;
const list = (items) => `<ul>${items.map((item) => `<li>${item}</li>`).join("")}</ul>`;

/** id, heading, HTML: in page order, which ends on the point that matters most. */
export const PHILOSOPHY_SECTIONS = [
  ["client-side", "Your browser does the work", `
<p>GISMap Online is a set of static files. There is no application server behind the map, and you don’t need an account. Files you open stay on your device, and map data comes straight from its publisher.</p>
<p>Plenty of useful data sits behind a login, so running in the browser can’t mean public data only. You can sign in to ArcGIS Online, ArcGIS Enterprise, ArcGIS Server or ${link("/gismap-si/", "GISMap SI")} from the map. You sign in to the data’s own server, not to us.</p>
<p>The ${link("/trust/#processing", "Trust Center")} explains what leaves your browser and when.</p>`],

  ["visualization", "Seeing comes first, and analysis supports it", `
<p>Most people open a map to understand something or to show it to someone else. So styling, charts and presentation get the most attention here.</p>
<p>Analysis is there for when a question needs it. Its results become map layers, so you can style, chart and share them like any other layer.</p>`],

  ["analysis", "Real analysis tools, without a server of ours", `
<p>A focus on visualization shouldn’t leave you stuck when you need an answer. There are three ways to work with data:</p>
${list([
  "<strong>Built-in spatial tools.</strong> Buffers, overlays, spatial joins, clusters, hexagon bins and more run as JavaScript in your browser.",
  "<strong>DuckDB.</strong> A full SQL database runs inside the browser tab, for questions that are easier to ask in SQL.",
  `<strong>PostGIS.</strong> A browser can’t talk to PostgreSQL directly, so the map connects through a small web service that you run beside your database. This is experimental, and adds up to 1,000 features at a time. See ${link("/examples/data-connections/local-postgis/", "how to connect a local PostGIS database")}.`,
])}`],

  ["sharing", "Everything you make should lead back to the map", `
<p>A map that only its author can open isn’t finished. A share link holds the map itself: its layers, styles, filters and view. The person who receives it needs no account and installs nothing.</p>
<p>We build that link into what you export. Map PDFs, briefing handouts, field reports and location reports all link back to the live map. Where the link is short enough, a QR code takes someone from paper to the map on their phone.</p>
<p>The ${link("/discover/save-share/", "save and share guide")} compares each format and what it leaves out.</p>`],

  ["modes", "Not everyone who needs a map needs a GIS", `
<p>Traditional GIS software expects everyone to learn the same workspace. We would rather fit the map to the job, so there are modes for people who may never open a layer list:</p>
${list([
  `<strong>${link("/field/", "Field Mode")}</strong> records notes, photos, voice and locations on a phone, even offline.`,
  `<strong>${link("/agent-recipes/field-tasks/", "Field tasks")}</strong> send someone to a place with steps to complete, and bring back a report.`,
  `<strong>${link("/agent-recipes/interactive-briefing/", "Briefings")}</strong> are slides where every slide is a live map.`,
  `<strong>${link("/agent-recipes/geographic-tour/", "Tours")}</strong> guide people from place to place, with a caption at each stop.`,
])}`],

  ["3d", "3D is native", `
<p>The world isn’t flat, so 3D is part of the main map, not a separate product or viewer. Terrain, buildings, extruded data, ${link("/online-lidar-viewer/", "LiDAR point clouds")} and 3D models share the map with your other layers.</p>
<p>You can tilt any map, and share a 3D view with a link, just like a flat one. See the ${link("/3d-gis-viewer/", "3D GIS viewer guide")}.</p>`],

  ["intelligence", "Useful before you add any data", `
<p>An empty map should still tell you something. Open the Intelligence panel and click anywhere to see the place name or address and its coordinates. Then download a location report as a PDF, with a picture of the map and links back to it. In the United States, the report can include the census tract.</p>
<p>Add layers and the same click shows what they say about that place. Connect an AI provider and it can write the analysis too.</p>`],

  ["ai-in-app", "Your choice of AI, or none", `
<p>The app works fully without AI. If you want an assistant beside the map, you choose which one:</p>
${list([
  "<strong>On your own computer:</strong> connect a local model through Ollama, so your questions and map details stay on your machine.",
  "<strong>Through an API:</strong> use your own key with OpenAI, Anthropic, Amazon Bedrock or any OpenAI-compatible service. The key is forgotten when you reload the page.",
])}
<p>The ${link("/ai-connection-guide/", "AI connection guide")} covers setup.</p>`],

  ["app-in-ai", "The application is in the AI", `
<p>This is the idea that matters most to us. Putting AI into the app is useful, but putting the app into AI changes who can make a map.</p>
<p>Many people already ask their questions in ChatGPT, Claude or another assistant. They shouldn’t have to leave that conversation, learn GIS software or create an account with us to get a map. They describe what they want, and the assistant hands back a link to a finished map, briefing, tour or field task.</p>
<p>That works because a whole map fits in a link, and because we publish the instructions for writing one:</p>
${list([
  `${link("/agent-recipes/", "Recipes")} show an assistant how to make each kind of result, step by step.`,
  `The ${link("/skills/", "GISMap Online skill")} gives agents such as Claude Code and Codex the same knowledge to install.`,
  `The ${link("/examples/ai/#mcp", "MCP server")} lets an assistant build and check map links with tools. It needs no sign-in or key.`,
  `${link("/llms.txt", "llms.txt")} describes it all in plain text for any assistant that can read a web page.`,
])}
<p>Assistants make mistakes, so every result opens as an ordinary map. You can inspect its sources, change it and make it your own.</p>
<div class="actions"><a class="button" href="/discover/ai/">Make a map with AI</a><a class="button button--secondary" href="/">Open the map</a></div>`],
];

export const PHILOSOPHY_PAGE = {
  path: "/philosophy/",
  name: "Philosophy",
  title: "Why we built it this way",
  description: "The ideas behind GISMap Online: work in the browser, put visualization first, make sharing easy, treat 3D as native, and bring the map to AI assistants.",
  lede: "The choices behind GISMap Online, and the reasons for them.",
  html: `
<p>GISMap Online is free, open source and runs in your browser. These are the ideas we come back to when we decide what to build.</p>
<nav aria-label="On this page"><ol>${PHILOSOPHY_SECTIONS.map(([id, title]) => `<li>${link(`#${id}`, title)}</li>`).join("")}</ol></nav>
${PHILOSOPHY_SECTIONS.map(([id, title, html]) => `<h2 id="${id}">${title}</h2>${html}`).join("\n")}`,
};
