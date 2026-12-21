import { BUYER_GUIDES, EXAMPLE_CONTEXT } from "./buyer-content.mjs";
import { rootLinksHtml } from "./relative-links.mjs";
import { BRAND } from "../js/brand.js";
import { createHash } from "node:crypto";
import { ES_PAGES, ES_UI } from "./es-pages.mjs";
import { buildManifest, PUBLIC_STATE_SCHEMA } from "../js/application-manifest.js";
// Every generated page and machine-readable file of the site, as { path: contents }.
// Pure (no Node APIs), so scripts/build-examples.mjs writes or checks it in CI and
// the same code can run in a browser. Inputs that are files are read through
// `readText(path)` (relative to the repository root).
import { EXAMPLE_CATEGORIES, POPULAR_SERVICES } from "../js/catalog.js";
import { CORN_LINK, CORN_SPEC, CORN_URL, MCP_ENDPOINT, agentGuide, buildAgentOutputs, layerLink, renderGuideHtml } from "./agent-docs.mjs";
import { AI_EXAMPLES, aiExampleLinks, aiExamplePath, aiExamplesMarkdown, toolCallJson } from "./ai-examples.mjs";
import { FIRE_BASE, FIRE_YEAR, FIRE_ACRES, FIRE_START_LINK, fireLink } from "./fire-refinement.mjs";
import { WORKFLOW_EXAMPLES, workflowExampleLinks, workflowExamplePath, workflowExamplesMarkdown } from "./workflow-examples.mjs";
import { CONTRACT_FILES } from "./contracts.mjs";
import { PROMPT_EXAMPLES, mcpLine, promptExamplePath } from "./ai-prompt-examples.mjs";
import { POLICY_PAGES, policyBody } from "./policy-pages.mjs";
import { securityTxt } from "./trust-page.mjs";
import { PHILOSOPHY_PAGE } from "./philosophy-page.mjs";
import { YOUTUBE, siteFooter, siteHeader, stylesheetLink } from "./site-chrome.mjs";
import { ENGINE_EXAMPLES, SHOWCASE_MAPS } from "./showcase-examples.mjs";

// The tagged stylesheet link, set from css/content.css at the start of each build.
let STYLESHEET = stylesheetLink("");
import { SI_BETA_PAGE, siBetaBody } from "./si-beta-page.mjs";
import { AGENT_RECIPE_SCHEMA, agentRecipeLinks, agentRecipes } from "./agent-recipes.mjs";

// Official profiles (GitHub, YouTube) go in sameAs; add new ones as the maintainer creates them.
const SOFTWARE_APPLICATION = Object.freeze({"@type": "SoftwareApplication", "name": BRAND.name, "alternateName": BRAND.alternateName, "url": BRAND.url, "publisher": {"@type": "Organization", "name": BRAND.name, "url": BRAND.url, "logo": `${BRAND.url}${BRAND.logo}`, "sameAs": ["https://github.com/geolibrerian/gismap", YOUTUBE]}, "applicationCategory": "DesignApplication", "operatingSystem": "Web browser", "offers": {"@type": "Offer", "price": "0", "priceCurrency": "USD"}, "isAccessibleForFree": true, "license": "https://github.com/geolibrerian/gismap/blob/main/LICENSE", "sameAs": ["https://github.com/geolibrerian/gismap", YOUTUBE], "description": "Free, no-key interactive map maker for people and AI agents."});
const esc = (value = "") => String(value).replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);
/** Escaped text with `backticks` as code. */
const escCode = (value) => esc(value).replace(/`([^`]+)`/g, "<code>$1</code>");
const appLink = (item) => `/?example=${encodeURIComponent(item.slug || item.id)}`;
const briefingTutorialLink = (item) => item.briefingTutorial ? `/?briefingExample=${encodeURIComponent(item.briefingTutorial)}&tutorial=1` : null;
const typeLabel = (type) => ({ feature: "ArcGIS FeatureServer", "map-image": "ArcGIS MapServer", imagery: "ArcGIS ImageServer", geojson: "GeoJSON" }[type] || type);

// Search titles and descriptions; recipe JSON keeps the long question and answer.
const RECIPE_META = Object.freeze({
  "si-publishing": {
    "title": "Publish a Brief from GISMap SI with AI Map",
    "description": "Experimental: an agent hands someone a GISMap SI draft in AI Map; they build a Brief and press Publish. The agent never handles their token."
  },
  "interactive-map": {
    "title": "Filtered, styled interactive map with AI",
    "description": "Have an AI agent turn a public dataset into a filtered, styled, shareable GISMap Online map, with no API key, using one map-v1 JSON link."
  },
  "interactive-briefing": {
    "description": "Have an AI agent build an interactive map briefing: ordered slides, framed features and a shareable link, verified on desktop and mobile."
  },
  "geographic-tour": {
    "description": "Have an AI agent build a guided map tour of places in a set order, with captions and camera moves, written as one link and no code."
  },
  "field-tasks": {
    "description": "Have an AI agent create a location-based field task package that people open by link or QR code, complete on site and send back."
  },
  "hexagon-binning": {
    "title": "Hexagon binning maps with H3 and statistics",
    "description": "Have an AI agent turn points into an H3 or custom hexagon map, by count, density or a field's statistics, in 2D or 3D, shared as one link."
  },
  "location-report": {
    "title": "Location intelligence reports from map layers",
    "description": "Have an AI agent combine map layers at a place and return a sectioned PDF report, with its own inferences and links back to the map."
  },
  "dot-density": {
    "title": "Dot-density maps from polygon counts",
    "description": "Have an AI agent make a dot-density map, one random dot per so many people inside each polygon, that can feed a hexagon map."
  },
  "3d-extrusion": {
    "description": "Have an AI agent make a 3D map with numeric or fixed-height extrusions, such as county heights by acreage, shared as one link."
  },
  "spatial-3d-chart": {
    "description": "Have an AI agent build a 3D spatial chart with strata or footprint stacks that separates overlapping events by year and height."
  },
  "lidar-and-3d-models": {
    "title": "LiDAR and 3D model maps with AI",
    "description": "Have an AI agent show LiDAR point clouds and 3D models on a browser map, coloured by class or elevation, for utility and vegetation data."
  },
  "print-map": {
    "description": "Have an AI agent make a branded print-ready PDF, poster or Smart Map Image from a running GISMap Online page, with templates and a QR code."
  },
  "project-package": {
    "description": "Have an AI agent package derived or local map data as a GISMap Online .gisx project, then check the archive and reopen it before handing it over."
  },
  "vibe-map": {
    "description": "Have an AI agent make a themed map with a matching interface skin, basemap and renderer colours, shared as one link and no code."
  }
});

/**
 * Each sitemap URL's last real change. Dates live in a committed map because
 * shallow clones have no usable git dates: a page keeps its date until its
 * content hash changes, and --check fails while the map is out of date.
 */
async function sitemapDates(urls, outputs, readText) {
  const stored = await readText("scripts/sitemap-lastmod.json").then(JSON.parse).catch(() => ({}));
  const today = new Date().toISOString().slice(0, 10);
  const dates = {};
  for (const path of urls) {
    const file = path.endsWith("/") ? `${path.slice(1)}index.html` : path.slice(1);
    const source = outputs.get(file) ?? await readText(file);
    // Root-relative links, so the hash ignores how a reader spells them.
    const text = file.endsWith(".html") ? rootLinksHtml(file, source) : source;
    // Cache-busting tags change with releases, not with the page.
    const hash = createHash("sha256").update(text.replace(/\?v=[^"'\s]+/g, "")).digest("hex").slice(0, 16);
    dates[path] = stored[path]?.hash === hash ? stored[path] : { hash, lastmod: today };
  }
  return dates;
}

function serviceDescription(item) {
  const full = `${item.description} Open this ${typeLabel(item.serviceType)} dataset directly in GISMap Online.`;
  return full.length <= 160 ? full : item.description;
}

function shell({ title, description, path, body, breadcrumbs = [], structuredData = null, pageData = {}, ui = null, alternates = [] }) {
  const canonical = `https://gismap.online${path}`;
  const trail = [{ name: ui ? ui.home : "Home", path: "/" }, ...breadcrumbs];
  const alternateLinks = alternates.map(([hreflang, href]) => `<link rel="alternate" hreflang="${hreflang}" href="https://gismap.online${href}">`).join("");
  const breadcrumbSchema = {
    "@type": "BreadcrumbList",
    itemListElement: trail.map((item, index) => ({
      "@type": "ListItem", position: index + 1, name: item.name,
      item: `https://gismap.online${item.path}`,
    })),
  };
  const graph = [{ "@type": "WebPage", name: title, description, url: canonical, ...pageData }, breadcrumbSchema];
  if (structuredData) graph.push(structuredData);
  const jsonLd = JSON.stringify({ "@context": "https://schema.org", "@graph": graph }).replace(/</g, "\\u003c");
  const breadcrumbHtml = `<nav class="breadcrumbs wrap" aria-label="${ui ? ui.breadcrumbLabel : "Breadcrumb"}"><ol>${trail.map((item, index) => `<li>${index === trail.length - 1 ? `<span aria-current="page">${esc(item.name)}</span>` : `<a href="${index === 0 && ui ? ui.nav[0][0] : item.path}">${esc(item.name)}</a>`}</li>`).join("")}</ol></nav>`;
  return `<!doctype html>
<html lang="${ui ? ui.lang : "en"}"><head><meta charset="utf-8"><link rel="describedby" type="text/plain" href="/llms.txt"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)} | GISMap Online</title><meta name="description" content="${esc(description)}">
<link rel="canonical" href="${canonical}">${alternateLinks}<meta name="robots" content="index, follow, max-image-preview:large"><meta property="og:type" content="website"><meta property="og:site_name" content="GISMap Online"><meta property="og:title" content="${esc(title)} | GISMap Online"><meta property="og:description" content="${esc(description)}"><meta property="og:url" content="${canonical}"><meta property="og:image" content="https://gismap.online/assets/gis-map-online-mark-v2.png"><meta property="og:image:width" content="1254"><meta property="og:image:height" content="1254"><meta property="og:image:alt" content="GISMap Online"><meta name="twitter:card" content="summary_large_image"><meta name="twitter:title" content="${esc(title)} | GISMap Online"><meta name="twitter:description" content="${esc(description)}"><meta name="twitter:image" content="https://gismap.online/assets/gis-map-online-mark-v2.png"><meta name="twitter:image:alt" content="GISMap Online">
<link rel="icon" href="/assets/gis-map-online-mark-v2.png" type="image/png">${STYLESHEET}<script type="application/ld+json">${jsonLd}</script></head>
<body>${siteHeader(path, ui)}${breadcrumbHtml}${body.replace(/^<main(?=[\s>])(?![^>]*\bid=)/, '<main id="content"')}${siteFooter(ui)}</body></html>`;
}

function exampleCard(item) {
  const search = [item.title, item.provider, item.category, typeLabel(item.serviceType), ...item.tags].join(" ").toLowerCase();
  const tutorial = briefingTutorialLink(item);
  return `<article class="card example-card" data-category="${esc(item.category)}" data-search="${esc(search)}"><div class="eyebrow">${esc(item.category)}</div><h3>${esc(item.title)}</h3><p>${esc(item.description)}</p><div class="meta"><span class="pill">${esc(typeLabel(item.serviceType))}</span><span class="pill">${esc(item.provider)}</span></div><div class="card__links"><a href="${appLink(item)}">Open in GISMap Online</a>${tutorial ? `<a href="${tutorial}">Start briefing tutorial</a>` : ""}${item.featured ? `<a href="/examples/${esc(item.slug)}/">View details</a>` : ""}</div></article>`;
}

/** A ready-made map card (scripts/showcase-examples.mjs): art band, eyebrow, title, text and links. */
function showcaseCard(item) {
  const cls = item.feature ? "card card--feature" : item.art ? "card card--example" : "card";
  const art = item.art ? `<div class="example-art example-art--${esc(item.art)}" aria-hidden="true"><span></span><span></span><span></span><i></i></div>` : "";
  // Links keep their characters (the #map= specs are compared as written); only & and " are escaped.
  const links = item.links.map(([href, label]) => `<a href="${href.replaceAll("&", "&amp;").replaceAll('"', "&quot;")}">${esc(label)}</a>`).join("");
  return `<article class="${cls}">${art}<span class="eyebrow">${esc(item.eyebrow)}</span><h3>${esc(item.title)}</h3><p>${item.text}</p>${item.links.length > 1 ? `<div class="card__links">${links}</div>` : links}</article>`;
}

const EXAMPLE_SECTIONS = [["#maps", "Ready-made maps"], ["#ai", "Made with AI"], ["#workflows", "Tours and field tasks"], ["#engines", "Map engines"], ["#data-connections", "Data connections"], ["#catalog", "Data catalog"], ["#guides", "Guides"]];

function examplesIndex() {
  const options = EXAMPLE_CATEGORIES.filter((category) => POPULAR_SERVICES.some((item) => item.category === category)).map((category) => `<option>${esc(category)}</option>`).join("");
  const body = `<main><section class="hero"><div class="wrap"><div class="eyebrow">Public GIS examples</div><h1>Open useful spatial data in one click.</h1><p class="lede">Browse curated ArcGIS REST services and GeoJSON feeds, then load them directly into GISMap Online. No account or desktop GIS installation is required.</p><div class="actions"><a class="button" href="/">Open GISMap Online</a><a class="button button--secondary" href="#catalog">Browse datasets</a></div><nav class="jump-links" aria-label="On this page">${EXAMPLE_SECTIONS.map(([href, label]) => `<a href="${href}">${label}</a>`).join("")}</nav></div></section><section id="maps"><div class="wrap"><h2>Ready-made maps</h2><p class="section-lede">Examples you can open, inspect, and reuse: real GISMap Online workflows with public data and shareable outcomes. Opening one takes you to the map only when you choose.</p><div class="card-grid">${SHOWCASE_MAPS.map(showcaseCard).join("")}</div></div></section>${aiExampleSection()}${workflowExampleSection()}<section id="engines"><div class="wrap"><h2>Map engines</h2><p class="section-lede">One workspace has two rendering engines, ArcGIS and MapLibre. Open the same wildfire map in each, or read which suits your work.</p><div class="card-grid">${ENGINE_EXAMPLES.map(showcaseCard).join("")}</div></div></section><section id="data-connections"><div class="wrap"><h2>Data connections</h2><p>Connect your own data to GISMap Online using local and browser-friendly services.</p><div class="grid"><article class="card"><div class="eyebrow">Local PostGIS · Intermediate</div><h3>Connect a Local PostGIS Database to GISMap Online</h3><p>Set up pg_featureserv on your computer and browse PostGIS collections without GeoServer or a cloud deployment. GISMap Online’s PostGIS integration is experimental.</p><div class="card__links"><a href="/examples/data-connections/local-postgis/">Read the tutorial</a></div></article></div></div></section><section id="catalog"><div class="wrap"><h2>Example data catalog</h2><p>Search by topic, publisher, format, or keyword. Service availability and publisher terms can change; verify source metadata before relying on a dataset.</p><div class="controls"><label><span class="eyebrow">Search</span><input id="example-search" type="search" placeholder="Earthquakes, USGS, FeatureServer…"></label><label><span class="eyebrow">Category</span><select id="example-category"><option value="">All categories</option>${options}</select></label></div><div id="example-grid" class="grid">${POPULAR_SERVICES.map(exampleCard).join("")}</div><p id="example-empty" class="empty">No examples match those filters.</p></div></section><section id="guides"><div class="wrap"><h2>Guides by topic</h2><p class="section-lede">${GUIDE_TOPICS.map((topic) => `<a href="#${topic.id}">${esc(topic.title)}</a>`).join(" · ")} · <a href="/guides/">All guides</a> · <a href="${YOUTUBE}">Videos on YouTube</a></p>${guideTopicsHtml(3)}</div></div></section></main><script>(()=>{const q=document.querySelector('#example-search'),c=document.querySelector('#example-category'),cards=[...document.querySelectorAll('.example-card')],empty=document.querySelector('#example-empty');function filter(){const term=q.value.trim().toLowerCase(),category=c.value;let shown=0;cards.forEach(card=>{const visible=(!term||card.dataset.search.includes(term))&&(!category||card.dataset.category===category);card.hidden=!visible;if(visible)shown++});empty.classList.toggle('is-visible',shown===0)}q.addEventListener('input',filter);c.addEventListener('change',filter)})();</script>`;
  return shell({ title: "Public GIS data examples", description: "Open curated ArcGIS REST services, FeatureServers, MapServers, ImageServers, and GeoJSON feeds directly in a free browser GIS viewer.", path: "/examples/", breadcrumbs: [{ name: "Examples", path: "/examples/" }], body });
}

function relatedLinks(links) {
  return `<ul>${links.map(([href, label]) => `<li><a href="${esc(href)}">${esc(label)}</a></li>`).join("")}</ul>`;
}

function buyerIntroduction(slug) {
  const guide = BUYER_GUIDES[slug];
  if (!guide) return "";
  return `<h2>When to use this workflow</h2><p>${esc(guide.fit)}</p>${guide.steps ? `<h2>Create and share your map</h2><ol>${guide.steps.map((step) => `<li>${esc(step)}</li>`).join("")}</ol>` : ""}`;
}

function buyerQuestions(slug) {
  const guide = BUYER_GUIDES[slug];
  if (!guide) return "";
  return `<h2>When another workflow fits better</h2><p>${esc(guide.alternative)}</p><h2>Questions before you start</h2>${guide.faqs.map(([question, answer]) => `<h3>${esc(question)}</h3><p>${esc(answer)}</p>`).join("")}<h2>Related workflows</h2>${relatedLinks(guide.related)}`;
}

function exampleContext(slug, lastChecked) {
  const context = EXAMPLE_CONTEXT[slug];
  if (!context) return "";
  return `<h2>${esc(context.question)}</h2><p>${esc(context.method)}</p><h2>Data time and coverage</h2><p>${esc(context.currency)}</p>${lastChecked ? `<p>Catalog source check recorded on <time datetime="${esc(lastChecked)}">${esc(lastChecked)}</time>. This is not the observation date or a new verification of the live map.</p>` : ""}<h2>How to interpret the result</h2><p>${esc(context.limitations)}</p><h2>Make your own</h2>${relatedLinks(context.related)}`;
}

function examplePage(item) {
  const tutorial = briefingTutorialLink(item);
  const tutorialContent = tutorial ? `<h2>Follow the finished briefing</h2><p>This is the stable dataset behind GISMap Online’s Historical Quakes example briefing. The guided version loads its source-authored magnitude symbols, an M6.5+ map scope, editable event slides, and an observed-time cinematic clip. It then walks through the source, style, filter, slides, playback, and sharing controls.</p><p><a class="button" href="${tutorial}">Start the step-by-step briefing tutorial</a></p>` : "";
  const body = `<main><section class="hero"><div class="wrap"><div class="eyebrow">${esc(item.category)} · ${esc(typeLabel(item.serviceType))}</div><h1>${esc(item.title)}</h1><p class="lede">${esc(item.description)}</p><div class="actions">${tutorial ? `<a class="button" href="${tutorial}">Start briefing tutorial</a>` : ""}<a class="button${tutorial ? " button--secondary" : ""}" href="${appLink(item)}">Open this dataset in GISMap Online</a><a class="button button--secondary" href="/examples/">All examples</a></div></div></section><section><div class="wrap prose">${tutorialContent}${exampleContext(item.slug, item.lastChecked)}<h2>What this dataset contains</h2><p>${esc(item.description)} ${esc(item.whyUseful)}</p><div class="facts"><div class="fact"><strong>Publisher</strong>${esc(item.sourceOrganization)}</div><div class="fact"><strong>Service type</strong>${esc(typeLabel(item.serviceType))}</div><div class="fact"><strong>Category</strong>${esc(item.category)}</div></div><h2>Open the source directly</h2><p>The button above creates a shareable GISMap Online URL using the catalog slug. You can also inspect or reuse the publisher endpoint:</p><pre class="endpoint"><code>${esc(item.url)}</code></pre><h2>For AI agents and scripts</h2><p>Open the endpoint without the catalog with a <code>?layer=</code> link, or describe the whole map as one <a href="/schemas/map-v1.schema.json">map-v1</a> JSON object (see <a href="/guides/ai-agents/">Making maps with an AI agent</a>):</p><pre class="endpoint"><code>${esc(layerLink(item))}</code></pre><pre><code class="language-json">${esc(JSON.stringify({ version: 1, layers: [{ url: item.url, title: item.title }] }, null, 2))}</code></pre><h2>Attribution and terms</h2><p>${esc(item.licenseOrTerms)}</p><p><a href="${esc(item.sourcePage)}">View the publisher’s source page and metadata</a>.</p><div class="callout"><strong>Availability note.</strong> Public services can change without notice. Confirm currency, coverage, accuracy, and usage terms with the publisher before operational use.</div></div></section></main>`;
  const structuredData = { "@type": "Dataset", name: item.title, description: item.description, url: `https://gismap.online/examples/${item.slug}/`, distribution: { "@type": "DataDownload", contentUrl: item.url, encodingFormat: typeLabel(item.serviceType) }, creator: { "@type": "Organization", name: item.sourceOrganization }, keywords: item.tags.join(", ") };
  return shell({ title: item.title, description: serviceDescription(item), path: `/examples/${item.slug}/`, breadcrumbs: [{ name: "Examples", path: "/examples/" }, { name: item.title, path: `/examples/${item.slug}/` }], body, structuredData });
}

const aiExampleCard = (example) => `<article class="card"><div class="eyebrow">${esc(example.kind)}</div><h3>${esc(example.title)}</h3><p>${esc(example.description)}</p>${example.cardNote ? `<p>${esc(example.cardNote)}</p>` : ""}<div class="card__links"><a href="${aiExamplePath(example)}">See how it was made</a></div></article>`;

function aiExampleSection() {
  return `<section id="ai"><div class="wrap"><h2>Made with chatbots and AI agents</h2><p>GISMap Online is AI native by design: <a href="/discover/ai/">see how it works and every way in</a>. For a FeatureServer-to-shareable-map walkthrough, see the <a href="/ai-arcgis-map-generator/">AI ArcGIS map generator guide</a>. Worked examples of a chatbot or an AI agent making a GISMap Online map or briefing from public data: the prompt, the code, the finished link and QR code, and what to check. <a href="/examples/ai/">All AI examples</a> · <a href="/guides/ai-agents/">Guide for AI agents</a> · <a href="/agent-recipes/">What AI agents can create</a></p><p>Or <a href="/examples/ai/#mcp">connect an AI client over MCP</a>, using the <a href="${MCP_SITE}">GISMap Online MCP server</a>.</p><div class="grid">${AI_EXAMPLES.map(aiExampleCard).join("")}${fireExampleCard()}</div></div></section>`;
}

function fireExampleCard() {
  return `<article class="card"><div class="eyebrow">AI agent · follow-up refinement</div><h3>California fires: two views from one map</h3><p>Keep a year filter while creating categorized and acreage-styled maps. Rendering still needs browser verification.</p><a href="/examples/ai/california-fire-refinement/">See the refinement recipe</a></article>`;
}
function fireExamplePage() {
  const path = "/examples/ai/california-fire-refinement/";
  const year = fireLink(FIRE_YEAR), acres = fireLink(FIRE_ACRES);
  const body = `<main><section class="hero"><div class="wrap"><div class="eyebrow">AI agent · map refinement</div><h1>California historical fires: two views from one map</h1><p class="lede">Preserve a 2000–2010 filter while producing separate year and acreage styles.</p></div></section><section><div class="wrap prose"><h2>Prompt</h2><blockquote>Make one map colored by fire year and another map showing fire acreage with graduated colors. Keep the 2000–2010 filter and give me two links.</blockquote><h2>Prepared artifacts</h2><p>These links have passed static and round-trip checks; their rendering and browser reopening have not been independently verified for this example.</p><ul><li><a href="${esc(FIRE_START_LINK)}">Starting filtered map</a> · <a href="${path}base.json">base JSON</a></li><li><a href="${esc(year)}">Fires by year</a> · <a href="${path}year.json">year JSON</a></li><li><a href="${esc(acres)}">Fires by acreage</a> · <a href="${path}acreage.json">acreage JSON</a></li></ul><p>Copyable URLs:</p><pre><code>${esc(year)}

${esc(acres)}</code></pre><h2>How to refine</h2><p>Inspect the source metadata and filter first. Start with a map-v1 specification or reconstruct a simple parameter URL; clone it, replace only the renderer, validate each clone and generate independent links. In an authorized browser use mapSpec.fromCurrent() to capture current context. The <a href="/guides/ai-agents/">agent guide</a> contains the executable recipe.</p><h2>Check before sharing</h2><p>The live public service returned 3,112 records for the filter when checked on 2026-10-20; its data can change. Category rendering depends on the data actually sampled; confirm all 11 years and legend entries in the running map. Acreage uses five quantile classes computed from available data, not fixed breakpoints. Layer opacity affects fills and outlines; the portable category renderer has no independent outline setting. No numeric year slider is specified in map-v1. Test loading, styles, legend and reopening before calling either map verified.</p><p><a href="${esc(FIRE_BASE.layers[0].url)}?f=pjson">Publisher layer metadata</a> · <a href="https://www.fire.ca.gov/what-we-do/fire-resource-assessment-program/fire-perimeters">CAL FIRE data limitations</a></p></div></section></main>`;
  return shell({ title: "Refine California fire maps by year and acreage", description: "Derive two styled California fire maps from one filtered layer: a map by year and a map by acreage, each shared as a single link.", path, body, breadcrumbs: [{name:"Examples",path:"/examples/"},{name:"AI examples",path:"/examples/ai/"}] });
}

function promptExamplePage(example) {
  const body = `<main><section class="hero"><div class="wrap"><div class="eyebrow">AI prompt example</div><h1>${esc(example.title)}</h1><p class="lede">${esc(example.prompt)}</p><div class="actions"><a class="button" href="${esc(example.link)}">Open the result</a><a class="button button--secondary" href="/examples/ai/">All AI examples</a></div></div></section><section><div class="wrap prose"><img src="${promptExamplePath(example)}screenshot.png" alt="Screenshot of ${esc(example.title)} in GISMap Online" width="1200" height="663" loading="lazy" style="max-width:100%;height:auto"><h2>Prompt</h2><blockquote>${esc(example.prompt)}</blockquote><h2>Link</h2><pre><code>${esc(example.link)}</code></pre><p>${escCode(mcpLine(example))}</p><h2>What the agent says</h2><p>${esc(example.reply)}</p><h2>Status reached</h2><p><strong>${esc(example.status)}</strong>, checked ${esc(example.checked)} in headless Chrome. Live services change, and intended features, filter and reopening were not separately verified.</p></div></section></main>`;
  return shell({ title: example.title, description: `A worked AI prompt for GISMap Online: ${example.prompt}`.slice(0, 300), path: promptExamplePath(example), breadcrumbs: [{ name: "Examples", path: "/examples/" }, { name: "AI examples", path: "/examples/ai/" }, { name: example.title, path: promptExamplePath(example) }], body });
}

const promptExampleCard = (example) => `<article class="card"><div class="eyebrow">Prompt · ${esc(example.status)}${example.mcp ? ' <span class="pill">MCP</span>' : ""}</div><h3>${esc(example.title)}</h3><p>${esc(example.prompt)}</p><div class="card__links"><a href="${promptExamplePath(example)}">See the result</a></div></article>`;

const MCP_SITE = "https://mcp.gismap.online/";
// Read from each vendor's documentation on 2026-12-19. Cursor was renamed Grok Build in November 2026.
const MCP_CLIENTS = [
  ["Claude", "On the connectors page (`claude.ai/customize/connectors`), choose Add → Add custom connector. Paste the address above and choose No sign-in."],
  ["Claude Code", `\`claude mcp add --transport http gismap ${MCP_ENDPOINT}\``],
  ["ChatGPT", "In Business, Enterprise and Edu workspaces, open `chatgpt.com/plugins` and choose + → Add custom MCP server. Paste the address and choose No authentication."],
  ["Codex", `\`codex mcp add gismap --url ${MCP_ENDPOINT}\``],
  ["VS Code", `In Copilot, run Chat: Open Customizations and add an HTTP server under MCP Servers. Or use \`~/.copilot/mcp-config.json\`: \`${JSON.stringify({ mcpServers: { gismap: { type: "http", url: MCP_ENDPOINT, tools: ["*"] } } })}\``],
  ["Cursor (now Grok Build)", `\`~/.cursor/mcp.json\`: \`${JSON.stringify({ mcpServers: { gismap: { url: MCP_ENDPOINT } } })}\``],
];
const MCP_BUILDS = ["Maps from public HTTPS layers", "Layer styles: choropleth, graduated symbols, categories, heat map", "Filters and camera", "Linked charts", "Themes", "3D strata", "LiDAR layers", "Refinements of an existing map"];
const MCP_NOT_YET = ["Briefings", "Guided tours", "Field tasks", "Embed links", "Location reports", "Analysis steps"];
// Without clipboard access the address is selected, ready to copy by hand.
const COPY_SCRIPT = `<script>document.querySelectorAll('[data-copy]').forEach(button=>button.addEventListener('click',async()=>{try{await navigator.clipboard.writeText(button.dataset.copy);button.textContent='Copied'}catch{getSelection().selectAllChildren(button.previousElementSibling);button.textContent='Selected'}setTimeout(()=>{button.textContent='Copy'},1600)}))</script>`;

function mcpSection() {
  const list = (items) => `<ul>${items.map((item) => `<li>${esc(item)}</li>`).join("")}</ul>`;
  return `<section id="mcp"><div class="wrap"><div class="eyebrow">MCP server</div><h2>Connect an AI client</h2><p>Your assistant calls GISMap Online's tools directly and hands back a map link.</p><div class="endpoint mcp-endpoint"><code>${MCP_ENDPOINT}</code><button type="button" data-copy="${MCP_ENDPOINT}" aria-label="Copy the MCP server address" aria-live="polite">Copy</button></div><ul class="mcp-clients">${MCP_CLIENTS.map(([name, how]) => `<li><strong>${esc(name)}:</strong> ${escCode(how)}</li>`).join("")}</ul><p><a href="${MCP_SITE}">Full setup</a> · <a href="/examples/ai/mcp-earthquakes/">See a two-turn example</a></p><div class="grid mcp-coverage"><div><h3>Builds</h3>${list(MCP_BUILDS)}</div><div><h3>Not yet</h3>${list(MCP_NOT_YET)}</div></div><p>No account is needed and nothing is stored. Data loads in the reader's browser, and links come back as prepared, not verified.</p></div></section>`;
}

function aiExamplesIndex() {
  const listed = [...AI_EXAMPLES.map((example) => [example.title, aiExamplePath(example)]), ["California fires: two views from one map", "/examples/ai/california-fire-refinement/"], ...PROMPT_EXAMPLES.map((example) => [example.title, promptExamplePath(example)])];
  const structuredData = { "@type": "ItemList", name: "AI examples", numberOfItems: listed.length, itemListElement: listed.map(([name, path], index) => ({ "@type": "ListItem", position: index + 1, name, url: `https://gismap.online${path}` })) };
  const pageData = { mentions: { "@type": "SoftwareApplication", name: "GISMap Online MCP server", url: MCP_SITE, applicationCategory: "DeveloperApplication", operatingSystem: "Any", offers: { "@type": "Offer", price: "0", priceCurrency: "USD" } } };
  const body = `<main><section class="hero"><div class="wrap"><div class="eyebrow">AI examples</div><h1>Maps and briefings made by chatbots and agents.</h1><p class="lede">GISMap Online opens a map, its styles and its slides from a link. A chatbot can write that link; an AI client can make one with GISMap Online's MCP tools; an agent can check the data first and build richer briefings. Each example below has the prompt, the agent's code, and the finished result to open or scan.</p><div class="actions"><a class="button" href="/guides/ai-agents/">Guide for AI agents</a><a class="button button--secondary" href="/llms.txt">llms.txt</a><a class="button button--secondary" href="#mcp">Connect via MCP</a></div></div></section>${mcpSection()}<section><div class="wrap"><div class="grid">${AI_EXAMPLES.map(aiExampleCard).join("")}${fireExampleCard()}</div></div></section><section id="prompts"><div class="wrap"><h2>Start from a plain request</h2><p>Fifteen everyday requests, each with its link, a screenshot and the status it reached, including one that fails and what to tell the user. <span class="pill">MCP</span> marks the ones the MCP server can make too.</p><div class="grid">${PROMPT_EXAMPLES.map(promptExampleCard).join("")}</div></div></section></main>${COPY_SCRIPT}`;
  return shell({ title: "Maps made with chatbots and AI agents", description: "Worked examples of chatbots and AI agents making GISMap Online maps and briefings from public data, with prompts, code, links and QR codes.", path: "/examples/ai/", breadcrumbs: [{ name: "Examples", path: "/examples/" }, { name: "AI examples", path: "/examples/ai/" }], body, structuredData, pageData });
}

/** The middle of a worked example made in a conversation with an MCP client. */
function turnSections(example, path) {
  const result = (turn) => `<h3>${esc(turn.label)}</h3><div class="ai-result"><figure class="ai-qr"><img src="${path}${turn.qr.file}" alt="QR code that opens the map: ${esc(turn.label)}" width="380" loading="lazy"><figcaption>${esc(turn.qr.caption)} <a href="${path}${turn.qr.file}" download>Download the QR code</a></figcaption></figure><div><a href="${esc(turn.link)}"><img src="${path}${turn.screenshot}" alt="Screenshot of the map: ${esc(turn.label)}" width="1200" height="663" loading="lazy" style="max-width:100%;height:auto"></a><p><a href="${esc(turn.link)}">Open this map</a> in GISMap Online. The link is exactly what the server returned (${turn.link.length.toLocaleString("en-US")} characters).</p><details><summary>Show the full link</summary><pre class="endpoint ai-link"><code>${esc(turn.link)}</code></pre></details></div></div>`;
  return `<h2>Ask your client</h2><p>${esc(example.setup)}</p>${example.turns.map((turn) => `<blockquote class="prompt">${esc(turn.prompt)}</blockquote>`).join("")}<p>Other clients: <a href="/examples/ai/#mcp">connect an AI client</a>.</p>
<h2>What the client calls</h2>${example.turns.map((turn, index) => `<details><summary>Turn ${index + 1}: <code>${esc(turn.tool)}</code></summary><pre><code class="language-json">${esc(toolCallJson(turn))}</code></pre></details><p>${esc(turn.note)}</p>`).join("")}
<h2>The result</h2>${example.turns.map(result).join("")}
<h2>Check before you share</h2><p>Status reached in headless Chrome: ${example.turns.map((turn, index) => `turn ${index + 1} <strong>${esc(turn.status)}</strong>, checked <time datetime="${turn.checked}">${turn.checked}</time>`).join("; ")}.</p>`;
}

function aiExamplePage(example, link) {
  const path = aiExamplePath(example);
  const code = (lang, text) => `<pre><code class="language-${lang}">${esc(text)}</code></pre>`;
  const files = (example.files || []).map((item) => `<a href="${path}${item.file}" download>${esc(item.label)}</a>`).join(" · ");
  const chatSections = () => `<h2>Ask a chatbot</h2><p>${esc(example.chat.intro)}</p><blockquote class="prompt">${esc(example.chat.prompt)}</blockquote>
<h2>${esc(example.agent.heading)}</h2><p>${esc(example.agent.intro)}</p>${code(example.agent.lang, example.agent.code)}${example.agent.after ? `<p>${esc(example.agent.after)}</p>` : ""}${example.agent.extra ? code(example.agent.extra.lang, example.agent.extra.code) : ""}
<h2>The result</h2><div class="ai-result">${example.qr ? `<figure class="ai-qr"><img src="${path}${example.qr.file}" alt="QR code that opens the ${esc(example.short)}" width="380" loading="lazy"><figcaption>${esc(example.qr.caption)} <a href="${path}${example.qr.file}" download>Download the QR code</a></figcaption></figure>` : ""}<div><p><a href="${esc(link)}">Open the ${esc(example.short)}</a> in GISMap Online. The map configuration is in the link (${link.length.toLocaleString("en-US")} characters); the referenced public data and basemap still load from their publishers. No GISMap Online account or separate hosting project is required.</p><p>${files}</p><details><summary>Show the full link</summary><pre class="endpoint ai-link"><code>${esc(link)}</code></pre></details></div></div>
<h2>Check before you share</h2>`;
  const body = `<main><section class="hero"><div class="wrap"><div class="eyebrow">${esc(example.eyebrow)}</div><h1>${esc(example.title)}</h1><p class="lede">${esc(example.intro)}</p><div class="actions"><a class="button" href="${esc(link)}">${esc(example.openLabel)}</a><a class="button button--secondary" href="/examples/ai/">All AI examples</a></div></div></section><section><div class="wrap prose">
${exampleContext(example.slug)}<h2>What it shows off</h2><ul>${example.shows.map((item) => `<li>${esc(item)}</li>`).join("")}</ul>
${example.turns ? turnSections(example, path) : chatSections()}<ul>${example.caveats.map((item) => `<li>${esc(item)}</li>`).join("")}</ul>
<h2>Data</h2>${example.dataNote ? `<p>${esc(example.dataNote)}</p>` : ""}<ul>${example.sources.map((source) => `<li><a href="${esc(source.url)}">${esc(source.label)}</a></li>`).join("")}</ul>
<div class="callout"><strong>Make your own.</strong> The <a href="/guides/ai-agents/">guide for AI agents</a> and <a href="/llms.txt">llms.txt</a> explain the link formats, the map and briefing schemas, and the in-page API, for chatbots and agents alike.</div></div></section></main>`;
  const structuredData = { "@type": "TechArticle", headline: example.title, description: example.description, url: `https://gismap.online${path}`, about: example.sources.map((source) => ({ "@type": "Dataset", name: source.label, url: source.url })) };
  return shell({ title: example.seoTitle || example.title, description: example.seoDescription || example.description, path, breadcrumbs: [{ name: "Examples", path: "/examples/" }, { name: "AI examples", path: "/examples/ai/" }, { name: example.short, path }], body, structuredData });
}

const workflowExampleCard = (example) => `<article class="card"><div class="eyebrow">${esc(example.kind)}</div><h3>${esc(example.title)}</h3><p>${esc(example.description)}</p><div class="card__links"><a href="${workflowExamplePath(example)}">See how it was made</a></div></article>`;

function workflowExampleSection() {
  return `<section id="workflows"><div class="wrap"><h2>Guided tours and field tasks</h2><p>The other two things a link can carry: a tour that flies the 3D map from place to place, and a field task that sends someone out with a checklist and brings their report back.</p><div class="grid">${WORKFLOW_EXAMPLES.map(workflowExampleCard).join("")}</div></div></section>`;
}

function workflowExamplePage(example, links) {
  const path = workflowExamplePath(example);
  const steps = (list) => `<ol>${list.map((item) => `<li>${esc(item)}</li>`).join("")}</ol>`;
  const first = links[`${example.slug}/${example.links[0].file}`];
  const results = example.links.map((item) => {
    const url = links[`${example.slug}/${item.file}`];
    return `<div class="ai-result">${item.qr ? `<figure class="ai-qr"><img src="${path}${item.qr.file}" alt="QR code: ${esc(item.label)}" width="380" loading="lazy"><figcaption>${esc(item.qr.caption)} <a href="${path}${item.qr.file}" download>Download the QR code</a></figcaption></figure>` : ""}<div><h3>${esc(item.label)}</h3><p><a href="${esc(url)}">Open it</a> in GISMap Online. The tour or task configuration is in the link (${url.length.toLocaleString("en-US")} characters). Basemaps and referenced public data still require access to their publishers; no GISMap Online account or separate hosting project is required.</p><details><summary>Show the full link</summary><pre class="endpoint ai-link"><code>${esc(url)}</code></pre></details></div></div>`;
  }).join("");
  const body = `<main><section class="hero"><div class="wrap"><div class="eyebrow">${esc(example.eyebrow)}</div><h1>${esc(example.title)}</h1><p class="lede">${esc(example.intro)}</p><div class="actions"><a class="button" href="${esc(first)}">${esc(example.openLabel)}</a><a class="button button--secondary" href="/examples/#workflows">More examples</a></div></div></section><section><div class="wrap prose">
${exampleContext(example.slug)}<h2>What it shows off</h2><ul>${example.shows.map((item) => `<li>${esc(item)}</li>`).join("")}</ul>
<h2>${esc(example.make.heading)}</h2>${steps(example.make.steps)}
<h2>${esc(example.generate.heading)}</h2><p>${esc(example.generate.intro)}</p><ul>${example.generate.steps.map((item) => `<li>${esc(item)}</li>`).join("")}</ul>
${example.agent ? `<h2>${esc(example.agent.heading)}</h2><p>${esc(example.agent.intro)}</p><pre><code class="language-${example.agent.lang}">${esc(example.agent.code)}</code></pre>` : ""}
<h2>The result</h2>${results}
<h2>Check before you share</h2><ul>${example.caveats.map((item) => `<li>${esc(item)}</li>`).join("")}</ul>
<h2>Data</h2><ul>${example.sources.map((source) => `<li><a href="${esc(source.url)}">${esc(source.label)}</a></li>`).join("")}</ul></div></section></main>`;
  const structuredData = { "@type": "TechArticle", headline: example.title, description: example.description, url: `https://gismap.online${path}` };
  return shell({ title: example.title, description: example.seoDescription || example.description, path, breadcrumbs: [{ name: "Examples", path: "/examples/" }, { name: example.short, path }], body, structuredData });
}

export const GUIDES = [
  { slug: "online-gis", title: "Online GIS maps without desktop software", description: "Open public GIS data, inspect it in a browser, and share a map without installing desktop GIS software.", eyebrow: "Browser GIS guide", question: "Is there a free online GIS that runs in a browser?", answer: "Yes. GISMap Online is a free, open-source GIS that runs in the browser with no installation. It lets you open supported public services and geographic files, inspect and style data, and share public map configuration from a browser. The publisher, source access and the type of result you need determine whether this workflow fits.", intro: "Online GIS is useful when the goal is to understand and communicate geographic data without installing desktop software. Start with a known source, validate what it contains, then select the map or workflow that fits the question.", cta: { href: "/examples/", label: "Browse public data examples" }, html: `
    <h2>Choose a source and a result</h2><p>Start with the data you have. A public FeatureServer can expose queryable features and attributes; a public GeoJSON URL can provide portable features; a local file can be inspected in your browser. The result may be an interactive map, a briefing, a tour, field task, print deliverable or project package. Check that the selected workflow supports both the source and the result before investing in it.</p>
    <h2>What online GIS does not replace</h2><p>A browser map is not automatically a hosted data service, a managed team workspace or a substitute for every desktop analysis workflow. Publisher availability, browser access, service limits and data quality remain part of the work. Use the map to investigate and communicate the geographic question; use a more specialized workflow when its controls or guarantees are required.</p>
    <h2>Start with a public example</h2><p>Open a curated source from the <a href="/examples/">examples catalog</a>, inspect its publisher metadata and fields, then make a small change such as a filter or style. Reopen the share link after each meaningful change so that configuration, source availability and explanation stay aligned.</p>` },
  { slug: "interactive-map-maker", title: "Free interactive map maker", description: "Make an interactive web map free in your browser: add data, style and sketch, view it on a 3D globe, and share a link. No account or code for public-data maps.", eyebrow: "Free web map maker", question: "Is there a free tool for making interactive web maps?", answer: "Yes. GISMap Online is a free, open-source map maker that runs in the browser. Add a public data service, a GeoJSON URL or a file from your device, style it, sketch on it, view it on a flat web map or a 3D globe, and share a link. Maps of public data need no GISMap Online account, installation or code. A link carries the map's configuration, not a copy of its data.", intro: "Start with a blank map or a working example, add the data you want to show, and share what you make. The same workspace grows from a quick map into filtering, thematic styling, briefings and 3D scenes when you need them.", cta: { href: "/", label: "Start a map, no sign-up" }, sections: [["What you can make", "Interactive maps of public services and GeoJSON feeds, styled by category or value with a legend; maps of files you open from your device; point maps from spreadsheets and Google Sheets with latitude and longitude columns; sketches drawn with points, lines and polygons; 3D scenes with terrain; and slide briefings, guided tours and field task packages that open from a link."], ["What it costs and what you need", "GISMap Online is free and open source under the Apache License 2.0. A modern browser is enough for public-data maps. Publisher services, basemaps, optional AI providers and the separate GISMap SI product can have their own terms, access rules or charges."], ["Choosing a free map maker", "Pick by the result you need. If you only want a few pins on a familiar consumer map, a simple pin-map tool may be quicker. If a team edits one map together, look for shared editing. Choose GISMap Online when the map starts from real geographic data, such as an ArcGIS service, GeoJSON or a local file, when you want 3D, filtering or thematic styling, or when an AI assistant should write the map for you."], ["Make one with AI", "ChatGPT, Claude and other assistants can write a GISMap Online map link from a public data source. Open the link to check that the data loaded and the style matches before you share it. See the AI map guide for the details."]] },
  { slug: "animated-map-maker", title: "Free animated map maker", description: "Animate geographic data over time in your browser: play a date or numeric field, scrub the timeline and export a movie. Free; no account for public data.", eyebrow: "Animated map guide", question: "How can I create an animated geographic map?", answer: "Load a layer with a date/time or numeric field in GISMap Online, open Modes, then Cinematic mode, and press play. Records appear in time order, shown one moment at a time or building up, with play, pause, scrub, speed and range controls. Export a clip as a WebM or MP4 movie or a poster image, or add it to a briefing. It is free, and public data needs no GISMap Online account. It animates observed records; it does not move points along routes.", intro: "An animated map shows when things happened as well as where: earthquakes through a decade, wildfire incidents through a season, permits or inspections through a year. Cinematic mode plays the records a layer already contains, so every frame stays tied to the source data.", cta: { href: "/?briefingExample=historical-quakes&tutorial=1", label: "Play the Historical Quakes example" }, sections: [["What you can animate", "Any loaded layer with a confirmed date/time field, such as public ArcGIS feature services or GeoJSON feeds of events, or a numeric field used as an explicit scenario sequence. Check the field's units and time zone in the publisher's metadata before you present the result."], ["Playback controls", "Play and pause, step to the previous or next observation, scrub the timeline, set a time range and speed, choose an instant or cumulative build-up, focus the current observation and limit playback to the current map window. Optional visual effects, such as a pulse on earthquake points, have their own controls; they are primarily a MapLibre capability."], ["Export and present", "Present mode saves clips, exports a poster image or a WebM or MP4 movie from the browser, and adds a clip to a briefing slide. Movie export depends on the browser; check the file before you share it."], ["What it does not do", "Cinematic mode plays back observed records. It does not interpolate movement along routes or GPS tracks, model fire spread or imply values the data does not contain. For animated vehicle or flight tracks, choose a tool built for trajectory animation."]] },
  { slug: "ai-map-generator", title: "Create a GIS map with AI", description: "Use an AI assistant to prepare a supported GISMap Online map link from public geographic data, then verify it before sharing.", eyebrow: "AI map guide", question: "Can AI create a shareable GIS map from public data?", answer: "An assistant can prepare supported GISMap Online configuration from a public source, including a map link. The link must still be opened and checked against the live data, because a prepared configuration is not proof that the source, style or result is correct.", intro: "AI can speed up map authoring when it starts with a clear geographic question and inspected public data. It should return the source, configuration, and verification status so you can distinguish a prepared map from one that was actually rendered and checked.", cta: { href: "/ai-arcgis-map-generator/", label: "Try the FeatureServer walkthrough" }, html: `
    <h2>Two ways to work with AI</h2><p>An external assistant can write a GISMap Online link without connecting an AI provider to the app. A code-running or browser-driving agent can inspect a source and test a result more deeply. The optional in-app Map assistant needs a provider configured in your browser. These are different interfaces with different verification ability and data-handling implications.</p>
    <h2>Give the assistant evidence, not assumptions</h2><p>Supply a public source URL, the area or extent, the question to answer and any required output. Ask the assistant to inspect fields and source metadata before it chooses a filter or renderer. It should not invent field names, data values, service access or completed checks. Keep private credentials and sensitive data out of map URLs and prompts.</p>
    <h2>Verify before sharing</h2><p>Open the map, inspect the loaded layer and legend, compare the filter and style to the source, then reopen the link in a fresh tab. Report whether the result is prepared, validated, loaded, rendered or verified. A link that was only generated is not a verified map.</p>` },
  { slug: "share-embed-gis-map", title: "Share and embed a GIS map", description: "Choose a GISMap Online link, QR code, embed, project package, PDF, or Smart map image for your map and recipients.", eyebrow: "Map sharing guide", question: "How should I share or embed an interactive GIS map?", answer: "Use a public link or embed for maps that reference public browser-accessible resources. Use a project package for local data that must travel with the project. Test the destination after transfer because a share format does not override source access or website policy.", intro: "Map sharing is a choice about access, persistence and the recipient's context. A public link is fast and interactive, an embed lives inside another site, and packages or static files serve different handoff needs.", cta: { href: "/skills/gismap/references/sharing.md", label: "Read the sharing reference" }, html: `
    <h2>Choose the handoff format</h2><table><thead><tr><th>Format</th><th>Best for</th><th>What to check</th></tr></thead><tbody><tr><td>Public link or QR</td><td>Opening an interactive public map directly</td><td>Reopen it without your browser state; confirm remote sources load.</td></tr><tr><td>Iframe embed</td><td>Putting a live public map in another website</td><td>Test the host site's iframe policy, size, keyboard access and source availability.</td></tr><tr><td>.gisx project package</td><td>Transferring a project with local data</td><td>Import it on the receiving device and inspect its contents before transfer.</td></tr><tr><td>PDF or Smart map image</td><td>Static deliverables and attachments</td><td>Confirm the visible output and retain any companion link or original image metadata.</td></tr></tbody></table>
    <h2>Public does not mean permanent</h2><p>A shared interactive map still requests its basemap and public data from their publishers. A publisher can change, throttle or remove a source, and access rules can prevent a recipient from loading it. A share link describes map state; it is not a copy of remote data or an authorization mechanism.</p>
    <h2>Prepare an embed carefully</h2><p>Use Share &amp; export to generate the embed for an eligible public map. Test it in the destination site, including resize behavior, keyboard navigation and fullscreen. Do not include credentials, tokens or private service URLs in a public map or iframe.</p>` },
  { slug: "arcgis-rest-service-viewer", title: "ArcGIS REST service viewer", description: "How to open public ArcGIS REST endpoints in a browser-based GIS viewer.", eyebrow: "ArcGIS REST guide", question: "How can I visualize an ArcGIS REST service in a browser?", answer: "Open GISMap Online, choose Data, then Add ArcGIS REST service, and paste the public FeatureServer, MapServer or ImageServer URL. You can also open it straight from a link: https://gismap.online/?layer= followed by the service or layer URL. Public services need no GISMap Online account or desktop GIS; the publisher must allow browser access.", intro: "GISMap Online can open public ArcGIS FeatureServer, MapServer, and ImageServer URLs directly. The endpoint type determines whether you can inspect vector attributes, view server-rendered maps, or explore imagery.", sections: [
    ["Recognize a service URL", "ArcGIS REST URLs commonly end in FeatureServer, MapServer, or ImageServer. A number such as /0 identifies one layer inside a multi-layer service. GISMap Online can inspect a service root and, when needed, let you choose a sublayer."],
    ["Open a service", "Choose Data, then Add ArcGIS REST service. Paste the HTTPS endpoint, review any discovered layers, and add the one you need. Public servers must permit cross-origin browser requests; private services may require an ArcGIS connection."],
    ["Choose the right endpoint", "Use FeatureServer for queryable vector features and tables, MapServer for server-rendered cartography and map sublayers, and ImageServer for imagery or raster products. Check the publisher metadata for scale, fields, refresh schedule, and terms."],
  ], example: "esri-world-countries" },
  { slug: "arcgis-feature-service-viewer", title: "ArcGIS FeatureServer viewer", description: "Load, inspect, filter, style, and export public ArcGIS feature layers in your browser.", eyebrow: "Feature layer guide", question: "How can I visualize an ArcGIS REST feature service?", answer: "Open the public FeatureServer in GISMap Online, in the app or from a link such as https://gismap.online/?layer= followed by the FeatureServer/0 URL, then inspect, filter and style its features in your browser. Public services need no GISMap Online account, and the link reopens the same map for anyone you share it with. The publisher must permit browser access; authentication, record limits and service availability can affect what you can view or export.", intro: "A FeatureServer publishes queryable geographic features and attributes. In GISMap Online, supported feature layers can be inspected, filtered, styled, viewed in an attribute table, and exported to common vector formats.", sections: [
    ["Service root or layer URL", "A FeatureServer root may contain several layers and tables. Paste the root to choose among them, or paste a numbered URL such as FeatureServer/0 to open one layer directly."],
    ["Work with attributes", "Click a map feature to inspect its fields, open the attribute table for rows and search, or apply a layer filter. Export can use the active filter, current map extent, or the complete queryable source."],
    ["Common limitations", "The service must allow browser access and may enforce record limits, authentication, or usage constraints. Very large layers are retrieved in pages. Always evaluate publisher metadata before analysis."],
  ], example: "esri-world-countries" },
  { slug: "ai-arcgis-map-generator", title: "Create and share interactive ArcGIS maps with AI", description: "Turn a public ArcGIS FeatureServer into a styled, shareable GISMap Online link with a chatbot or AI agent, without a separate hosting project.", eyebrow: "AI map creation guide", intro: "An AI assistant can describe a public ArcGIS feature layer, its style and map settings in a GISMap Online link. Open it in a browser and share it—no GISMap Online account, GISMap Online API key, coding or separate website is required for supported public data.", cta: { href: CORN_LINK, label: "Open the corn sales map" }, html: `
    <h2>How do I turn a FeatureServer into a shareable map?</h2><p>Ask an assistant to inspect the publisher’s layer metadata, select a suitable field and generate a <a href="/schemas/map-v1.schema.json">map-v1 specification</a>. URI-encode its JSON after <code>https://gismap.online/#map=json:</code>. Open the link in GISMap Online, verify the loaded layer and legend, then share the link. The app requests the source and basemap directly; the publishers must permit access.</p>
    <h2>Try this prompt</h2><p>Copy this prompt into your AI assistant. It does not require connecting an AI provider to GISMap Online.</p><blockquote class="prompt">Use GISMap Online (https://gismap.online) to make a shareable interactive choropleth from ${esc(CORN_URL)}. Inspect the layer metadata and the numeric field CORN_SALES_IN_DOLLARS. Exclude the publisher's -1 Not Disclosed code from the classes, use the greens ramp and gray-vector basemap, and produce a valid map-v1 JSON spec and URI-encoded #map=json: link. Follow https://gismap.online/llms.txt and the map schema. State what you actually verified; do not invent data.</blockquote>
    <h2>Worked example: county corn sales</h2><p>The public <a href="${esc(CORN_URL)}?f=pjson">layer metadata</a> identifies <code>CORN_SALES_IN_DOLLARS</code> and labels -1 as Not Disclosed. This example uses automatic classification, a green ramp and the gray-vector basemap. <a href="/examples/ai/corn-sales-one-link/">See the full example and its QR code</a>.</p><pre><code class="language-json">${esc(JSON.stringify(CORN_SPEC, null, 2))}</code></pre><p><a href="${esc(CORN_LINK)}">Open the styled interactive example</a> · <a href="/examples/ai/corn-sales-one-link/map.json">Download the JSON</a></p><figure><img src="/examples/ai/corn-sales-one-link/qr.png" width="240" alt="QR code for the corn sales map"><figcaption>Scan the QR code to open the example. Check that the source loads before sharing.</figcaption></figure>
    <h2>Validate and share</h2><ol><li>Inspect source metadata, field types, terms and browser access; never put tokens or sensitive data in a URL.</li><li>Compare the JSON with the <a href="/schemas/map-v1.schema.json">map schema</a>, <a href="/schemas/renderer-v1.schema.json">renderer schema</a> and <a href="/api/url-parameters.json">URL parameter reference</a>. <a href="/guides/ai-agents/">Agent tools</a> can validate the specification.</li><li>Open the link in a browser, check the map, legend and data, and share the URL. Automatic breaks may change if the data changes; save the resolved classes for a consistent result.</li></ol>
    <h2>Limits and alternatives</h2><p>A link describes a map, not a copy of remote data. Publisher availability, CORS, access rules, basemap services, network access and a compatible browser matter. Private or local data may require separate access and are not embedded in the link. Long links can exceed QR or platform limits. The map specification and browser-independent utilities are distinct from in-page APIs, which require an active GISMap Online browser session; hosted authoring is not implied.</p><p>See the <a href="/skills/">agent skill</a>, <a href="/llms.txt">AI documentation</a> and <a href="/examples/ai/">more examples</a>.</p>` },
  { slug: "arcgis-map-service-viewer", title: "ArcGIS MapServer viewer", description: "Understand and open public ArcGIS MapServer endpoints and map sublayers in your browser.", eyebrow: "Map service guide", intro: "A MapServer commonly delivers publisher-controlled map rendering and can contain several sublayers. It is useful when the source’s established cartography matters or when a dataset is not exposed as a FeatureServer.", sections: [
    ["Root and sublayer URLs", "A URL ending in MapServer represents the whole service. A numbered suffix such as MapServer/2 identifies one sublayer. GISMap Online detects raster sublayers that must remain inside their parent map image layer."],
    ["MapServer versus FeatureServer", "MapServer content is often drawn by the server, while FeatureServer content exposes individual vector features more directly. Identify, filtering, tables, and export depend on the capabilities enabled by the publisher."],
    ["Troubleshooting", "If a service does not load, open its REST metadata page and confirm that it is public, uses HTTPS, supports the desired operation, and allows cross-origin access from the browser."],
  ], example: "usgs-recent-earthquakes-map" },
  { slug: "geojson-viewer", title: "GeoJSON viewer", description: "Open local or remote GeoJSON, inspect its properties, and explore it in 3D.", eyebrow: "Open data guide", question: "How can I open GeoJSON in a browser?", answer: "Use GISMap Online to open a GeoJSON file from your device or add a public HTTPS GeoJSON URL, then inspect its features and style the layer. Remote URLs require browser cross-origin access. A shared link can reference a public URL, but cannot include a local file’s contents.", intro: "GeoJSON is a portable JSON format for geographic features. GISMap Online opens local GeoJSON files and public HTTPS GeoJSON URLs without uploading them to an application database.", sections: [
    ["Local files and remote feeds", "Use Local file for data on your device, or Add Geo URL for a public feed. Remote servers must allow browser cross-origin requests. URLs can be shared; local file contents are never embedded in a share link."],
    ["Explore and export", "Click features to inspect properties, use the table and filter tools for queryable data, and export supported vector geometry to GeoJSON, KML, KMZ, or a zipped Shapefile."],
    ["Data quality checks", "Confirm that coordinates use longitude and latitude, geometry is valid, and properties have consistent types. Live feeds may change between sessions, so consult the publisher for update frequency and definitions."],
  ], example: "usgs-earthquakes-month" },
  { slug: "3d-gis-viewer", title: "3D GIS viewer", description: "Explore public GIS services, terrain, imagery, and vector data in an interactive 3D scene.", eyebrow: "3D GIS guide", question: "How can I make a 3D geographic map without installing desktop GIS?", answer: "GISMap Online can display supported geographic layers in a browser-based 3D scene with terrain, rotation and tilt. The available terrain, basemaps and 3D styling depend on the map engine and source. A desktop GIS may be a better fit for extensive editing or specialized analysis.", intro: "GISMap Online uses an interactive 3D scene so geographic layers can be explored with terrain, tilt, rotation, imagery, and familiar map styles—all in the browser.", sections: [
    ["Navigate the scene", "Zoom, rotate, and tilt with the on-map controls or pointer gestures. The home control returns to a broad view, while a layer’s Zoom action frames its available extent."],
    ["Basemaps and terrain", "Basemap styling and ground elevation are independent choices. Imagery can provide visual context, while elevation makes topography legible. Some flat cartographic basemaps remain useful in the same 3D scene."],
    ["Add operational data", "Open ArcGIS REST services, GeoJSON, KML/KMZ, zipped Shapefiles, WMS, or supported WFS sources. Vector layers are draped on the scene ground by default so they remain visible over terrain."],
  ], example: "modis-active-fires" },
  { slug: "ai-agents", path: "/guides/ai-agents/", title: "Making maps with an AI agent", description: "How a language model or agent makes a GISMap Online map: a link written by hand, code that builds one, or a browser it drives.", eyebrow: "Agent guide", intro: "GISMap Online opens a map from a link. An agent that can only write text can make a map by writing one JSON object into a URL; agents that run code or drive a browser get validation, statistics and live control. Preparing a link needs no GISMap Online account or GISMap Online API key. Loading its remote sources needs network access; an AI provider has its own setup and terms.", cta: { href: CORN_LINK, label: "Open the worked example" } },
  { slug: "ai-connection-guide", title: "Connect an AI model", description: "Configure local Ollama or connect an API-key provider for context-aware GIS analysis directly in your browser.", eyebrow: "AI connection guide", intro: "GISMap Online can send clicked locations, reverse-geocoder details, selected feature data, and loaded-layer metadata to a model you configure. Choose local Ollama or a supported online API provider.", html: `
    <h2>Before you connect</h2>
    <p>Open <strong>Project → Configure AI</strong>. GISMap Online does not provide a hosted model or proxy: your browser connects directly to the endpoint you enter. When you ask a question, the configured provider receives the question and a bounded JSON map context containing the clicked coordinates, address and geocoder details, selected features, and loaded-layer metadata.</p>
    <div class="callout"><strong>API-token privacy.</strong> Online API tokens remain only in page memory, are never written to browser storage or project exports, and must be entered again after a reload. The provider still receives the question and map context. Do not send sensitive data to a provider you do not trust.</div>
    <h2>Option 1: local Ollama</h2>
    <ol>
      <li>Install and start <a href="https://ollama.com/">Ollama</a>, then install a model—for example, run <code>ollama pull llama3.2</code>.</li>
      <li>In GISMap Online, select <strong>Ollama (local)</strong>. Keep the endpoint <code>http://localhost:11434</code> unless Ollama runs elsewhere.</li>
      <li>Enter the complete installed model tag shown by <code>ollama list</code>, including a suffix such as <code>:27b</code> when present.</li>
      <li>Allow Ollama to accept requests from the GISMap Online site origin, restart Ollama, select <strong>Test connection</strong>, then select <strong>Use for this tab</strong>.</li>
    </ol>
    <h3>Allow the production site on macOS</h3>
    <pre><code>launchctl setenv OLLAMA_ORIGINS "https://gismap.online"</code></pre>
    <p>Fully quit Ollama from its menu-bar icon and reopen it before testing. For local development, replace the quoted origin with the exact local origin shown in your browser, including its port.</p>
    <h3>Windows or Linux</h3>
    <p>Set <code>OLLAMA_ORIGINS</code> to the exact GISMap Online origin in the environment used to start the Ollama service, then restart that service. Avoid using <code>*</code>: Ollama's local API has no authentication, so an exact trusted origin is safer.</p>
    <h2>Option 2: an API-key provider</h2>
    <ol>
      <li>Select <strong>OpenAI</strong>, <strong>Anthropic Claude</strong>, or <strong>OpenAI-compatible endpoint</strong>.</li>
      <li>Confirm the HTTPS endpoint and enter a model identifier available to your account.</li>
      <li>Paste the API token and select <strong>Use for this tab</strong>. The token disappears when the page reloads.</li>
    </ol>
    <p>OpenAI uses the <code>/responses</code> API. OpenAI-compatible servers must implement a browser-accessible <code>/chat/completions</code> endpoint. Both must permit cross-origin requests from GISMap Online. A provider can reject a request because of an invalid model, key, endpoint, account limit, or browser CORS policy.</p>
    <div class="callout"><strong>Production recommendation.</strong> Direct browser keys are suitable only for personal testing. For a public or shared deployment, put paid-provider credentials behind a controlled server-side proxy with authentication, rate limits, origin checks, logging appropriate to your privacy policy, and a restricted model allowlist.</div>
    <h2>Chat with your map: the Map assistant</h2>
    <p>Once a model is connected, open <strong>Tools → Map assistant</strong> and ask in plain words: “Map U.S. corn sales by county”, “make a briefing of these features”, “a guided tour of the five largest ballparks”, “draft a field task to check these two sites”. The assistant reads your data first (fields, codes that mean no data, real feature names and places), then builds the map, briefing, tour or field task, and each step it takes shows in the conversation. Field tasks open as drafts for you to check before sharing.</p>
    <p>GISMap Online writes the model's instructions itself and sends them with every message, together with what is on the map and the actions it may take, so nothing needs to be set up on the provider's side. Models that support tool calling (most current Ollama, OpenAI, Anthropic and OpenAI-compatible models) act directly; others are guided through a simpler text format. Larger models plan better; on a laptop, expect each step to take a few seconds to a minute.</p>
    <div class="callout"><strong>What the assistant sends.</strong> Your messages, the map's layers and fields, and the results of its actions (such as the features it read) go to the provider you configured. A local Ollama endpoint processes those AI requests on your computer. Remote map services, basemaps and geocoders can still make network requests.</div>
    <h2>Troubleshooting</h2>
    <ul>
      <li><strong>Ollama cannot be reached:</strong> confirm it is running, the endpoint is correct, and <code>OLLAMA_ORIGINS</code> matches the browser origin exactly.</li>
      <li><strong>Model not found:</strong> use the exact tag returned by <code>ollama list</code> or the provider's model list.</li>
      <li><strong>Failed to fetch or CORS error:</strong> the endpoint must allow direct requests from the current GISMap Online origin.</li>
      <li><strong>401 or 403:</strong> re-enter a valid token and confirm that it has access to the selected model.</li>
      <li><strong>No AI controls:</strong> finish configuration with <strong>Use for this tab</strong>; Intelligence shows AI controls only while a provider is configured.</li>
    </ul>` },
  { slug: "chatgpt-map-generator", title: "Create interactive maps with ChatGPT", description: "Use ChatGPT to prepare a GISMap Online interactive map link from public geographic data, then verify it in a browser.", eyebrow: "ChatGPT map workflow", question: "How can I create an interactive map with ChatGPT?", answer: "Give ChatGPT a public geographic source and ask it to write a GISMap Online map URL or map-v1 specification. Open the result to inspect the source, fields, style and legend before sharing it. ChatGPT can prepare the configuration; it does not make remote data access or rendering automatically verified.", intro: "A ChatGPT conversation can produce a portable GISMap Online link without a GISMap Online account or API key. The link describes the map; public source availability, browser access and verification remain separate steps.", cta: { href: CORN_LINK, label: "Open a worked map link" }, sections: [["Start with a public source", "Name the publisher URL, the geographic question and the field to style. Ask for source attribution and a single GISMap Online link or map-v1 object rather than credentials or copied private data."], ["Open and verify", "Open the link in a browser, inspect the loaded layer and fields, compare the legend with the requested style, and reopen the URL before sharing. A text-only assistant cannot complete those browser checks."], ["Know the limits", "The link references public data; it does not host, copy or authorize the source. Private services, CORS restrictions, changing feeds and long URLs can affect the result."]] },
  { slug: "claude-map-generator", title: "Create interactive maps with Claude", description: "Use Claude to prepare a GISMap Online map specification for public geographic data, then verify the interactive result in a browser.", eyebrow: "Claude map workflow", question: "Can Claude create interactive maps?", answer: "Claude can prepare a GISMap Online map URL or map-v1 specification from public source details. Open the result in a browser to verify that the source loads and that its fields, style and extent match the request. You can also connect Claude to the GISMap Online MCP server, so that it makes the link with tools.", intro: "Claude can write a portable map configuration for GISMap Online. Preparing the link needs no GISMap Online account; source access, optional provider setup and browser rendering have their own requirements.", cta: { href: CORN_LINK, label: "Open a worked map link" }, sections: [["Describe the intended map", "Provide a public source URL, desired fields, filters and presentation goal. Ask Claude to return source attribution, the URL or map-v1 object, and the checks it could not perform."], ["Verify with the right interface", "A browser-driving agent can inspect the loaded source and rendering; a code-running agent can validate the specification. A text-only conversation can prepare the configuration but not prove the live result."], ["Keep the boundary clear", "A GISMap Online link preserves map configuration, not remote datasets or permissions. Do not put provider tokens, private data or service credentials in a prompt or URL."]] },
  { slug: "ai-gis", title: "AI GIS for interactive maps and agents", description: "Learn how ChatGPT, Claude and other AI agents can create and verify GISMap Online maps, briefings and geographic artifacts.", eyebrow: "AI GIS workflows", question: "What GIS tools can AI agents use?", answer: "GISMap Online offers three supported agent interfaces: a portable map URL for chat-only models, standalone JavaScript utilities for code-running agents, and an in-browser API for browser-driving agents. Each can produce different evidence; source access and rendering still need verification.", intro: "GISMap Online is a browser GIS workspace for agents that create shareable geographic artifacts. Choose the workflow based on whether the agent can only write text, run code or control an open browser page.", cta: { href: "/agent-recipes/", label: "Browse agent recipes" }, sections: [["Match the agent to the interface", "Chat-only models write map links. Code-running agents can validate and construct specifications. Browser-driving agents can inspect public source metadata, load data and verify a rendered result in the application."], ["Choose a geographic artifact", "Current recipes cover interactive maps, briefings, tours, field-task packages, 3D views and location reports. Each recipe records its interface, source requirements, verification steps and limits."], ["Avoid unsupported assumptions", "The in-browser API is not a hosted endpoint. A prepared link is not proof that the data loaded, and public-service access, browser CORS, optional AI providers and separate publishing workflows remain separate concerns."]] },
  { slug: "ai-dashboard-map-generator", title: "Create a geographic dashboard with AI", description: "Use an AI agent to create a GISMap Online dashboard from a queryable map layer, then verify linked chart and map behavior.", eyebrow: "AI dashboard workflow", question: "Can an AI agent create a geographic dashboard?", answer: "An in-browser GISMap Online agent can create an Instant Dashboard from a loaded queryable layer. Verify that its chart and map interactions match the data, then reopen the map link. A dashboard link does not host source data or replace governed reporting systems.", intro: "Use a geographic dashboard when a map and a linked chart help answer the same bounded question from a queryable layer.", cta: { href: "/agent-recipes/vibe-map/", label: "Open the dashboard recipe" }, sections: [["Start with a queryable layer", "Inspect the source fields and choose the metric or category before asking an agent to build a dashboard."], ["Check linked interaction", "Open the dashboard, select a chart mark, confirm the related map selection or filter, clear it, and verify the legend and source coverage."], ["Keep the limits visible", "The browser loads the source data. Public-service availability, filters and partial records affect what the dashboard represents."]] },
  { slug: "ai-hexagon-map-generator", title: "Create a hexagon map with AI", description: "Use an AI agent to make an H3 or custom hexagon map from geographic observations, then verify the statistic, cell size and legend.", eyebrow: "AI hexagon workflow", question: "Can AI create an H3 hexagon map?", answer: "GISMap Online can run a supported hexbin step in the browser and open the result as a shareable map link. Check the input points, H3 resolution or cell size, aggregation, skipped records and legend before interpreting a pattern.", intro: "Hexagons are useful for summarising point observations by count, density or a numeric statistic; they are not a substitute for inspecting the underlying records.", cta: { href: "/agent-recipes/hexagon-binning/", label: "Open the hexagon recipe" }, sections: [["Name the statistic", "Specify count, density or a numeric aggregation and identify the source points before constructing the map."], ["Choose a cell size", "H3 resolution or custom cell size changes the visible pattern. Record the choice in the map and interpretation."], ["Verify the output", "Open the link, inspect the summary, skipped records, class breaks and legend, then compare selected cells with the source data."]] },
  { slug: "ai-location-intelligence", title: "Create a location intelligence report with AI", description: "Use AI and GISMap Online to prepare a structured location report from map layers, sources and stated limitations.", eyebrow: "AI location-report workflow", question: "Can AI generate a location intelligence report?", answer: "A GISMap Online agent can prepare a map and offer a fixed-section PDF location report for a stated place. Review source data, generated inferences and confidence before sharing; the report is not a substitute for field verification or authoritative operational systems.", intro: "A useful location report distinguishes source observations from the agent's reasoning and identifies the map layers behind its statements.", cta: { href: "/agent-recipes/location-report/", label: "Open the location-report recipe" }, sections: [["Set a bounded place question", "Choose a permitted location and identify the layers that can answer the question."], ["Review the evidence", "Inspect the source data and the report sections, including sources, inferences and confidence, before exporting the PDF."], ["Respect limits", "Map coverage, source freshness and provider access shape the report. Do not use it as a complete or regulated decision record without appropriate review."]] },
  { slug: "online-lidar-viewer", title: "Open LiDAR point clouds online", description: "Open supported LAS or LAZ LiDAR point clouds in a browser-based 3D GIS viewer and verify placement, classification and limits.", eyebrow: "LiDAR viewer workflow", question: "How can I view a LAS or LAZ file online?", answer: "GISMap Online can display supported LAS or LAZ point clouds in a browser 3D scene. Check the coordinate system, placement, classification or colors, terrain relation and browser performance. Use a project package for local files that must travel with a project.", intro: "Browser LiDAR viewing helps inspect a point cloud in geographic context; it is not a guarantee of survey accuracy or a replacement for specialist editing software.", cta: { href: "/agent-recipes/lidar-and-3d-models/", label: "Open the LiDAR recipe" }, sections: [["Choose a supported source", "Use a public file URL where browser access permits it, or open a local file for work on your device."], ["Inspect placement and classification", "Confirm the coordinate reference, geographic placement, point colors or classes, and relation to terrain before interpreting the view."], ["Plan for browser limits", "Large files and complex models can exceed browser memory. Use specialist tools for detailed editing, survey validation or demanding analysis."]] },
  { slug: "ai-story-map-generator", title: "Create an interactive story map with AI", description: "Use an AI agent to create a GISMap Online interactive map briefing with ordered slides, sources and a shareable presentation link.", eyebrow: "AI briefing workflow", question: "Can AI create an interactive story map?", answer: "An AI agent can create a GISMap Online interactive briefing from supported layers and slides, then return a presentation link. Verify each slide's extent, data and source attribution before sharing; generated narrative still needs review.", intro: "An interactive briefing combines a map with an intentional sequence of geographic slides, useful for explaining a bounded place-based question.", cta: { href: "/agent-recipes/interactive-briefing/", label: "Open the briefing recipe" }, sections: [["Start with a geographic question", "Choose the data layers and the conclusion each slide should support before asking an agent for a briefing."], ["Check every slide", "Open the presentation, confirm each slide frames the intended place or feature, and inspect source links and visible limitations."], ["Share a browser artifact", "The link preserves supported configuration but depends on browser access and referenced public sources; it is not an offline slide deck."]] },
];

/** Where a guide lives: most at /<slug>/, the agent guide at /guides/ai-agents/. */
const guidePath = (guide) => guide.path || `/${guide.slug}/`;

/** The guides by topic, on /guides/ and /examples/. Each guide is in exactly one topic; `more` links related pages. */
export const GUIDE_TOPICS = Object.freeze([
  { id: "ai-guides", title: "AI guides", intro: "Make maps, briefings, dashboards and reports with a chatbot or an AI agent, or connect a model to the app.",
    guides: ["/ai-map-generator/", "/ai-arcgis-map-generator/", "/guides/ai-agents/", "/ai-connection-guide/", "/chatgpt-map-generator/", "/claude-map-generator/", "/ai-gis/", "/ai-dashboard-map-generator/", "/ai-hexagon-map-generator/", "/ai-location-intelligence/", "/ai-story-map-generator/"],
    more: [["/discover/ai/", "How GISMap Online is AI native"], ["/skills/", "Agent skill"], ["/agent-recipes/", "Agent recipes"], ["/examples/ai/", "Worked AI examples"]] },
  { id: "3d-guides", title: "3D guides", intro: "Terrain, tilted views, extruded data, stacked strata and point clouds, in the browser.",
    guides: ["/3d-gis-viewer/", "/online-lidar-viewer/"],
    more: [["/discover/examples/3d-strata/", "3D strata technique"], ["/agent-recipes/3d-extrusion/", "3D extrusion recipe"], ["/agent-recipes/spatial-3d-chart/", "Spatial 3D chart recipe"], ["/agent-recipes/lidar-and-3d-models/", "LiDAR and 3D models recipe"]] },
  { id: "data-guides", title: "Data and viewers", intro: "Open ArcGIS REST services, FeatureServers, MapServers and GeoJSON directly, with no desktop GIS.",
    guides: ["/arcgis-rest-service-viewer/", "/arcgis-feature-service-viewer/", "/arcgis-map-service-viewer/", "/geojson-viewer/"],
    more: [["/examples/data-connections/local-postgis/", "Connect a local PostGIS database"], ["/examples/#catalog", "Public data catalog"]] },
  { id: "share-guides", title: "Make and share maps", intro: "Interactive and animated maps, made online and shared as a link, QR code or embed.",
    guides: ["/online-gis/", "/interactive-map-maker/", "/animated-map-maker/", "/share-embed-gis-map/"],
    more: [["/discover/save-share/", "Save and share a project"], ["/discover/embed/", "Embed a map in a website"]] },
]);

/** Guide topic blocks: a heading per topic (at `level`), its intro and related links, and its guide cards. */
function guideTopicsHtml(level = 2) {
  const byPath = new Map(GUIDES.map((guide) => [guidePath(guide), guide]));
  return GUIDE_TOPICS.map((topic) => `<div class="guide-topic" id="${topic.id}"><h${level}>${esc(topic.title)}</h${level}><p class="section-lede">${esc(topic.intro)} <span class="guide-topic__more">Also: ${topic.more.map(([href, label]) => `<a href="${href}">${esc(label)}</a>`).join(" · ")}</span></p><div class="grid">${topic.guides.map((path) => byPath.get(path)).map((guide) => `<article class="card"><div class="eyebrow">${esc(topic.title.replace(/ guides$/, ""))} guide</div><h3>${esc(guide.title)}</h3><p>${esc(guide.description)}</p><a href="${guidePath(guide)}">Read guide</a></article>`).join("")}</div></div>`).join("");
}
const spanishPage = (slug) => ES_PAGES.find((page) => page.slug === slug);
/** en, es and x-default links for a guide that has a Spanish version. */
const guideAlternates = (slug) => { const es = spanishPage(slug); return es ? [["en", `/${slug}/`], ["es", es.path], ["x-default", `/${slug}/`]] : []; };

/** The English a Spanish page was translated from: a test fails when it changes. */
export function englishGuideHash(slug) {
  const guide = GUIDES.find((entry) => entry.slug === slug);
  return createHash("sha256").update(JSON.stringify({ guide, buyer: BUYER_GUIDES[slug] || null })).digest("hex").slice(0, 12);
}

// Added outside the guide's own text, which its Spanish translation is checked against.
const MCP_GUIDES = new Set(["ai-map-generator", "ai-arcgis-map-generator", "chatgpt-map-generator", "claude-map-generator", "ai-gis", "ai-connection-guide"]);
const mcpCallout = (slug) => MCP_GUIDES.has(slug) ? `<div class="callout"><strong>Connect your AI.</strong> With the <a href="${MCP_SITE}">GISMap Online MCP server</a>, an AI assistant that supports MCP can make, style and check map links with tools. See <a href="${MCP_SITE}#connect">how to connect</a> or <a href="/examples/ai/mcp-earthquakes/">a two-turn example</a>.</div>` : "";

function guidePage(guide, html = guide.html) {
  const item = POPULAR_SERVICES.find((entry) => entry.id === guide.example);
  const guideContent = (html || guide.sections.map(([heading, copy]) => `<h2>${esc(heading)}</h2><p>${esc(copy)}</p>`).join("")) + (guide.slug === "arcgis-feature-service-viewer" ? '<div class="callout"><strong>Create and share with AI.</strong> <a href="/ai-arcgis-map-generator/">Make a styled FeatureServer map from an AI-generated link</a>.</div>' : "") + (guide.slug === "ai-agents" ? '<p><a href="/ai-arcgis-map-generator/">Step-by-step: create and share an ArcGIS FeatureServer map with AI</a>.</p><h2>Write a location report</h2><p>Ask an agent to report on a place and it can return a link that opens the map and offers a PDF Location Intelligence Report in fixed sections. The agent writes the summary, inferences (with the layers they rest on and a confidence) and context. Your browser adds the data at the place, the sources and a full-page map that links back. Try <a href="/agent-recipes/location-report/">the central Oxnard example</a>, or read <a href="/skills/gismap/references/location-report.md">the sections and rules</a>.</p><h2>What can AI agents create with GISMap Online?</h2><p>Maps, briefings, guided tours, field task packages, 3D maps, themed maps and location reports: see the <a href="/agent-recipes/">agent recipes</a> (also as <a href="/api/agent-recipes/index.json">JSON</a>), each with its interface, a checked example and its limits.</p>' : "");
  const body = `<main><section class="hero"><div class="wrap"><div class="eyebrow">${esc(guide.eyebrow)}</div><h1>${esc(guide.title)}</h1>${guide.question ? `<h2>${esc(guide.question)}</h2><p>${esc(guide.answer)}</p>` : ""}${spanishPage(guide.slug) ? `<p><a href="${spanishPage(guide.slug).path}" hreflang="es" lang="es">Leer en español</a></p>` : ""}<p class="lede">${esc(guide.intro)}</p><div class="actions"><a class="button" href="${guide.cta ? esc(guide.cta.href) : item ? appLink(item) : "/"}">${guide.cta ? esc(guide.cta.label) : item ? `Try ${esc(item.title)}` : "Open GISMap Online"}</a><a class="button button--secondary" href="/examples/">Browse examples</a></div></div></section><section><div class="wrap prose">${buyerIntroduction(guide.slug)}${mcpCallout(guide.slug)}${guideContent}${buyerQuestions(guide.slug)}<div class="callout"><strong>Data and AI privacy.</strong> Local file import runs in your browser. Remote services and basemaps are requested from their publishers. Exporting or sharing transfers the content you choose; using a configured AI provider can send your question and relevant map context to that provider. Review the <a href="/ai-connection-guide/">AI connection guide</a> before using sensitive data.</div><h2>Continue exploring</h2><p>Use the <a href="/examples/">public GIS examples catalog</a> to open a working dataset, or return to the <a href="/">GISMap Online viewer</a> to add your own source.</p></div></section></main>`;
  return shell({ title: guide.title, description: guide.description, path: guidePath(guide), breadcrumbs: [{ name: "Guides", path: "/guides/" }, { name: guide.title, path: guidePath(guide) }], body, structuredData: guide.slug === "ai-agents" ? SOFTWARE_APPLICATION : null, alternates: guideAlternates(guide.slug) });
}

/** A related link from a Spanish page: its Spanish version when there is one, else the English page, marked as such. */
/** A link into the application, opened in Spanish; other links are unchanged. */
export function spanishAppHref(href) {
  const url = new URL(href, "https://gismap.online/");
  if (url.origin !== "https://gismap.online" || url.pathname !== "/") return href;
  url.searchParams.set("lang", "es");
  return /^https?:/.test(href) ? url.href : `${url.pathname}${url.search}${url.hash}`;
}

function spanishRelated([href, label]) {
  const slug = href.match(/^\/([\w-]+)\/$/)?.[1];
  const es = slug && spanishPage(slug);
  return es ? [es.path, label] : [href, `${label} ${ES_UI.inEnglish}`];
}

function spanishGuidePage(page) {
  const guide = GUIDES.find((entry) => entry.slug === page.slug);
  const item = POPULAR_SERVICES.find((entry) => entry.id === guide.example);
  const ctaHref = guide.cta ? guide.cta.href : item ? appLink(item) : "/";
  const sections = page.sections.map(([heading, copy]) => `<h2>${esc(heading)}</h2><p>${esc(copy)}</p>`).join("");
  const fit = page.fit ? `<h2>${ES_UI.fitHeading}</h2><p>${esc(page.fit)}</p>${page.steps ? `<h2>${ES_UI.stepsHeading}</h2><ol>${page.steps.map((step) => `<li>${esc(step)}</li>`).join("")}</ol>` : ""}` : "";
  const questions = page.faqs ? `<h2>${ES_UI.alternativeHeading}</h2><p>${esc(page.alternative)}</p><h2>${ES_UI.faqHeading}</h2>${page.faqs.map(([question, answer]) => `<h3>${esc(question)}</h3><p>${esc(answer)}</p>`).join("")}<h2>${ES_UI.relatedHeading}</h2>${relatedLinks(page.related.map(spanishRelated))}` : "";
  const body = `<main><section class="hero"><div class="wrap"><div class="eyebrow">${esc(page.eyebrow)}</div><h1>${esc(page.title)}</h1><h2>${esc(page.question)}</h2><p>${esc(page.answer)}</p><p><a href="/${page.slug}/" hreflang="en" lang="en">${ES_UI.english}</a></p><p class="lede">${esc(page.intro)}</p><div class="actions"><a class="button" href="${esc(spanishAppHref(ctaHref))}">${esc(page.ctaLabel)}</a><a class="button button--secondary" href="/examples/">${ES_UI.examples}</a></div></div></section><section><div class="wrap prose"><div class="callout">${ES_UI.appLanguage}</div>${fit}${sections}${questions}<div class="callout">${ES_UI.privacy}</div><h2>${ES_UI.continueHeading}</h2><p>${ES_UI.continueText}</p></div></section></main>`;
  return shell({ title: page.title, description: page.description, path: page.path, ui: ES_UI, breadcrumbs: [{ name: ES_UI.hub, path: "/es/" }, { name: page.title, path: page.path }], body, alternates: guideAlternates(page.slug) });
}

function spanishHub() {
  const cards = ES_PAGES.map((page) => `<article class="card"><div class="eyebrow">${esc(page.eyebrow)}</div><h3>${esc(page.title)}</h3><p>${esc(page.description)}</p><a href="${page.path}">${ES_UI.hubRead}</a></article>`).join("");
  const body = `<main><section class="hero"><div class="wrap"><div class="eyebrow">GISMap Online</div><h1>${ES_UI.hubTitle}</h1><p><a href="/guides/" hreflang="en" lang="en">${ES_UI.english}</a></p><p class="lede">${ES_UI.hubLede}</p><div class="actions"><a class="button" href="/?lang=es">${ES_UI.openApp}</a><a class="button button--secondary" href="/examples/">${ES_UI.examples}</a></div></div></section><section><div class="wrap"><h2>${ES_UI.hubHeading}</h2><div class="grid">${cards}</div></div></section></main>`;
  return shell({ title: ES_UI.hubTitle, description: ES_UI.hubDescription, path: "/es/", ui: ES_UI, body });
}

function guidesIndex() {
  const body = `<main><section class="hero"><div class="wrap"><div class="eyebrow">GIS viewer guides</div><h1>Open spatial data without desktop GIS.</h1><p class="lede">Learn how to open ArcGIS REST services, FeatureServers, MapServers, GeoJSON, and 3D geographic data directly in a modern browser.</p><p><a href="/es/" hreflang="es" lang="es">Guías en español</a></p><div class="actions"><a class="button" href="/">Open GISMap Online</a><a class="button button--secondary" href="/examples/">Try public datasets</a><a class="button button--secondary" href="${YOUTUBE}">Watch on YouTube</a></div><nav class="jump-links" aria-label="Guide topics">${GUIDE_TOPICS.map((topic) => `<a href="#${topic.id}">${esc(topic.title)}</a>`).join("")}</nav></div></section><section><div class="wrap">${guideTopicsHtml(2)}</div></section></main>`;
  return shell({ title: "GIS viewer guides", description: "Practical guides for viewing ArcGIS REST services, FeatureServers, MapServers, GeoJSON, and 3D GIS data in a browser.", path: "/guides/", breadcrumbs: [{ name: "Guides", path: "/guides/" }], body });
}


const INTERFACE_LABELS = { "declarative-url": "Declarative URL", "standalone-js": "Standalone JavaScript", "in-browser-api": "In-browser API", "external-adapter": "Outside GISMap Online" };
const STATUS_NOTE = { available: "Available", experimental: "Experimental", planned: "Planned" };
export const agentRecipePath = (recipe) => `/agent-recipes/${recipe.id}/`;

/** One page per recipe: readable without running the map application. */
function agentRecipePage(recipe) {
  const list = (items) => `<ul>${items.map((item) => `<li>${esc(item)}</li>`).join("")}</ul>`;
  const inputs = (items) => items.map((item) => `<li><code>${esc(item.name)}</code>: ${esc(item.description)}</li>`).join("");
  const steps = recipe.steps.map((step) => `<li><strong>${esc(step.stage)}</strong>: ${esc(step.action)} <small>(${step.interfaces.map((id) => INTERFACE_LABELS[id]).join(", ")}${step.references?.length ? `; ${step.references.map((ref) => `<code>${esc(ref)}</code>`).join(", ")}` : ""})</small></li>`).join("");
  const outputs = recipe.outputs.map((item) => `<li>${esc(item.format)} · ${INTERFACE_LABELS[item.interface]}${item.interactive ? "" : " · static"}${item.notes ? `. ${esc(item.notes)}` : ""}</li>`).join("");
  const examples = recipe.examples.map((item) => `<article class="card"><div class="eyebrow">Example · ${esc(item.status)}${item.checkedOn ? ` · checked ${esc(item.checkedOn)}` : ""}</div><h3>${esc(item.title)}</h3><p><strong>Prompt:</strong> “${esc(item.prompt)}”</p><p><strong>Data:</strong> ${item.dataset.map((source) => `<a href="${esc(source.url)}">${esc(source.label)}</a>`).join(", ")}</p>${item.url ? `<p><a class="button" href="${esc(item.url)}">Open the result</a>${item.page ? ` <a class="button button--secondary" href="${esc(item.page)}">Worked example</a>` : ""}</p>` : item.page ? `<p><a href="${esc(item.page)}">Reference</a></p>` : ""}${item.spec ? `<details><summary>map-v1 JSON</summary><pre><code class="language-json">${esc(JSON.stringify(item.spec, null, 2))}</code></pre></details>` : ""}<p><strong>What was checked:</strong></p>${list(item.checks)}</article>`).join("");
  const body = `<main><section class="hero"><div class="wrap"><div class="eyebrow">Agent recipe · ${esc(STATUS_NOTE[recipe.status])} · tested on ${esc(recipe.lastTestedVersion)}</div><h1>${esc(recipe.title)}</h1><h2>${esc(recipe.question)}</h2><p class="lede">${esc(recipe.answer)}</p><div class="actions"><a class="button" href="/api/agent-recipes/${esc(recipe.id)}.json">Machine-readable recipe</a><a class="button button--secondary" href="/agent-recipes/">All recipes</a></div></div></section><section><div class="wrap prose"><h2>Ask for it like this</h2>${list(recipe.triggers.map((text) => `“${text}”`))}<h2>Inputs</h2><p>Accepts: ${esc(recipe.inputTypes.join(", "))}. Engines: ${esc(recipe.engines.join(", "))}.</p><ul>${inputs(recipe.inputs.required)}</ul>${recipe.inputs.optional.length ? `<p>Optional:</p><ul>${inputs(recipe.inputs.optional)}</ul>` : ""}<h2>Steps</h2><p>Discover → inspect → plan → validate → execute → verify → share. Each step names where it runs; none is a hosted REST endpoint.</p><ol>${steps}</ol><h2>Result</h2><p>${esc(recipe.artifact.structure)}${recipe.artifact.schema ? ` Schema: <a href="${esc(recipe.artifact.schema)}">${esc(recipe.artifact.schema.replace("https://gismap.online", ""))}</a>.` : ""}</p><ul>${outputs}</ul><h2>Verify before reporting success</h2>${list(recipe.verification)}<p>Report <code>prepared</code>, <code>validated</code>, <code>loaded</code>, <code>rendered</code> and <code>verified</code> separately, and <code>partial</code> or <code>failed</code> when they apply. A generated link alone is only prepared.</p><h2>Limitations</h2>${list(recipe.limitations)}<h2>If something goes wrong</h2>${list(recipe.recovery)}</div></section><section><div class="wrap"><h2>Examples</h2><div class="grid">${examples}</div></div></section></main>`;
  const structuredData = { "@type": "HowTo", name: recipe.title, description: recipe.answer, step: recipe.steps.map((step, index) => ({ "@type": "HowToStep", position: index + 1, name: step.stage, text: step.action })) };
  return shell({ title: RECIPE_META[recipe.id].title || recipe.title, description: RECIPE_META[recipe.id].description, path: agentRecipePath(recipe), breadcrumbs: [{ name: "Agent recipes", path: "/agent-recipes/" }, { name: recipe.title, path: agentRecipePath(recipe) }], body, structuredData });
}

function agentRecipesIndex(recipes) {
  const body = `<main><section class="hero"><div class="wrap"><div class="eyebrow">For AI agents</div><h1>What can AI agents create with GISMap Online?</h1><p class="lede">Finished, shareable geographic artifacts: styled maps, slide briefings, guided tours, field task packages, 3D maps and themed maps. Each recipe says which existing interface to use, how to verify the result, and what it cannot do. No account or hosted API is required.</p><div class="actions"><a class="button" href="/api/agent-recipes/index.json">Recipe catalog (JSON)</a><a class="button button--secondary" href="/skills/">Agent skill</a><a class="button button--secondary" href="${MCP_SITE}">MCP server</a></div></div></section><section><div class="wrap"><div class="grid">${recipes.map((recipe) => `<article class="card"><div class="eyebrow">${esc(STATUS_NOTE[recipe.status])}</div><h3>${esc(recipe.title)}</h3><p>${esc(recipe.question)}</p><div class="card__links"><a href="${agentRecipePath(recipe)}">Read the recipe</a><a href="/api/agent-recipes/${esc(recipe.id)}.json">JSON</a></div></article>`).join("")}</div><p>Every recipe follows <a href="/schemas/agent-recipe-v1.schema.json">agent-recipe-v1</a>. See also <a href="/llms.txt">llms.txt</a> and <a href="/guides/ai-agents/">Making maps with an AI agent</a>.</p></div></section></main>`;
  return shell({ title: "What can AI agents create with GISMap Online?", description: "Agent recipes for interactive maps, briefings, guided tours, field tasks, 3D extrusion and themed maps, with exact interfaces, verification and limitations.", path: "/agent-recipes/", breadcrumbs: [{ name: "Agent recipes", path: "/agent-recipes/" }], body });
}

/** The recipe catalog, one JSON document per recipe, and their pages. */
async function agentRecipeOutputs(readText, workflowLinks) {
  const links = agentRecipeLinks({ phillyLink: (await readText("examples/ai/philadelphia-police-divisions/link.txt")).trim(), ballparksLink: workflowLinks["classic-ballparks/link.txt"], openingDayLink: workflowLinks["opening-day-wayfinding/assignment.txt"] });
  const recipes = agentRecipes(links);
  const outputs = { "agent-recipes/index.html": agentRecipesIndex(recipes) };
  outputs["api/agent-recipes/index.json"] = `${JSON.stringify({ $schema: AGENT_RECIPE_SCHEMA, description: "GISMap Online agent recipes. Each step names its interface: declarative URL, standalone JavaScript, in-browser API (globalThis.gisMapOnline) or an outside tool. None is a hosted REST endpoint.", promptExamples: PROMPT_EXAMPLES.map(({ slug, title, prompt, link, status, checked }) => ({ title, prompt, link, status, checked, page: `https://gismap.online${promptExamplePath({ slug })}`, screenshot: `https://gismap.online${promptExamplePath({ slug })}screenshot.png` })), lifecycle: ["discover", "inspect", "plan", "validate", "execute", "verify", "share"], resultStatuses: recipes[0].resultStatuses, recipes: recipes.map((recipe) => ({ id: recipe.id, title: recipe.title, status: recipe.status, question: recipe.question, triggers: recipe.triggers, artifact: recipe.artifact.type, engines: recipe.engines, lastTestedVersion: recipe.lastTestedVersion, url: `https://gismap.online/api/agent-recipes/${recipe.id}.json`, page: `https://gismap.online${agentRecipePath(recipe)}` })) }, null, 2)}\n`;
  for (const recipe of recipes) {
    outputs[`api/agent-recipes/${recipe.id}.json`] = `${JSON.stringify(recipe, null, 2)}\n`;
    outputs[`${agentRecipePath(recipe).slice(1)}index.html`] = agentRecipePage(recipe);
  }
  return { outputs, recipes };
}

/** All generated files. `readText(path)` returns a repository file's text. */
export async function buildSiteOutputs({ readText: readRepositoryText }) {
  const outputs = new Map();
  STYLESHEET = stylesheetLink(await readRepositoryText("css/content.css"));
  // Everything below reads the contracts as generated, so they cannot lag a build behind.
  const readText = async (path) => CONTRACT_FILES[path] ? CONTRACT_FILES[path](await readRepositoryText(path)) : readRepositoryText(path);
  for (const path of Object.keys(CONTRACT_FILES)) outputs.set(path, await readText(path));
  outputs.set("api/manifest.json", JSON.stringify(buildManifest(), null, 2) + "\n");
  outputs.set("schemas/application-state-v1.schema.json", JSON.stringify(PUBLIC_STATE_SCHEMA, null, 2) + "\n");
  outputs.set("examples/index.html", examplesIndex());
  for (const item of POPULAR_SERVICES.filter((entry) => entry.featured)) outputs.set(`examples/${item.slug}/index.html`, examplePage(item));
  outputs.set("guides/index.html", guidesIndex());
  for (const page of POLICY_PAGES) outputs.set(`${page.path.slice(1)}index.html`, shell({ title: page.title, description: page.description, path: page.path, breadcrumbs: [{ name: page.title, path: page.path }], body: policyBody(page) }));
  outputs.set(".well-known/security.txt", securityTxt());
  outputs.set("philosophy/index.html", shell({ title: PHILOSOPHY_PAGE.title, description: PHILOSOPHY_PAGE.description, path: PHILOSOPHY_PAGE.path, breadcrumbs: [{ name: PHILOSOPHY_PAGE.name, path: PHILOSOPHY_PAGE.path }], body: policyBody(PHILOSOPHY_PAGE) }));
  outputs.set("gismap-si/index.html", shell({ title: SI_BETA_PAGE.title, description: SI_BETA_PAGE.description, path: SI_BETA_PAGE.path, breadcrumbs: [{ name: SI_BETA_PAGE.name, path: SI_BETA_PAGE.path }], body: `${siBetaBody()}<script type="module" src="${SI_BETA_PAGE.script}"></script>` }));
  outputs.set("es/index.html", spanishHub());
  for (const page of ES_PAGES) outputs.set(`${page.path.slice(1)}index.html`, spanishGuidePage(page));
  const capabilities = JSON.parse(await readText("api/capabilities.json"));
  const agentHtml = renderGuideHtml(agentGuide({ errorCodes: capabilities.errorCodes }));
  for (const guide of GUIDES) outputs.set(`${guidePath(guide).slice(1)}index.html`, guidePage(guide, guide.slug === "ai-agents" ? agentHtml : guide.html));
  const aiLinks = await aiExampleLinks(readText);
  const workflowLinks = await workflowExampleLinks(readText);
  for (const example of WORKFLOW_EXAMPLES) outputs.set(`${workflowExamplePath(example).slice(1)}index.html`, workflowExamplePage(example, workflowLinks));
  const { outputs: recipeOutputs, recipes } = await agentRecipeOutputs(readText, workflowLinks);
  for (const [path, contents] of Object.entries(recipeOutputs)) outputs.set(path, contents);
  outputs.set("examples/ai/index.html", aiExamplesIndex());
  outputs.set("examples/ai/california-fire-refinement/index.html", fireExamplePage());
  for (const [name, spec] of Object.entries({ base: FIRE_BASE, year: FIRE_YEAR, acreage: FIRE_ACRES })) outputs.set(`examples/ai/california-fire-refinement/${name}.json`, JSON.stringify(spec, null, 2) + "\n");
  for (const example of AI_EXAMPLES) outputs.set(`${aiExamplePath(example).slice(1)}index.html`, aiExamplePage(example, aiLinks[example.slug]));
  for (const example of PROMPT_EXAMPLES) outputs.set(`${promptExamplePath(example).slice(1)}index.html`, promptExamplePage(example));
  const examples = {
    items: [
      ...AI_EXAMPLES.map((example) => ({ title: example.title, url: `https://gismap.online${aiExamplePath(example)}`, summary: example.description })),
      ...WORKFLOW_EXAMPLES.map((example) => ({ title: example.title, url: `https://gismap.online${workflowExamplePath(example)}`, summary: example.description })),
      ...PROMPT_EXAMPLES.map((example) => ({ title: example.title, url: `https://gismap.online${promptExamplePath(example)}`, summary: `Prompt: "${example.prompt}" Status reached: ${example.status}.` })),
    ],
    markdown: `${aiExamplesMarkdown(aiLinks)}\n\n${workflowExamplesMarkdown(workflowLinks)}`,
  };
  for (const [path, contents] of Object.entries(await buildAgentOutputs({ readText, examples }))) outputs.set(path, contents);
  const discoverPaths = ["/discover/", "/discover/examples/3d-strata/", "/discover/engines/", "/discover/learn/", "/discover/ai/", "/discover/ai/publish-with-gismap-si/", "/discover/data/", "/discover/demos/", "/discover/embed/", "/discover/save-share/", "/discover/about/", "/discover/get-involved/"];
  const urls = ["/", ...discoverPaths, "/examples/", "/examples/data-connections/local-postgis/", "/guides/", ...PROMPT_EXAMPLES.map(promptExamplePath), ...POPULAR_SERVICES.filter((item) => item.featured).map((item) => `/examples/${item.slug}/`), ...GUIDES.map(guidePath), "/es/", ...ES_PAGES.map((page) => page.path), "/examples/ai/", ...AI_EXAMPLES.map(aiExamplePath), "/examples/ai/california-fire-refinement/", ...WORKFLOW_EXAMPLES.map(workflowExamplePath), "/agent-recipes/", ...recipes.map(agentRecipePath), "/skills/", "/api/explorer/", "/field/", ...POLICY_PAGES.map((page) => page.path), PHILOSOPHY_PAGE.path, SI_BETA_PAGE.path, "/llms.txt", "/llms-full.txt", "/api/catalog.json"];
  const dates = await sitemapDates(urls, outputs, readText);
  outputs.set("scripts/sitemap-lastmod.json", `${JSON.stringify(dates, null, 2)}\n`);
  outputs.set("sitemap.xml", `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.map((path) => `  <url><loc>https://gismap.online${path}</loc><lastmod>${dates[path].lastmod}</lastmod></url>`).join("\n")}\n</urlset>\n`);
  return outputs;
}
