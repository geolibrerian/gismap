// The privacy, terms and support pages, and the list that puts them and the Trust
// Center (trust-page.mjs) in page footers. Plain HTML, reviewed by the operator.
// When the app starts storing something new or contacting a new kind of service,
// update PRIVACY here and change UPDATED.
import { TRUST, TRUST_UPDATED } from "./trust-page.mjs";

const OPERATOR = "Silas Toms";
const ISSUES = "https://github.com/geolibrerian/gismap/issues";
const UPDATED = "December 18, 2026";
const PRIVACY_UPDATED = "December 27, 2026";

const link = (href, label) => `<a href="${href}">${label}</a>`;
const list = (items) => `<ul>${items.map((item) => `<li>${item}</li>`).join("")}</ul>`;

const PRIVACY = `
<p>This policy covers the website and map app at gismap.online, and the GISMap Online MCP server at mcp.gismap.online that AI assistants such as ChatGPT and Claude can connect to. Both are run by ${OPERATOR} (“we”).</p>
<div class="callout"><strong>In short.</strong> You don’t need an account. We don’t sell data, show ads or set cookies. Your maps stay in your browser unless you share, publish or send them somewhere yourself.</div>

<h2 id="collect">What we collect</h2>
<h3>When you visit the website</h3>
${list([
  "<strong>Connection data.</strong> Cloudflare hosts and protects the site. Like any web host, it processes your IP address, browser type and the address you request.",
  "<strong>Visit statistics.</strong> Cloudflare Web Analytics records the page address, page speed, browser and operating system versions, and country. It does not use cookies. The part of a map link after the <code>#</code>, which holds the map itself, is not recorded.",
])}
<h3>When an AI assistant uses the MCP server</h3>
${list([
  "<strong>Map requests.</strong> The server receives the map configuration your assistant sends, such as dataset addresses, titles and styles. It uses this to build a map link and sends the result back. It does not save the configuration or write it to its logs, and it never opens your dataset addresses.",
  "<strong>Connection data.</strong> Cloudflare carries these requests, so it processes the IP address they come from. For a hosted assistant, that is usually the assistant company’s address, not yours.",
])}
<p>The server does not ask for your name, your email address or your conversation. Your assistant’s provider handles the conversation under its own privacy policy.</p>
<h3>When you sign up for the GISMap SI beta</h3>
<p>If you enter your email address on the ${link("/gismap-si/", "GISMap SI beta page")}, we store the address and the date in the GISMap SI database. We use it only to contact you about the beta.</p>
<h3>When you contact us</h3>
<p>Support questions are GitHub issues. They are public, and GitHub handles them under its own privacy policy.</p>

<h2 id="browser">What stays in your browser</h2>
<p>The app saves these on your own device. They are not sent to us:</p>
${list([
  "Projects, dashboards, field notes and recent places.",
  "Your unsaved work: the last 5 maps you did not save as projects, and unsaved changes to saved projects.",
  "Copies of the local files on those maps, up to 64 MB each and 256 MB in all, and the names of files you opened a map from. Some browsers also keep a link that can open the same file again, after asking you.",
  "Display settings, and your choice of map engine and AI provider.",
  "Addresses of ArcGIS connections you add. Passwords, access tokens and AI provider keys are not included.",
])}
<p>AI provider keys are held in memory and forgotten when you reload the page. If you sign in to GISMap SI, its access token is kept only for that browser tab. Files you open from your device are read in the browser. A map layer’s address is kept as you entered it, so a key that is part of the address is kept with it.</p>
<p>If you allow it, the app uses your device’s location to show where you are or to place a note. We don’t receive your location.</p>

<h2 id="others">Other services your browser contacts</h2>
<p>A map is drawn from many sources. Your browser requests them directly, so each one can see your IP address and what was requested:</p>
${list([
  "<strong>Basemaps and terrain:</strong> OpenFreeMap, Mapterhorn and Esri.",
  "<strong>Map data:</strong> the publisher of each dataset on the map, including maps other people share with you.",
  "<strong>Place search:</strong> the U.S. Census Bureau, OpenStreetMap’s Nominatim, or Esri receives the text or location you look up.",
  "<strong>Fonts and code libraries:</strong> Google Fonts, jsDelivr, unpkg and Esri.",
  "<strong>An AI provider, if you set one up in the app:</strong> it receives your question and details of the map, under your own account with that provider.",
  "<strong>GISMap SI, if you sign in:</strong> a separate service that stores the maps and notes you publish to it.",
])}
<p>This policy does not cover those services, apart from the beta signup addresses described above. Check with each one for how it handles data.</p>

<h2 id="sharing">Map links are not private</h2>
<p>A shared map link contains the map: its dataset addresses, titles, filters and notes you include. Anyone with the link can read them. Don’t put private information in a map you share.</p>

<h2 id="use">How we use and share data</h2>
<p>We use connection data to deliver and protect the service, visit statistics to see which pages are used and how fast they load, support messages to answer you, and beta signup addresses to contact you about the GISMap SI beta. The recipients are Cloudflare and, for support, GitHub. We don’t sell personal data or use it for advertising or profiling.</p>

<h2 id="retention">How long data is kept</h2>
${list([
  "<strong>MCP map requests:</strong> only while the request is answered.",
  "<strong>Visit statistics:</strong> available to us for up to six months.",
  "<strong>Connection data:</strong> kept by Cloudflare under its own retention rules.",
  "<strong>Beta signup addresses:</strong> until you ask us to remove yours, or the beta ends.",
  "<strong>Support issues:</strong> public on GitHub until they are deleted.",
  "<strong>Data in your browser:</strong> until you delete it.",
])}

<h2 id="choices">Your choices</h2>
${list([
  "Delete unsaved work and its file copies, or turn this off, in the app under Project → Select project. Do this on a shared computer.",
  "Clear this site’s data in your browser settings to delete everything the app saved. Export projects you want to keep first.",
  "Refuse or withdraw location access in your browser settings.",
  "Use a content blocker to stop visit statistics. The map still works.",
  "Disconnect GISMap Online in your AI assistant to stop it using the server.",
  `To ask what we hold about you, or to have it deleted, ${link("/support/", "contact support")}.`,
])}

<h2 id="children">Children</h2>
<p>GISMap Online is a general-audience tool. It is not aimed at children under 13, and we don’t knowingly collect their personal data.</p>

<h2 id="changes">Changes</h2>
<p>We will update this page when our practices change, and change the date at the top. Earlier versions are in the ${link("https://github.com/geolibrerian/gismap/commits/main/privacy/index.html", "public history of this page")}.</p>`;

const TERMS = `
<p>These terms cover the website and map app at gismap.online and the GISMap Online MCP server at mcp.gismap.online. Both are run by ${OPERATOR} (“we”). By using them, you agree to these terms.</p>

<h2 id="service">The service</h2>
<p>GISMap Online lets you open, style and share geographic data. It is free and needs no account. We may change, limit or stop any part of it, and we don’t promise that it will always be available.</p>

<h2 id="data">Map data belongs to its publishers</h2>
<p>Most data on a map comes from other organizations. Their terms apply, including any rules on credit, copying or commercial use. We don’t check that data, and a listing here is not an endorsement. Publishers can change or remove it at any time.</p>

<h2 id="rely">Check before you rely on a map</h2>
<p>Maps, charts, measurements and AI-written text can be wrong, incomplete or out of date. Do not use them as your only source for emergencies, navigation, property boundaries, engineering, or legal, medical or financial decisions. Check with the official source.</p>

<h2 id="your-content">Your maps and files</h2>
<p>You keep all rights to what you create. You are responsible for having permission to use the data you add, and for what you share. Anyone with a map link can read the map inside it.</p>

<h2 id="use">Acceptable use</h2>
<p>Do not use the service to:</p>
${list([
  "break the law or infringe someone else’s rights;",
  "track, harass or endanger people;",
  "get around a data publisher’s access controls or limits;",
  "disrupt the service, for example by flooding the MCP server with requests; or",
  "spread malware or mislead people about who made a map.",
])}
<p>We may block use that breaks these rules.</p>

<h2 id="other">Other services</h2>
<p>These terms do not cover AI assistants, AI providers, map data publishers or GISMap SI. Check the terms of each service you use.</p>

<h2 id="source">Source code</h2>
<p>The source code is open. The app uses the ${link("https://github.com/geolibrerian/gismap/blob/main/LICENSE", "Apache License 2.0")} and the MCP server uses the ${link("https://github.com/geolibrerian/gismap-mcp/blob/main/LICENSE", "MIT License")}. Those licenses, not these terms, cover copying and changing the code. They don’t give you the right to use the GISMap Online name or logo as your own.</p>

<h2 id="warranty">No warranty</h2>
<p>The service is provided “as is” and “as available”, without warranties of any kind, express or implied, including fitness for a particular purpose, accuracy and non-infringement.</p>

<h2 id="liability">Limit of liability</h2>
<p>As far as the law allows, we are not liable for indirect or consequential losses, or for lost data, profits or business, arising from your use of the service. Nothing in these terms limits rights or liability that the law does not allow to be limited.</p>

<h2 id="changes">Changes</h2>
<p>We may update these terms and will change the date at the top when we do. If you keep using the service after a change, the new terms apply.</p>
<p>Questions? ${link("/support/", "Contact support")}. See also the ${link("/privacy/", "privacy policy")}.</p>`;

const SUPPORT = `
<h2 id="contact">Contact us</h2>
<p>Open an issue on GitHub to report a problem, ask a question or suggest a change. You need a free GitHub account.</p>
<div class="actions"><a class="button" href="${ISSUES}/new">Open an issue</a><a class="button button--secondary" href="${ISSUES}">See existing issues</a></div>
<div class="callout"><strong>Issues are public.</strong> Leave out passwords, access tokens, personal details and links to private data. To report a security problem, use the ${link("/trust/#report", "private report form")} instead.</div>
<h3>What to include</h3>
${list([
  "What you were trying to do, and what happened instead.",
  "The map link, if it is safe to share.",
  "Your browser and device.",
  "If you used an AI assistant: which one, and the request you typed.",
])}

<h2 id="fixes">Common problems</h2>
<h3>A layer doesn’t load</h3>
<p>The data comes from its publisher, so first open the dataset address in a new tab. If it fails there too, the publisher’s service is down or has moved. If it opens there but not on the map, the publisher may not allow other websites to read it.</p>
<h3>A heat map shows plain points</h3>
<p>The default map engine can’t draw heat maps. Add <code>?engine=arcgis</code> to the link, just before the <code>#</code>.</p>
<h3>My saved projects are gone</h3>
<p>Projects are saved in one browser on one device. Clearing site data or using a private window removes them, and we have no copy. Export a project file to keep a backup.</p>
<h3>My AI assistant can’t connect</h3>
<p>The server address is <code>https://mcp.gismap.online/mcp</code>, and it needs no sign-in. See ${link("/examples/ai/#mcp", "how to connect an AI client")}.</p>
<h3>My assistant made a link, but the map looks wrong</h3>
<p>The server builds the link without opening the data, so a misspelled field name only shows up on the map. Tell the assistant what you see and ask it to fix the map.</p>

<h2 id="learn">Guides and policies</h2>
${list([
  link("/guides/", "Guides"),
  link("/examples/", "Examples"),
  link("/privacy/", "Privacy policy"),
  link("/terms/", "Terms of use"),
  link("/trust/", "Trust Center"),
])}`;

export const POLICY_PAGES = [
  { path: "/trust/", label: "Trust", title: "Trust Center", updated: TRUST_UPDATED, html: TRUST,
    description: "How GISMap Online handles data, sign-in and AI assistant requests, how to check service status, and how to report a security problem privately.",
    lede: "How the map app and its MCP server handle your data, and how to check for yourself." },
  { path: "/privacy/", label: "Privacy", title: "Privacy policy", updated: PRIVACY_UPDATED, html: PRIVACY,
    description: "What GISMap Online and its MCP server collect, what stays in your browser, which services your browser contacts, and how long data is kept.",
    lede: "What we collect, what stays on your device, and who else is involved." },
  { path: "/terms/", label: "Terms", title: "Terms of use", updated: UPDATED, html: TERMS,
    description: "The terms for using GISMap Online and its MCP server: map data rights, acceptable use, accuracy limits, source code licenses and liability.",
    lede: "The rules for using GISMap Online, in plain language." },
  { path: "/support/", label: "Support", title: "Support", html: SUPPORT,
    description: "Get help with GISMap Online and its MCP server: how to contact support, what to include, and fixes for common map and AI assistant problems.",
    lede: "Get help with the map app or with GISMap Online in your AI assistant." },
];

export const policyBody = (page) => `<main><section class="hero hero--compact"><div class="wrap"><h1>${page.title}</h1><p class="lede">${page.lede}</p>${page.updated ? `<p>Last updated ${page.updated}</p>` : ""}</div></section><section><article class="wrap prose">${page.html}</article></section></main>`;
export const policyFooterLinks = () => `<nav class="site-footer__links" aria-label="Policies and support">${POLICY_PAGES.map((page) => link(page.path, page.label)).join("")}</nav>`;
