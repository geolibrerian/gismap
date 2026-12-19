// The Trust Center (/trust/), /.well-known/security.txt and the facts they share. Plain HTML, reviewed
// by the operator. Every statement here describes code or a live setting, so check it
// again when sign-in, storage, sharing or the MCP server (geolibrerian/gismap-mcp)
// changes, and change TRUST_UPDATED. Retention periods stay on /privacy/ only.
export const TRUST_UPDATED = "December 19, 2026";
// RFC 9116 asks for a date less than a year away. Renew it when you review this page.
export const SECURITY_TXT_EXPIRES = "2027-12-01T00:00:00Z";
const REPO = "https://github.com/geolibrerian/gismap";
const MCP_REPO = "https://github.com/geolibrerian/gismap-mcp";
const MCP = "https://mcp.gismap.online";
// These forms work only while private vulnerability reporting is on in each repository's settings.
export const REPORT_URL = `${REPO}/security/advisories/new`;
export const MCP_REPORT_URL = `${MCP_REPO}/security/advisories/new`;

const link = (href, label) => `<a href="${href}">${label}</a>`;
const list = (items) => `<ul>${items.map((item) => `<li>${item}</li>`).join("")}</ul>`;

export const TRUST_SECTIONS = [
  ["privacy", "Privacy and data retention"],
  ["processing", "Client-side processing"],
  ["mcp", "MCP server security"],
  ["authentication", "Authentication"],
  ["status", "Service status"],
  ["report", "Report a vulnerability"],
  ["source", "Open source"],
];
const heading = (id) => `<h2 id="${id}">${TRUST_SECTIONS.find(([key]) => key === id)[1]}</h2>`;

export const TRUST = `
<p>This page covers the website and map app at gismap.online and the GISMap Online MCP server at mcp.gismap.online. ${link("/gismap-si/", "GISMap SI")} is a separate service. It appears here only where the map app connects to it.</p>
<nav aria-label="On this page">${list(TRUST_SECTIONS.map(([id, label]) => link(`#${id}`, label)))}</nav>

${heading("privacy")}
${list([
  "You don’t need an account. We don’t sell data, show ads or set cookies.",
  "Your projects stay in your browser unless you share, publish or send them.",
  "The MCP server does not save the maps it builds.",
])}
<p>The ${link("/privacy/", "privacy policy")} has the details: ${link("/privacy/#collect", "what we collect")}, ${link("/privacy/#others", "which other services your browser contacts")}, ${link("/privacy/#retention", "how long data is kept")} and ${link("/privacy/#choices", "how to delete it")}.</p>

${heading("processing")}
<p>GISMap Online is a set of static files. Your browser does the work, and there is no GISMap Online application server behind the map.</p>
${list([
  "<strong>Files you open</strong> are read in your browser. They are not uploaded to us.",
  "<strong>Map data</strong> travels from its publisher straight to your browser, not through us.",
  "<strong>Projects</strong> are saved in this browser, on this device. We have no copy, so export a project file to keep a backup.",
  "<strong>Map links</strong> hold the map after the <code>#</code>. Browsers don’t send that part to a web server. Links that list layers before the <code>#</code>, as <code>?layer=</code>, do send those dataset addresses to our host, Cloudflare.",
])}
<h3>When data leaves your browser</h3>
${list([
  "You share a link or file. Anyone who has it can read what is inside.",
  "You search for a place, or open a layer. The search service or data publisher receives the request.",
  "You connect an AI provider in the app. It receives your question and details of the map.",
  "You sign in to GISMap SI and save or publish a map there.",
])}

${heading("mcp")}
<p>The MCP server lets an AI assistant build a map link. It does very little, on purpose: it checks a map description, then returns a link with the map inside.</p>
<h3>What it can’t do</h3>
${list([
  "<strong>Change anything.</strong> Its tools only read published reference material or return a new map description. They can’t edit the website, your projects or an open map.",
  "<strong>Keep your maps.</strong> It has no map database, and each request stands alone.",
  "<strong>Open your data.</strong> It never requests the dataset addresses in a map. It fetches only four fixed documents from gismap.online.",
])}
<h3>What it refuses</h3>
${list([
  "Dataset addresses that don’t use HTTPS, that contain a password or access token, or that are written as a private network address.",
  "HTML, scripts and other executable content in a map.",
  "Requests larger than 64 KB, and requests sent by other websites’ pages.",
  "Requests over a limit shared by everyone using the server.",
])}
<h3>How it runs</h3>
<p>Its ${link(`${MCP_REPO}/blob/main/deploy/compose.yaml`, "published deployment settings")} run it in its own container, without administrator rights and with a read-only file system. It runs on the same machine as GISMap SI, but shares no container, container network or storage with it. Traffic reaches it through Cloudflare.</p>
<h3>What it doesn’t check</h3>
<p>The server does not check who publishes a dataset, whether the data is right, or whether a private address hides behind a public name. AI assistants also make mistakes. Look at the map and its sources before you share or rely on it.</p>

${heading("authentication")}
${list([
  "<strong>Map app:</strong> no account and no sign-in.",
  `<strong>MCP server:</strong> no sign-in, because it holds nothing private. Its code includes an optional mode for controlling an open map, which requires sign-in. That mode is ${link(`${MCP}/capabilities`, "switched off")} on our server.`,
  "<strong>ArcGIS:</strong> Esri’s sign-in library handles your sign-in with the ArcGIS organization or server you choose. It can keep an organization session in your browser’s storage. We don’t receive your password or token.",
  "<strong>GISMap SI:</strong> you sign in on gismap.si, in its own window. The app receives a limited token that expires. It is kept for that browser tab only, and signing out asks GISMap SI to cancel it.",
  "<strong>AI provider keys:</strong> held in memory, sent only to the endpoint you set, and forgotten when you reload the page.",
])}
<h3>Keeping credentials out of shared maps</h3>
<p>Exported project files leave out common credential fields, such as <code>token</code> and <code>api_key</code>. Map links and Smart Map Images refuse dataset addresses that contain them. These checks go by name, so they can miss an unusual one.</p>
<p>If you type a token into a dataset address yourself, it is saved with the project in your browser. Use the app’s sign-in instead where you can.</p>

${heading("status")}
<p>These links ask the MCP server directly, so you see its answer now:</p>
${list([
  `${link(`${MCP}/health`, "Health")}: shows <code>"status":"ok"</code> when the server is running.`,
  `${link(`${MCP}/ready`, "Readiness")}: shows <code>"ready":true</code> when it can also read its reference documents from gismap.online.`,
  `${link(`${MCP}/version`, "Version")}: shows the release and build that is running.`,
])}
<p>If a link doesn’t open, the server may be down. Map links it already made still work, because the map is in the link.</p>
<p>The website runs on Cloudflare, which reports its own problems on the ${link("https://www.cloudflarestatus.com/", "Cloudflare status page")}. For known problems with GISMap Online, see the ${link(`${REPO}/issues`, "open issues")}.</p>
<p>We don’t publish uptime history, and we don’t promise a level of availability. See the ${link("/terms/#service", "terms of use")}.</p>

${heading("report")}
<p>If you find a security problem, please tell us privately so we can fix it before others learn of it. Don’t open a public issue. You need a free GitHub account.</p>
<div class="actions"><a class="button" href="${REPORT_URL}">Report a problem in the map app</a><a class="button button--secondary" href="${MCP_REPORT_URL}">Report a problem in the MCP server</a></div>
<h3>What to include</h3>
${list([
  "The address, file or tool affected.",
  "Steps to reproduce it, and what an attacker could do.",
  "Your browser or MCP client, if it matters.",
])}
<h3>What you can expect</h3>
${list([
  "We aim to reply within seven days.",
  "We will tell you whether we can confirm the problem, and when it is fixed.",
  "We will credit you when we publish the fix, if you want.",
  "We don’t pay rewards.",
])}
<h3>Testing rules</h3>
${list([
  "Use only your own data and accounts. Stop if you reach someone else’s.",
  "Don’t overload the service, send spam or trick people into giving you access.",
  "Give us a reasonable time to fix the problem before you publish it.",
  "Test only gismap.online, mcp.gismap.online and their source code. Report problems in other services to the people who run them.",
])}
<p>We won’t take legal action against you for good-faith research that follows these rules.</p>
<p>For anything that isn’t a security problem, ${link("/support/", "contact support")}.</p>

${heading("source")}
<p>You can check the statements on this page against the code.</p>
${list([
  `<strong>${link(REPO, "Map app")}:</strong> ${link(`${REPO}/blob/main/LICENSE`, "Apache License 2.0")}. Read the ${link(`${REPO}/blob/main/CHANGELOG.md`, "changelog")} for what changed, and the ${link(`${REPO}/actions/workflows/test.yml`, "test results")} for each change.`,
  `<strong>${link(MCP_REPO, "MCP server")}:</strong> ${link(`${MCP_REPO}/blob/main/LICENSE`, "MIT License")}. The build shown under ${link(`${MCP}/version`, "Version")} ends with the commit it was made from.`,
])}
<p>You can also run your own copy of the map app from its static files.</p>
<h3>What isn’t ours</h3>
<p>The app loads some code from jsDelivr, unpkg and Esri when it needs it. Esri’s ArcGIS Maps SDK is not open source. GISMap SI is a separate service, not part of these repositories.</p>`;

/** /.well-known/security.txt (RFC 9116), where security researchers look first. */
export const securityTxt = () => `# GISMap Online security contact. Policy: https://gismap.online/trust/#report
Contact: ${REPORT_URL}
Contact: ${MCP_REPORT_URL}
Expires: ${SECURITY_TXT_EXPIRES}
Preferred-Languages: en
Canonical: https://gismap.online/.well-known/security.txt
Policy: https://gismap.online/trust/#report
`;
