// The beginner course: a primer on the basics, then seven levels that take a
// student with no GIS knowledge to a shared dashboard. Every level builds on one
// running project (live USGS earthquakes) so each lesson adds to the last.
// Each page is a GUIDES entry (scripts/site-outputs.mjs), so it gets the site's
// header, footer, sitemap entry and a card under /guides/.

/** The running dataset: USGS earthquakes of magnitude 4.5 and above, past 30 days. A few hundred points, a date field and a magnitude field. */
export const COURSE_QUAKES = "https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/4.5_month.geojson";
/** A second service for Level 1: an ArcGIS FeatureServer of country outlines. */
export const COURSE_COUNTRIES = "https://services.arcgis.com/P3ePLMYs2RVChkJx/arcgis/rest/services/World_Countries_(Generalized)/FeatureServer/0";

const ROOT = "/guides/course/";
const path = (slug) => `${ROOT}${slug}/`;

/** The lessons in order: slug, short name, what it makes. */
export const COURSE_LESSONS = Object.freeze([
  { slug: "basics", level: "Start here", name: "The basics", makes: "What GIS is, what “client side” means, how saving and sharing work, and where to find data." },
  { slug: "level-1", level: "Level 1", name: "Your first map", makes: "Add two live data services, style them, choose a skin, save the project in your browser and as a file, and share it by link and QR code." },
  { slug: "level-1b", level: "Level 1b", name: "Print and share", makes: "Turn the map into a printed page (report, poster or field sheet) with a title, legend, scale bar, north arrow and a QR code back to the live map, and share it as a PDF, picture or embed." },
  { slug: "level-2", level: "Level 2", name: "A guided tour", makes: "Turn the map into a tour that flies between earthquake hot spots, with a story at each stop." },
  { slug: "level-3", level: "Level 3", name: "A cinematic map", makes: "Play a month of earthquakes in time order, save a Clip and export a movie." },
  { slug: "level-4", level: "Level 4", name: "A briefing", makes: "Build slides beside the live map, add your movie clip, and present it." },
  { slug: "level-5", level: "Level 5", name: "A chart", makes: "Add charts that are linked to the map: click a bar and the map filters." },
  { slug: "level-6", level: "Level 6", name: "An AI chatbot", makes: "Connect an AI model, on your own computer or online, and ask questions about your map." },
  { slug: "level-7", level: "Level 7", name: "A dashboard", makes: "Combine the map, numbers, charts and filters on one screen, then share it to a phone." },
]);

const lessonPath = (lesson) => path(lesson.slug);

/** Previous and next links at the foot of a lesson. */
function lessonNav(slug) {
  const index = COURSE_LESSONS.findIndex((lesson) => lesson.slug === slug);
  const previous = COURSE_LESSONS[index - 1];
  const next = COURSE_LESSONS[index + 1];
  const links = [
    previous ? `<a class="button button--secondary" href="${lessonPath(previous)}">← ${previous.level}: ${previous.name}</a>` : `<a class="button button--secondary" href="${ROOT}">← Course home</a>`,
    next ? `<a class="button" href="${lessonPath(next)}">${next.level}: ${next.name} →</a>` : `<a class="button" href="${ROOT}#graduate">You finished: what next →</a>`,
  ];
  return `<nav class="actions" aria-label="Course lessons">${links.join("")}</nav><p><a href="${ROOT}">All lessons in the course</a></p>`;
}

/** The box at the top of a lesson: the goal, time, what you need and what you will learn. */
function lessonCard({ goal, time, need, learn }) {
  return `<div class="callout"><strong>Goal.</strong> ${goal}</div><div class="facts"><div class="fact"><strong>Time</strong>${time}</div><div class="fact"><strong>You need</strong>${need}</div><div class="fact"><strong>Part of</strong><a href="${ROOT}">Zero to dashboard course</a></div></div><h2>What you will learn</h2><ul>${learn.map((item) => `<li>${item}</li>`).join("")}</ul>`;
}

/** Questions with their answers folded away, so students can test themselves. */
function checkYourself(questions) {
  return `<h2>Check yourself</h2><p>Answer each question in your head, then open it to compare.</p>${questions.map(([question, answer]) => `<details><summary>${question}</summary><p>${answer}</p></details>`).join("")}`;
}

function tryThis(text) {
  return `<div class="callout"><strong>Try this.</strong> ${text}</div>`;
}

function table(head, rows) {
  return `<div class="table-wrap"><table><thead><tr>${head.map((cell) => `<th>${cell}</th>`).join("")}</tr></thead><tbody>${rows.map((row) => `<tr>${row.map((cell) => `<td>${cell}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`;
}

const quakesCode = `<pre class="endpoint"><code>${COURSE_QUAKES}</code></pre>`;
const countriesCode = `<pre class="endpoint"><code>${COURSE_COUNTRIES.replaceAll("&", "&amp;")}</code></pre>`;

// ─── Course home ────────────────────────────────────────────────────────────

const homeHtml = `<div class="callout"><strong>Who this is for.</strong> Students, teachers and anyone who has never made a map with data. You need no GIS knowledge, no account and nothing to install: only a web browser. Each lesson takes 20 to 60 minutes.</div>
<h2>How the course works</h2>
<p>You build one project from start to finish: a map of the world’s earthquakes from the past month, read live from the U.S. Geological Survey (USGS). Each level adds something to the same project, so by the end you have a map, a tour, a movie, a slide presentation, charts, an AI helper and a dashboard, all made from the same data.</p>
<p>Every lesson has the same parts: a <strong>goal</strong>, <strong>numbered steps</strong> to follow in the app, <strong>Save and share</strong> (because each thing you make is kept and sent a little differently), and <strong>Check yourself</strong> questions with hidden answers.</p>
<p>Keep the app and the lesson side by side: open <a href="/">GISMap Online</a> in one browser tab or window and the lesson in another.</p>
<h2>The lessons</h2>
${table(["Lesson", "What you make", "Time"], COURSE_LESSONS.map((lesson, index) => [`<a href="${lessonPath(lesson)}"><strong>${lesson.level}: ${lesson.name}</strong></a>`, lesson.makes, ["30 min", "45–60 min", "30 min", "30 min", "30 min", "40 min", "30 min", "30–45 min", "40 min"][index]]))}
<h2>Level 0 to Level 1: the foundation</h2>
<p><a href="${path("basics")}">The basics</a> and <a href="${path("level-1")}">Level 1</a> are the foundation of everything else. Take them in order. After Level 1 you can already make, keep and share a real interactive map; <a href="${path("level-1b")}">Level 1b</a> turns it into a printed page and the other ways to hand it on.</p>
<h2>Levels 2 to 7: ways to tell the story</h2>
<p>Each later level shows a different way to present the same map. They are written in order, because the briefing in Level 4 uses the movie from Level 3, but each one starts by making sure your project is ready, so you can also jump to the one you need.</p>
<h2>For teachers</h2>
<ul><li>No sign-up means no class accounts to manage. The site sets no cookies and shows no ads, and students’ maps stay in their own browsers until they save a file or share a link (see <a href="${path("basics")}#client-side">what client side means</a>). Map data and basemaps are requested from their publishers, which see the request like any website does. Read the <a href="/privacy/">privacy policy</a> for the details your school may need.</li><li>Shared school computers: remind students that a browser save stays on that computer. Ask them to <strong>download the project file</strong> at the end of every session and keep it in their school drive.</li><li>Hand-ins: a share link pasted into your class system is the simplest way to collect work. For work that uses files from the student’s computer, collect the <code>.gisx</code> package instead.</li><li>Level 6 needs either a computer where you can install software (for a local AI model) or an AI provider account with an API key. Decide which before the lesson; it is fine to demonstrate it on one screen.</li></ul>
<h2 id="graduate">After the course</h2>
<p>When you have finished Level 7, try the whole path again with data you care about: your city’s open-data portal, a spreadsheet of places from a club or class, or one of the <a href="/examples/#catalog">public datasets in the catalog</a>. Then go further with the <a href="/guides/">guides by topic</a>, the <a href="/examples/">examples</a> and the videos on <a href="https://www.youtube.com/@GISMapOnline">YouTube</a>.</p>`;

// ─── The basics ─────────────────────────────────────────────────────────────

const basicsHtml = `${lessonCard({
  goal: "Understand the ideas behind everything else in the course before you open the app.",
  time: "About 30 minutes of reading. No app needed yet.",
  need: "Nothing.",
  learn: ["What GIS, layers, features, attributes and basemaps are", "What “client side” means, and why it matters for your work and your privacy", "Where your work is kept: a tab, your browser, a file or a link", "Which file formats GISMap Online saves, and which data formats it can open", "How links, QR codes and files are used to share", "Where to find data to map"],
})}
<h2 id="gis">1. What is GIS?</h2>
<p><strong>GIS</strong> stands for <em>geographic information system</em>: software that shows data on a map so you can see <em>where</em> things are and find patterns. A weather map, a bus tracker and a map of the cafés near you are all made with GIS ideas.</p>
<p>A few words you will see in every lesson:</p>
${table(["Word", "What it means", "Example in this course"], [
  ["<strong>Layer</strong>", "One set of data drawn on the map. Maps stack layers like sheets of tracing paper.", "Earthquakes is one layer; country outlines is another."],
  ["<strong>Feature</strong>", "One thing in a layer: a point, a line or an area (also called a polygon).", "One earthquake is one point feature."],
  ["<strong>Attribute</strong> (or <strong>field</strong>)", "A piece of information stored with each feature, like a column in a spreadsheet.", "<code>mag</code> (magnitude), <code>place</code>, <code>time</code>."],
  ["<strong>Basemap</strong>", "The background map under your data: streets, satellite imagery or a plain style.", "Liberty, Positron, Dark, USGS Aerial Imagery."],
  ["<strong>Style</strong> (or <strong>symbology</strong>)", "How features are drawn: colour, size and shape, often based on an attribute.", "Bigger, redder dots for stronger earthquakes."],
  ["<strong>Coordinates</strong>", "Numbers that give a place on Earth: <em>longitude</em> (east–west) and <em>latitude</em> (north–south).", "Tokyo is about 139.7 E, 35.7 N."],
  ["<strong>Data service</strong>", "A web address that sends map data when the app asks for it, so the data is always current.", "The USGS earthquake feed updates every few minutes."],
])}
<h2 id="client-side">2. What does “client side” mean?</h2>
<p>When you use a website, two computers are involved:</p>
<ul><li>The <strong>server</strong> is a computer somewhere on the internet that sends you the website.</li><li>The <strong>client</strong> is <em>your</em> computer, tablet or phone, running your browser.</li></ul>
<p>Most online map tools do the work on their server: you upload your data to them, they keep it in your account, and they send you back a picture of the map. GISMap Online works the other way round. It is <strong>client side</strong>: the server only sends the app itself, once, and then <strong>all the map-making happens inside your browser</strong>.</p>
<p>Think of it like a recipe. A server-side tool is a restaurant: you hand over your ingredients and they cook. GISMap Online hands you the recipe and the kitchen tools, and you cook at home. Your ingredients never leave your house.</p>
<p>What that means for you:</p>
<ul><li><strong>No account.</strong> There is nothing to sign up for, because there is nowhere on a GISMap Online server for your work to go.</li><li><strong>Your files stay with you.</strong> When you open a spreadsheet or map file from your computer, it is read by your browser. It is not uploaded.</li><li><strong>Web data comes straight from its publisher.</strong> When you add the USGS earthquake service, your browser asks USGS for the data directly.</li><li><strong>You are in charge of saving.</strong> Because there is no account, nobody else keeps a copy of your work. Until you save it, a project exists only in its browser tab. The next section shows where it can live.</li></ul>
<h2 id="where-work-lives">3. Where does my work live?</h2>
<p>Your project can be in four places. Learn these and you will never lose work.</p>
${table(["Where", "How long it lasts", "Who can open it", "How"], [
  ["<strong>The open tab</strong>", "Until you close or reload the tab. The last 5 maps are also kept under <strong>Recent sessions</strong>", "Only you, in this browser", "Automatic while you work"],
  ["<strong>Your browser</strong> (a “local” save)", "Until the browser’s site data is cleared", "Only you, in this browser, on this device", "<strong>Project → Save project</strong>, then <strong>Save locally</strong>"],
  ["<strong>A file</strong>", "As long as you keep the file", "Anyone you give the file to", "<strong>Project → Download project…</strong>"],
  ["<strong>A link</strong> (and its QR code)", "As long as the data sources stay online", "Anyone who has the link", "<strong>Project → Share map link &amp; QR…</strong>"],
])}
<h3>What “save locally” means</h3>
<p><em>Locally</em> means “on this device”. <strong>Save locally</strong> stores the project inside your web browser’s own storage, on the computer you are using. To open it again, choose <strong>Project → Select project</strong>. But it is <strong>not a backup</strong>:</p>
<ul><li>It is not on your other devices, and not in another browser on the same computer.</li><li>Clearing your browsing data (cookies and site data) deletes it.</li><li>A private or incognito window usually throws it away when you close the window.</li><li>On a shared or school computer, the next person can open it, and it can be wiped overnight.</li></ul>
<p>So: <strong>save locally while you work, and download a file before you stop.</strong></p>
<h3>Saving as a file</h3>
<p><strong>Project → Download project…</strong> saves the whole project as a file in your Downloads folder. A file is yours: copy it to a USB stick, a school drive, Google Drive or OneDrive, or email it. To open it later, drag the file onto the map, or choose <strong>Project → Import project, tour, or Smart Image</strong>.</p>
<h2 id="file-formats">4. Which file formats does GISMap Online save?</h2>
<p>A file’s <strong>format</strong> is the way its contents are arranged, and its <strong>extension</strong> (the letters after the last dot, like <code>.gis</code>) tells your computer which format it is. GISMap Online saves these:</p>
${table(["You want to keep…", "Format", "Notes"], [
  ["A whole project whose data all comes from the web", "<code>.gis</code> project file", "Small. Holds layers, styles, filters, view, bookmarks, drawings, notes, charts, briefing and tour. It <em>points to</em> web data rather than copying it."],
  ["A whole project that uses files from your computer", "<code>.gisx</code> project package", "The same project with your data files packed inside, so it can be bigger. Whoever receives it gets that data too."],
  ["A guided tour, complete", "<code>.gisatlas</code>", "Level 2. Keeps every chapter’s text, images and layers."],
  ["A dashboard", "<code>.gisdashboard</code>", "Level 7."],
  ["A picture of the map that is also the project", "Smart map image <code>.png</code>", "Looks like a normal picture; open it in GISMap Online and the project comes back."],
  ["A printable map or report", "<code>.pdf</code>", "Map PDF, briefing PDF and reports."],
  ["An animation", "<code>.mp4</code> or <code>.webm</code> movie, <code>.png</code> poster", "Level 3."],
  ["The data itself, for other GIS software", "GeoJSON, KML, KMZ or zipped Shapefile", "<strong>Share &amp; export… → Export data</strong>."],
  ["The numbers behind a chart", "<code>.csv</code>", "Level 5. Opens in any spreadsheet app."],
])}
<p>Project files, packages, Smart map images and dashboard files never include passwords, API keys or sign-in tokens.</p>
<h2 id="sharing">5. How do I share my work?</h2>
<h3>Share links</h3>
<p>A <strong>link</strong> (or <strong>URL</strong>) is a web address. Most links point to a page that is stored on a server. A GISMap Online share link is different: <strong>the map is written inside the link itself</strong>, as a long string of text after the <code>#</code>. Nothing is uploaded. When your friend opens it, their browser reads the map’s description out of the link and rebuilds it, fetching the data from the same sources you used.</p>
<ul><li>The link is a <em>snapshot</em>: change your map later and you need to share a new link.</li><li>The data is <em>live</em>: the earthquake layer shows the latest earthquakes each time the link is opened.</li><li>Anyone with the link can open it, so do not put private information in a map you share.</li><li>A link can carry up to 10 web layers with their styles, filters and labels, plus the view, basemap, text boxes and skin. Files from your computer, drawings, notes and charts stay behind; send a <code>.gisx</code> file when those matter.</li></ul>
<h3>QR codes</h3>
<p>A <strong>QR code</strong> (<em>quick response</em> code) is a square pattern of black and white dots that stores text, usually a link. Point a phone camera at it and the phone offers to open the link. GISMap Online turns your share link into a QR code so people can open your map from a poster, a slide, a handout or another screen, without typing anything.</p>
<p>A QR code can hold about 2,800 characters. A map with many layers or detailed styles makes a link too long for a code; share the link itself instead, or simplify the map.</p>
<h3>Files</h3>
<p>Send a <code>.gis</code> or <code>.gisx</code> file when the other person should be able to <em>edit</em> your project, not just view it, or when your project uses files from your computer. Send a PDF or a movie when they only need to <em>look</em>.</p>
${table(["You want to…", "Share"], [
  ["Let a friend open and explore the live map", "A link"],
  ["Let people open it from paper, a poster or a slide", "A QR code"],
  ["Hand in work, or let someone keep editing", "A <code>.gis</code> file (or <code>.gisx</code> if it uses your own files)"],
  ["Print it or attach it to a report", "A PDF"],
  ["Put it on a website", "An embed (see <a href=\"/discover/embed/\">Embed a map</a>)"],
])}
<h2 id="find-data">6. Where do I find data?</h2>
<ul><li><strong>Inside the app.</strong> In the <strong>Layers</strong> panel, choose <strong>Try an example</strong>, or open the <strong>Data</strong> menu and choose <strong>Popular data services</strong>.</li><li><strong>The GISMap Online catalog.</strong> The <a href="/examples/#catalog">example data catalog</a> lists public services by topic (earthquakes, wildfires, weather, census, transport) and opens any of them in one click.</li><li><strong>Science agencies.</strong> The USGS (earthquakes, water, maps), NOAA (weather, oceans) and NASA (fires, satellite imagery) publish live feeds and services.</li><li><strong>Open-data portals.</strong> Many countries, states and cities publish data for free, for example <a href="https://data.gov/">data.gov</a> in the United States and your own city’s “open data” site. ArcGIS Hub sites list thousands of ArcGIS services; look for a <strong>FeatureServer</strong> or <strong>MapServer</strong> address, or a <strong>GeoJSON</strong> download.</li><li><strong>Your own data.</strong> A spreadsheet with a column of latitudes and a column of longitudes is already map data. So is a list of addresses you look up, or points you draw yourself.</li></ul>
<p>Always check who published the data, when it was last updated and what its terms allow, before you rely on it.</p>
<h2 id="data-formats">7. What data formats can I use?</h2>
<p>Data comes either from a <strong>web address</strong> (a service or a file online) or from a <strong>file on your computer</strong>.</p>
<h3>From the web</h3>
${table(["Kind", "What it looks like", "Where in the app"], [
  ["ArcGIS REST service (FeatureServer, MapServer, ImageServer)", "An address ending in <code>/FeatureServer/0</code> or <code>/MapServer</code>", "<strong>Add data</strong> in the Layers panel, or <strong>Data → Add ArcGIS service</strong>"],
  ["GeoJSON and other web files", "An address ending in <code>.geojson</code> or <code>.json</code>", "<strong>Add data</strong> in the Layers panel, or <strong>Data → Add Geo URL</strong>"],
  ["Google Sheet", "A shared Google Sheets link with coordinate columns", "<strong>Data → Add Google Sheet</strong>"],
  ["WMS and WFS (common government map services)", "An address with <code>service=WMS</code> or <code>WFS</code>", "<strong>Data → Specific service types</strong>"],
  ["Vector tiles (MVT) and PMTiles", "Tile addresses or a <code>.pmtiles</code> file online", "<strong>Data → Specific service types</strong>"],
])}
<p>Not sure what you have? <strong>Add data</strong> looks at a link and works out what it is.</p>
<h3>From your computer</h3>
${table(["Format", "Extension", "Tip"], [
  ["GeoJSON", "<code>.geojson</code>, <code>.json</code>", "The most common web map format."],
  ["Spreadsheets and text tables", "<code>.csv</code>, <code>.tsv</code>, <code>.txt</code>, <code>.xlsx</code>, <code>.xls</code>, <code>.xlsm</code>, <code>.ods</code>", "Needs columns of longitude and latitude in decimal degrees. If the app cannot tell which columns they are, it asks you."],
  ["KML and KMZ (Google Earth)", "<code>.kml</code>, <code>.kmz</code>", ""],
  ["Shapefile", "<code>.zip</code>", "A shapefile is several files with the same name. Zip the <code>.shp</code>, <code>.shx</code>, <code>.dbf</code> and <code>.prj</code> together and open the zip."],
  ["GeoPackage", "<code>.gpkg</code>", "The usual format of QGIS. One file can hold several layers, and each one is added to the map. Tables and pictures inside the file are left out."],
  ["GPX", "<code>.gpx</code>", "Tracks, routes and waypoints from a GPS device or a sports app. Each kind is added as its own layer."],
  ["FlatGeobuf, TopoJSON and GML", "<code>.fgb</code>, <code>.topojson</code>, <code>.gml</code>", "Used by web maps and government data services."],
  ["DXF (CAD drawings)", "<code>.dxf</code>", "Drawings do not say where on Earth they are, so the app asks for the coordinate system, such as EPSG:26910. The person who made the drawing can tell you."],
  ["GeoParquet", "<code>.parquet</code>, <code>.geoparquet</code>", "For large datasets."],
  ["LiDAR point clouds", "<code>.las</code>, <code>.laz</code>, <code>.xyz</code>", "3D scans of the ground and buildings."],
  ["3D models", "<code>.glb</code>, <code>.gltf</code>, <code>.obj</code>, <code>.ply</code>", ""],
  ["Photographic captures (Gaussian splats)", "<code>.spz</code>, <code>.sog</code>, <code>.splat</code>, <code>.ksplat</code>, <code>.ply</code>", "They start in the middle of the map. Open <strong>Style</strong> to line them up by clicking matching spots, or to place, turn and size them by hand."],
])}
<p>To add a file, choose <strong>Add data → Choose a file</strong> in the Layers panel (or <strong>Data → Add local spatial file or spreadsheet</strong>), or drag the file onto the map.</p>
${checkYourself([
  ["What is the difference between a layer and a feature?", "A layer is a whole set of data, like all the earthquakes. A feature is one thing in that layer, like one earthquake."],
  ["GISMap Online is “client side”. Where does the map-making happen?", "In your own browser, on your own device. The GISMap Online server only sends the app; your files are not uploaded and there is no account."],
  ["You saved your project locally on a school computer. Is it safe?", "No. A local save lives in that browser on that computer, and can be cleared. Download a project file and keep it somewhere you control."],
  ["When should you send a .gisx file instead of a .gis file?", "When the project uses data files from your computer. The .gisx package carries those files inside it; a .gis file only points to data on the web."],
  ["Your friend opens your share link next week. Will they see this week’s earthquakes or next week’s?", "Next week’s. The link stores how the map is set up; the data is fetched live from USGS when the link is opened."],
  ["What does a QR code hold?", "Text, usually a link. GISMap Online’s QR code holds the same share link, so a phone camera can open the map."],
])}
${lessonNav("basics")}`;

// ─── Level 1 ────────────────────────────────────────────────────────────────

const level1Html = `${lessonCard({
  goal: "Make a real interactive map of this month’s earthquakes from two live data services, give it your own look, save it two ways, and share it with a friend by link and QR code.",
  time: "45 to 60 minutes",
  need: "A browser. A phone with a camera, to test the QR code.",
  learn: ["Find your way around the app", "Add data services by web address", "Inspect, style and filter a layer", "Choose a basemap and an interface skin", "Save locally, download a project file and reopen it", "Share a link and a QR code, and test them"],
})}
<h2>1. Open the app and look around</h2>
<ol><li>Go to <a href="/">gismap.online</a>. The map opens right away.</li><li>Find the main parts of the screen:<ul><li>The <strong>menu bar</strong> at the top: <strong>Project</strong> (save, open, share), <strong>Data</strong> (add data), <strong>Map</strong> (basemap and map engine), <strong>Modes</strong> (tours, briefings, cinematic, skins) and <strong>Tools</strong> (charts, dashboards, AI).</li><li>The <strong>search box</strong>: type a city, address or coordinates to fly there.</li><li>The <strong>Layers</strong> panel on the left: your data layers and the basemap.</li><li>The <strong>map</strong>: drag to move, scroll or pinch to zoom, and use the buttons on the right to zoom, tilt in <strong>3D</strong> and find your location.</li></ul></li><li>You will also see the name <strong>Untitled project</strong>. That is the project you are about to build.</li></ol>
${tryThis("Type your town into the search box and press Enter. Then zoom back out to see the whole world.")}
<h2>2. Add your first data service: earthquakes</h2>
<ol><li>In the Layers panel, choose <strong>Add data</strong>.</li><li>Paste this address, the USGS feed of every earthquake of magnitude 4.5 or more in the past 30 days:${quakesCode}</li><li>In <strong>Layer title</strong>, type <strong>Earthquakes M4.5+ (past 30 days)</strong>. (The suggested title, “4.5 month”, comes from the file’s name.)</li><li>Choose <strong>Add layer</strong>. The earthquakes appear as points around the world.</li></ol>
<p>You did not download anything. The address is a <strong>data service</strong>: every time the map opens, your browser asks USGS for the latest list. Tomorrow the map will show tomorrow’s earthquakes.</p>
<h2>3. Add a second service: country outlines</h2>
<ol><li>Choose <strong>ArcGIS service</strong> (in the Layers panel, or <strong>Data → Add ArcGIS REST service</strong>).</li><li>Paste this FeatureServer address:${countriesCode}</li><li>Choose <strong>Add service</strong>. You now have two layers.</li><li>At world zoom, the countries card may say <strong>Hidden at this zoom</strong>: the publisher set the layer to show only when you zoom in. Zoom in, or choose <strong>Show anyway</strong>.</li><li>If the country shapes cover the earthquakes, slide the countries layer’s <strong>Opacity</strong> down so you can see through them.</li></ol>
<p>Notice the pattern: most earthquakes happen in long lines, along the edges of the Pacific Ocean (the “Ring of Fire”) and across southern Asia. Those are the boundaries of Earth’s tectonic plates.</p>
<h2>4. Explore the data</h2>
<ol><li><strong>Click an earthquake.</strong> A panel shows its <strong>attributes</strong>: <code>mag</code> (magnitude), <code>place</code>, <code>time</code>, <code>tsunami</code> and more.</li><li>On the earthquakes layer card, choose <strong>Table</strong> to see every earthquake as a row, like a spreadsheet. Click a column heading to sort by magnitude. Which was the strongest this month?</li><li>Choose <strong>Zoom</strong> to fit the map to the layer.</li></ol>
<h2>5. Make it readable: style and filter</h2>
<ol><li>On the earthquakes layer card, choose <strong>Style</strong>. The <strong>Style</strong> panel opens.</li><li>Under <strong>What varies</strong>, choose <strong>Color by value</strong>. Set <strong>Style field</strong> to <code>mag</code> and pick a <strong>Palette</strong>. The map changes as you choose. Stronger earthquakes now stand out. (<strong>Size by value</strong> makes stronger earthquakes bigger instead.)</li><li>Open the layer’s <strong>⋯</strong> menu and choose <strong>Filter map</strong>. Pick <code>mag</code>, the <strong>≥</strong> sign, type <code>5.5</code>, and choose <strong>Apply filter</strong>. Only the stronger earthquakes stay on the map, and the layer card says <strong>Filtered</strong>. Choose <strong>Clear filter</strong> to undo it, or keep it: filters travel with your share link.</li><li>Optional: in the same menu, choose <strong>Labels</strong> to write each earthquake’s magnitude next to it.</li></ol>
<h2>6. Choose a basemap</h2>
<p>Under the layer list, open <strong>Basemap</strong> and try a few. A plain basemap such as <strong>Positron (light)</strong> or <strong>Dark</strong> lets your data stand out; <strong>USGS Aerial Imagery</strong> shows the real landscape. Pick the one that makes the earthquakes easiest to read.</p>
<h2>7. Customize the skin</h2>
<p>The <strong>skin</strong> is the look of the app itself: the colours and fonts of its panels and menus. It is separate from your data’s style (step 5) and from the basemap (step 6), and it travels with your project and your share link, so people see your map the way you designed it.</p>
<ol><li>Choose <strong>Modes → Interface Skin…</strong></li><li>Under <strong>Interface skin</strong>, try a few: <strong>Clean Light</strong>, <strong>Midnight</strong>, <strong>Copperplate</strong>, <strong>Connect</strong>… The menus and panels change at once. Your layers, symbols and camera stay as they are.</li><li>Under <strong>Customize skin colors</strong>, change the <strong>Primary</strong>, <strong>Secondary</strong> and <strong>Tertiary</strong> accent colours. <strong>Reset colors</strong> undoes it.</li><li>Under <strong>Customize map colors</strong>, choose <strong>Match basemap to skin</strong> to give the basemap matching colours, then adjust <strong>Land</strong>, <strong>Water</strong>, <strong>Roads</strong>, <strong>Buildings</strong>, <strong>Parks and vegetation</strong> and <strong>Labels</strong>. (The Match Interface Skin basemap needs the MapLibre map engine; if the dialog offers <strong>Switch to MapLibre</strong>, choose it.)</li><li>Choose <strong>Apply</strong>.</li></ol>
${tryThis("Make a skin for a school project: your school colours as the accents, and a basemap with dark water so the earthquakes along the coasts stand out. Check that the map’s labels are still easy to read.")}
<h2>8. Save the project in your browser</h2>
<ol><li>Choose <strong>Project → Save project</strong>.</li><li>Give it a name, such as <strong>Earthquake Watch</strong>, and choose <strong>Save locally</strong>. The name replaces “Untitled project”.</li><li>Test it: reload the page, then choose <strong>Project → Select project</strong> and pick it from the list. Your map comes back.</li></ol>
<p>Remember what <em>locally</em> means: it is saved inside this browser on this device only (see <a href="${path("basics")}#where-work-lives">The basics</a>). Save again after you change layers, styles or the view. To open a different saved project, choose <strong>Project → Select project</strong>.</p>
<h2>9. Save the project as a file</h2>
<ol><li>Choose <strong>Project → Download project…</strong></li><li>The dialog offers three choices. Both your layers come from the web, so choose <strong>Project file (.gis)</strong>. (<strong>Project package (.gisx)</strong> is for projects that use files from your computer; <strong>Smart map image</strong> is a picture that also carries the project.)</li><li>Find the file in your Downloads folder, and copy it somewhere safe: your school drive, a cloud drive or a USB stick.</li><li>Test it: choose <strong>Project → Create project</strong> to start an empty one, then drag your <code>.gis</code> file onto the map (or choose <strong>Project → Import project, tour, or Smart Image</strong>). Earthquake Watch comes back, with its skin.</li></ol>
<h2>10. Share a link</h2>
<ol><li>Set the map the way you want your friend to see it first: the view, the layers that are switched on, any filter.</li><li>Choose <strong>Project → Share map link &amp; QR…</strong>, then <strong>Copy link</strong>. (<strong>Project → Copy share link</strong> does the same in one step.)</li><li>Paste the link into a message, an email or your class page.</li><li>Test it like a stranger would: open the link in a <strong>private</strong> or <strong>incognito</strong> window. If something is missing there, it will be missing for your friend too.</li></ol>
<h2>11. Share a QR code</h2>
<ol><li>In the same <strong>Share map link &amp; QR…</strong> dialog, find the QR code.</li><li>Point your phone camera at the screen. Your phone offers to open a link: tap it, and your map opens on the phone, live.</li><li>Choose <strong>Download image</strong> to save the QR code as a picture card you can print or put on a slide or poster.</li><li>Going the other way: <strong>Project → Open from a photo or QR code…</strong> opens a map from a picture of a GISMap Online QR code.</li></ol>
<h2>Save and share: what you learned</h2>
${table(["You did", "It keeps", "Who can open it"], [
  ["Save locally", "The whole project, in this browser", "You, on this device"],
  ["Download project (.gis)", "The whole project, as a file", "Anyone you give the file to"],
  ["Share link", "The map’s setup: layers, styles, filters, view, basemap, skin", "Anyone who has the link"],
  ["QR code", "The same link, as dots a camera can read", "Anyone who scans it"],
])}
<h2>Troubleshooting</h2>
<ul><li><strong>The layer did not appear.</strong> Check that you pasted the whole address, with no spaces. Use the layer’s <strong>Zoom</strong> button in case you are looking at the wrong part of the world.</li><li><strong>The layer card says “Hidden at this zoom”.</strong> Its publisher limits the zoom levels it shows at. Zoom in, or choose <strong>Show anyway</strong>.</li><li><strong>No QR code appears.</strong> The link is too long for a code (about 2,800 characters). Remove a layer, simplify a style, or share the link instead.</li><li><strong>My saved project disappeared.</strong> The browser’s site data was cleared, or you used a private window, or a different browser. Open your downloaded <code>.gis</code> file.</li></ul>
${checkYourself([
  ["Why does your earthquake map change from day to day, even though you did not edit it?", "The layer is a data service. Each time the map opens, the browser asks USGS for the latest earthquakes."],
  ["What is the difference between the skin, the basemap and a layer’s style?", "The skin is the look of the app’s panels and menus. The basemap is the background map. A layer’s style is how that layer’s features are drawn."],
  ["You want to keep working on Earthquake Watch at home tonight. Which save do you need?", "The downloaded .gis file (or a share link). The local save stays in the browser on the school computer."],
  ["Your share link opens in a private window but a layer is missing. What does that tell you?", "That layer will be missing for everyone you send the link to, usually because it came from a file on your computer. Share a .gisx file instead."],
])}
${lessonNav("level-1")}`;

// ─── Level 1b: print and share ──────────────────────────────────────────────

const level1bHtml = `${lessonCard({
  goal: "Turn Earthquake Watch into a finished page: a printed map with a title, legend, scale bar, north arrow and a QR code that opens the live map, plus a picture you can post and an embed for a web page.",
  time: "30 minutes",
  need: "Your Level 1 project. A printer is optional: a PDF is enough.",
  learn: ["The parts every good printed map has", "How to choose a page layout and size", "How the Print Editor's options change the page", "How to print several places as an atlas", "The difference between a PDF, a Smart Image, a link and an embed"],
})}
<h2>Live map or printed page?</h2>
<p>The map in GISMap Online is <strong>live</strong>: you can zoom, click and filter it, and its data updates. A printed page is a <strong>snapshot</strong>: it shows what the map looked like at one moment, and it never changes. Paper is still the best choice for a classroom wall, a report you hand in, a field trip or a poster session. GISMap Online gives you both at once: the QR code printed on the page opens the live map.</p>
<h2>The parts of a printed map</h2>
<p>Map makers check every printed map for the same parts. Look for them in the pages you make:</p>
${table(["Part", "What it tells the reader"], [
  ["<strong>Title</strong>", "What the map is about."],
  ["<strong>Subtitle</strong> or date", "When the data is from. A map of live data must say when it was made."],
  ["<strong>Legend</strong> (or layer key)", "What the colours and symbols mean."],
  ["<strong>Scale bar</strong>", "How distances on the page compare with real distances."],
  ["<strong>North arrow</strong>", "Which way is north, especially when the map is turned."],
  ["<strong>Source</strong> (attribution)", "Who published the data and the basemap."],
])}
<h2>1. Get the map ready</h2>
<ol><li>Open Earthquake Watch (<strong>Project → Select project</strong>, or drop your <code>.gis</code> file on the map).</li><li>Set the map exactly as the page should show it: the view, the layers that are on, the style and any filter. The page shows what the map shows.</li><li>Check the project has a name: the Print Editor uses it as the page title.</li></ol>
<h2>2. Open the Print Editor</h2>
<p>Choose <strong>Tools → Print Editor…</strong>. (<strong>Project → Map PDF…</strong>, the Print Editor button on the left rail and <strong>Share &amp; export… → Map PDF</strong> open the same editor.) The layouts are on the left, and a preview of the page is on the right.</p>
<h2>3. Choose a layout</h2>
${table(["Layout", "Size", "Use it for"], [
  ["<strong>Branded landscape</strong>", "11 × 8.5 in", "A framed map with a layer key and QR code: a good first choice"],
  ["<strong>Full-bleed map</strong>", "11 × 8.5 in", "The map fills the page, with the title, scale, north arrow and QR code in the corners"],
  ["<strong>Portrait report</strong>", "8.5 × 11 in", "Homework and reports: title, map, a short description and a legend"],
  ["<strong>Poster (tabloid)</strong>", "11 × 17 in", "A poster with a large title and a legend strip"],
  ["<strong>Wall map (24 × 36)</strong> and <strong>Square wall map (36 × 36)</strong>", "24 × 36 in, 36 × 36 in", "Big classroom or event maps, printed at a print shop"],
  ["<strong>Field sheet</strong>", "8.5 × 11 in", "Fieldwork: coordinate ticks, a scale bar, a north arrow and ruled space for notes"],
  ["<strong>Briefing slide (16:9)</strong>", "13.3 × 7.5 in", "A slide for a presentation or a screen"],
  ["<strong>Map with images</strong>", "11 × 8.5 in", "A map with your own logos, photos or callouts placed on it"],
])}
<p>For this lesson, choose <strong>Portrait report</strong>.</p>
<h2>4. Write the words</h2>
<ol><li><strong>Title</strong>: “Earthquake Watch: the past 30 days”.</li><li><strong>Subtitle</strong>: it starts as today’s date and the basemap. Keep the date: the data changes every day.</li><li><strong>Description (report and poster)</strong>: two or three sentences. What does the map show, and what pattern do you see? (Hint: the Ring of Fire.) End with the source: “Data: U.S. Geological Survey”.</li></ol>
<h2>5. Frame the page</h2>
<ol><li>Under <strong>Margin &amp; border</strong>, add a small margin and a thin border, and choose their colours to match your skin from Level 1.</li><li>Keep <strong>Show QR code</strong>, <strong>Show north arrow</strong> and <strong>Show scale bar</strong> on. Turn each one off and back on, and watch the preview, to see what it adds.</li><li>Keep <strong>Clickable links in the PDF</strong> on, so someone reading the PDF on a screen can click through to the live map.</li></ol>
<h2>6. Frame the map while you watch</h2>
<p>The preview follows the map. Choose <strong>Move to right panel</strong> (the button beside ×) to dock the editor at the side; then pan and zoom the map and watch the page change. Choose <strong>Full window</strong> for a bigger preview.</p>
${tryThis("Switch to Field sheet. Notice the coordinate ticks around the edge: they are the longitude and latitude from The basics. Which earthquake on your page is closest to 140° E?")}
<h2>7. Make an atlas: one page per place</h2>
<ol><li>Close or dock the editor. Open <strong>Explore</strong> (beside Layers), and under <strong>Bookmarks</strong>, choose <strong>+ Current view</strong> to save a view. Save three: Alaska, Japan and Chile.</li><li>Back in the Print Editor, under <strong>Pages</strong>, choose <strong>One page per bookmark</strong>. The PDF will have one page for each saved view.</li><li>Choose <strong>Current map view</strong> again to go back to a single page.</li></ol>
<h2>8. Download the PDF and print it</h2>
<ol><li>Choose <strong>Download PDF</strong>. The file goes to your Downloads folder.</li><li>Open it and check every part from the table above is there and readable.</li><li>To print, choose paper of the layout’s size and print at <strong>actual size</strong> (100%), so the scale bar stays true. Send wall maps to a print shop as the PDF.</li><li>Scan the printed QR code with a phone: it opens the live map.</li></ol>
<h2>9. A picture that is also the project</h2>
<p><strong>Download Smart Image</strong> saves the same page as a <code>.png</code> picture. Anyone can look at it in a photo app or a chat. But drop the original file onto GISMap Online, or choose <strong>Project → Import project, tour, or Smart Image</strong>, and the whole project comes back. Some social networks remove the hidden project when you post an image, so keep the original file.</p>
<h2>10. Other ways to hand it on</h2>
<ul><li><strong>Your phone’s share menu.</strong> In <strong>Project → Share map link &amp; QR…</strong>, <strong>Share</strong> opens your device’s own share menu (messages, email, AirDrop) where the browser offers one.</li><li><strong>On a web page.</strong> In the same dialog, open <strong>Embed on a website</strong> and choose <strong>Copy embed HTML</strong>. The code is an <em>iframe</em>, a window that shows one web page inside another. Paste it into a class site or blog that allows embeds, and the live map appears there.</li><li><strong>The data itself.</strong> <strong>Share &amp; export… → Export data</strong> saves the earthquakes as GeoJSON, KML, KMZ or a zipped Shapefile, for Google Earth or other GIS software.</li></ul>
<h2>Save and share: which one?</h2>
${table(["You want to…", "Use", "Is it live?"], [
  ["Hand in work or put a map on a wall", "PDF (Print Editor)", "No: a snapshot, with a QR code to the live map"],
  ["Post or send a picture that can be edited later", "Smart Image (.png)", "The picture is a snapshot; the project inside opens live"],
  ["Let someone explore the map", "Link or QR code (Level 1)", "Yes"],
  ["Put the map on a web page", "Embed", "Yes"],
  ["Use the data in other software", "Export data", "No: a copy of the data today"],
])}
<p>Images added in <strong>Map with images</strong> stay in this browser session only; they are not saved in the project.</p>
${checkYourself([
  ["Name four parts that every printed map should have.", "Any four of: title, date or subtitle, legend, scale bar, north arrow, source."],
  ["Why does a printed map of live data need a date?", "The data changes. The page is a snapshot, so readers need to know when it was taken."],
  ["You print a Portrait report at “fit to page” instead of actual size. What could go wrong?", "The page is shrunk or stretched, so the scale bar no longer matches real distances."],
  ["What is the difference between Download PDF and Download Smart Image?", "Both make the page. The Smart Image is a .png that also carries the whole project, so it can be reopened and edited in GISMap Online."],
  ["How would you make one PDF with a page for each of five places?", "Save a bookmark for each place, then choose One page per bookmark under Pages."],
])}
${lessonNav("level-1b")}`;

// ─── Level 2: tour ──────────────────────────────────────────────────────────

const level2Html = `${lessonCard({
  goal: "Turn Earthquake Watch into a guided tour of the Ring of Fire: the camera flies from one earthquake hot spot to the next, with a short story at each stop.",
  time: "30 minutes",
  need: "Your Level 1 project (open it with Project → Select project, or drop your .gis file on the map).",
  learn: ["What a tour and its chapters are", "How to save a map view as a chapter, with a title, description and camera", "How to play a tour", "How a tour is shared and saved"],
})}
<h2>What is a tour?</h2>
<p>A <strong>tour</strong> is a list of <strong>chapters</strong>. Each chapter remembers one view of the map: where the camera is, how tilted it is, the basemap, which layers are on, and a title and description. When you play the tour, the map flies from chapter to chapter while the words appear in a card. It is like a slideshow, except every slide is the live map.</p>
<h2>1. Plan your stops</h2>
<p>Write down four or five places where earthquakes cluster on your map. These areas have earthquakes almost every month:</p>
<ol><li><strong>Alaska and the Aleutian Islands</strong></li><li><strong>Japan</strong></li><li><strong>Indonesia</strong></li><li><strong>Tonga and Fiji</strong> in the South Pacific</li><li><strong>Chile and Peru</strong>, along the Andes</li></ol>
<p>For each one, find one fact to tell your audience, for example the strongest earthquake there this month (use the layer’s <strong>Table</strong> and sort by <code>mag</code>).</p>
<h2>2. Open Tours mode</h2>
<ol><li>Choose <strong>Modes → Tours mode</strong>. The <strong>Tour</strong> panel opens.</li><li>Click the name at the top of the panel and type <strong>The Ring of Fire</strong>.</li></ol>
<h2>3. Add a chapter for each stop</h2>
<ol><li>Move the map to your first stop (type <em>Aleutian Islands</em> in the search box, then zoom until the earthquakes fill the screen).</li><li>Choose <strong>Add chapter</strong>. The chapter saves the current view.</li><li>In <strong>Edit chapter</strong>, give it a <strong>Title</strong> (“Alaska and the Aleutians”) and a <strong>Description</strong> of one or two sentences. That is the text your audience reads during the tour.</li><li>Under <strong>Exact camera</strong>, try a tilt (for a 3D view) and a heading, choose how long to <strong>Linger</strong>, and pick the <strong>Layers in this chapter</strong>. Choose <strong>Save chapter</strong>.</li><li>Repeat for every stop. Choose <strong>Edit</strong> on a chapter to change it. Its <strong>⋯</strong> menu moves it up or down, or deletes it.</li></ol>
${tryThis("Make the first chapter a zoomed-out view of the whole Pacific, titled “The Ring of Fire”, and the last chapter a view of the whole world, so the tour opens and closes with the big picture.")}
<h2>4. Choose the look and playback</h2>
<ol><li>Open the <strong>⋯</strong> menu beside the tour’s name and choose <strong>Tour settings</strong>. Pick a <strong>Look &amp; feel</strong>.</li><li>Under <strong>Playback</strong>, <strong>Auto</strong> moves on by itself after each chapter’s linger time; <strong>Manual</strong> waits for the viewer to choose Next. Manual is better when you are presenting to a class and talking.</li></ol>
<h2>5. Play it</h2>
<p>Choose <strong>Present</strong>. Watch it from start to end as your audience would. Fix any chapter whose text is too long or whose view misses the earthquakes.</p>
<h2>Save and share your tour</h2>
<ul><li><strong>It is part of your project.</strong> Choose <strong>Project → Save project</strong>, and download a new <code>.gis</code> file: the tour is inside it.</li><li><strong>Share a link or QR code.</strong> In the <strong>⋯</strong> menu beside the tour’s name, choose <strong>Share &amp; export</strong>. Decide whether viewers get the tour with all the GIS tools, or the tour only. A tour link carries the chapters’ camera views, so it is short enough for a QR code.</li><li><strong>Keep the complete tour.</strong> Chapter descriptions, images and layers are too much for a link. Choose <strong>Download .gisatlas</strong> (or <strong>Project → Export guided tour (.gisatlas)</strong>) to keep everything in one file you can send.</li></ul>
<p>Reference: <a href="/guides/tours/">Create a guided tour, step by step</a> lists every Tours control.</p>
${checkYourself([
  ["What does a chapter remember?", "One view of the map (place, zoom, tilt, heading, basemap), the layers that are on, and a title and description."],
  ["You are presenting the tour to your class and want time to talk at each stop. Auto or Manual playback?", "Manual. The tour waits for you to choose Next."],
  ["Your friend opened your tour link but sees no descriptions. Why, and what should you send instead?", "Tour links carry the camera stops only. Send the .gisatlas file, which keeps the complete tour."],
])}
${lessonNav("level-2")}`;

// ─── Level 3: cinematic ─────────────────────────────────────────────────────

const level3Html = `${lessonCard({
  goal: "Play the past month of earthquakes in the order they happened, with a pulse on each one, and export it as a movie you can share like any video.",
  time: "30 minutes",
  need: "Your Earthquake Watch project, on a computer.",
  learn: ["What it means to animate data by time", "How to play, scrub and tune an animation", "What a Clip is", "How to export a movie and a poster image"],
})}
<h2>What is Cinematic mode?</h2>
<p>Every earthquake has a <code>time</code> attribute. <strong>Cinematic mode</strong> uses it to play the layer like a film: earthquakes appear in the order they happened, so you see the month unfold. It only shows what is in the data; the effects (like a pulse) decorate the points but never change them.</p>
<h2>1. Use the MapLibre engine</h2>
<p>GISMap Online has two map <strong>engines</strong>, the software that draws the map: ArcGIS and MapLibre. Cinematic effects need <strong>MapLibre</strong>. Choose <strong>Map → Map engine</strong> and pick MapLibre if it is not already selected. Your project stays the same.</p>
<h2>2. Choose the layer and how it moves</h2>
<ol><li>Choose <strong>Modes → Cinematic guide: create an animation</strong>. The <strong>Animate a layer</strong> dialog opens, with a step-by-step guide card beside it you can follow too.</li><li><strong>Layer</strong>: pick your earthquakes layer.</li><li><strong>Animate by</strong>: <strong>A date or time field (timeline)</strong>. <strong>Timestamp field</strong>: <code>time</code>.</li><li><strong>Display through time</strong>: <strong>Current observed state</strong> shows each moment on its own; <strong>Build up observed records</strong> keeps earlier earthquakes on the map, so the plate boundaries draw themselves. Try Build up.</li><li><strong>Visual effect</strong>: keep <strong>Auto</strong> (for earthquakes it picks <strong>Earthquake glow</strong>), or try <strong>Seismic pulse</strong>.</li><li>Choose <strong>Start cinematic mode</strong>.</li></ol>
<h2>3. Play and tune</h2>
<ol><li>Press <strong>Play</strong>. Use ◀ and ▶ to step one earthquake at a time, and drag the slider under the timeline to scrub through the month. The small chart above it shows the energy released each day.</li><li>Open <strong>Playback &amp; map appearance</strong> to change the speed, the effect and how the map looks.</li><li><strong>Change mapping</strong> goes back to your choices in step 2.</li></ol>
${tryThis("Pause on the strongest earthquake of the month. Turn on 3D and tilt the camera over it. Is it under the sea or on land?")}
<h2>4. Save a Clip</h2>
<p>A <strong>Clip</strong> is a saved recipe for your animation: its name, length, time range, starting and ending camera, captions and a poster frame. It is not a video yet; it is the instructions for making one.</p>
<ol><li>At the top of the Cinematic panel, set <strong>Intent</strong> to <strong>Present</strong>. A <strong>Present &amp; export</strong> section appears.</li><li>Move the map to your opening view.</li><li>Choose <strong>Create Clip</strong>. Name it (“A month of earthquakes”), set the length, and add a caption.</li></ol>
<h2>5. Export a movie and a poster</h2>
<ol><li>Choose <strong>Export movie</strong>. The browser records the Clip as an <code>.mp4</code> or <code>.webm</code> movie, exactly the Clip’s length, and saves it to your Downloads folder.</li><li>Choose <strong>Poster PNG</strong> for a still picture of one frame, for a report or a thumbnail.</li><li>Play the movie file before you share it, to check it.</li></ol>
<h2>Save and share your animation</h2>
<ul><li><strong>The movie</strong> is an ordinary video file: send it, upload it to a class site or a video platform, or put it in a slide deck. Viewers need no GIS at all.</li><li><strong>The Clip</strong> is saved with your project; download a new <code>.gis</code> file to keep it. Clip JSON shares the recipe with someone who uses GISMap Online.</li><li><strong>Add to Brief</strong> puts the live animation on a briefing slide. You will use that in Level 4.</li></ul>
<p>Reference: <a href="/guides/cinematic/">Create a cinematic animation, step by step</a>.</p>
${checkYourself([
  ["Which attribute does Cinematic mode use to put the earthquakes in order?", "The date/time field, <code>time</code>."],
  ["What is the difference between a Clip and a movie?", "A Clip is a saved recipe inside your project. A movie is a video file made from the Clip, which anyone can play."],
  ["Does the pulse effect change your data?", "No. Effects decorate the features; the data stays the same."],
])}
${lessonNav("level-3")}`;

// ─── Level 4: briefing ──────────────────────────────────────────────────────

const level4Html = `${lessonCard({
  goal: "Build a briefing about this month’s strongest earthquakes: slides that change the live map beside them, including your animation from Level 3, ready to present to a class.",
  time: "40 minutes",
  need: "Your Earthquake Watch project. The Clip from Level 3 is helpful but not required.",
  learn: ["What a briefing is, and how it differs from a tour", "How to generate slides from data", "How to add title, numbers and animation slides", "How to preview, present and share a briefing"],
})}
<h2>What is a briefing?</h2>
<p>A <strong>briefing</strong> is a presentation in which every slide controls the map: its view, which layers show, and the words beside it. A tour (Level 2) is a journey between places; a briefing is an argument or a report, with a title slide, key numbers and a conclusion, like a slide deck that happens to have a live map in it.</p>
<h2>1. Open Briefing mode</h2>
<ol><li>Choose <strong>Modes → Briefing mode</strong>.</li><li>If you want to see a finished one first, choose <strong>Open Historical Quakes briefing</strong>; reopen your own project afterwards.</li></ol>
<h2>2. Choose the data for your slides</h2>
<ol><li>In the <strong>Data</strong> panel, pick the earthquakes layer.</li><li>Filter it to the strongest earthquakes, for example <code>mag</code> of 6 or more. You can use all matching features, or select only the ones you want to talk about.</li></ol>
<h2>3. Build the slides</h2>
<ol><li>Choose <strong>Generate slides</strong>. GISMap Online makes slides from the map and your chosen features, one view per earthquake.</li><li>Use <strong>More ways to add slides</strong> to add a <strong>title</strong> slide (“Earthquakes this month”), a <strong>numbers</strong> slide (how many earthquakes, the strongest, how many over magnitude 6) and a closing slide.</li><li>Choose each slide in the list to edit its text, its map view and which layers show.</li><li>Add your animation: in Cinematic mode, open your Clip and choose <strong>Add to Brief</strong>. A slide can also hold an interactive timeline.</li></ol>
<h2>4. Arrange and review</h2>
<ol><li>Reorder, duplicate or hide slides in the list, so the story goes: title, the big picture, the strongest earthquakes, the animation, the conclusion.</li><li>Check each slide’s text is short enough to read in a few seconds.</li></ol>
<h2>5. Preview and present</h2>
<p>Choose <strong>Preview slides</strong> to play the briefing as your audience will see it. Exit the preview to keep editing. Present from the preview, or send the link (below) so your audience can click through on their own.</p>
<h2>Save and share your briefing</h2>
<ul><li><strong>It is part of your project:</strong> save, and download a new <code>.gis</code> file. Slides also save as you edit once the project has been saved.</li><li><strong>Share</strong> in Briefing mode offers a link, a QR code, a PDF and an embed. A briefing link opens straight into the slides.</li><li>A briefing link only works when <strong>every layer comes from the web</strong>, which is true for Earthquake Watch. If you add a file from your computer, share a <code>.gisx</code> file instead.</li><li><strong>PDF</strong> makes a printable handout of the slides. It is a picture of the slides, not the live map.</li></ul>
<p>Reference: <a href="/guides/briefings/">Create a briefing, step by step</a>, and the <a href="/?briefingExample=historical-quakes&amp;tutorial=1">in-app briefing tutorial</a>.</p>
${checkYourself([
  ["How is a briefing different from a tour?", "A tour flies between places, one chapter per place. A briefing is a presentation: slides with text, numbers and media, each of which sets the map’s view and layers."],
  ["Which kind of slide would you use for “437 earthquakes this month”?", "A numbers slide."],
  ["Your briefing link will not share. What is the most likely reason?", "One of its layers comes from a file on your computer. Briefing links need every layer to come from the web."],
])}
${lessonNav("level-4")}`;

// ─── Level 5: chart ─────────────────────────────────────────────────────────

const level5Html = `${lessonCard({
  goal: "Add charts to Earthquake Watch that are linked to the map: how many earthquakes of each strength, and how many each day. Click a bar and the map shows only those earthquakes.",
  time: "30 minutes",
  need: "Your Earthquake Watch project.",
  learn: ["Which chart suits which question", "How to build a chart from a layer’s attributes", "What grouping and aggregation mean", "How charts and the map filter each other", "Where a chart can go, and how it is saved and shared"],
})}
<h2>Why chart a map?</h2>
<p>A map shows <em>where</em>. A chart shows <em>how many</em> and <em>when</em>. Together they answer more: the map shows the earthquakes are on plate boundaries, the chart shows most of them are “only” magnitude 4.5 to 5, and a few are much stronger.</p>
${table(["Your question", "Chart"], [
  ["How are the values spread out?", "<strong>Histogram</strong> (Value distribution)"],
  ["How does it change over time?", "<strong>Line</strong> or <strong>Area</strong> chart (Trend over time)"],
  ["Which group has the most?", "<strong>Bar</strong> or <strong>Column</strong> chart"],
  ["What share of the whole is each group?", "<strong>Donut</strong> chart (Category composition)"],
  ["One headline number", "<strong>Metric card</strong> (Total metric)"],
])}
<h2>Two words you need</h2>
<ul><li><strong>Group by</strong>: the attribute that makes the bars or points, for example one bar per day.</li><li><strong>Aggregation</strong>: how the features in each group become one number. <strong>Count</strong> counts them; <strong>Sum</strong>, <strong>Average</strong>, <strong>Min</strong> and <strong>Max</strong> combine a <strong>Value field</strong> such as <code>mag</code>.</li></ul>
<h2>1. Open the chart builder</h2>
<ol><li>On the earthquakes layer card, open the <strong>⋯</strong> menu and choose <strong>Chart</strong>. (Or choose <strong>Tools → Chart tools</strong> and a chart family.)</li><li>The <strong>Custom Chart Builder</strong> opens with <strong>Data-aware starters</strong>: suggestions made from this layer’s fields.</li></ol>
<h2>2. Chart 1: how strong were they?</h2>
<ol><li>Choose the starter <strong>Value distribution</strong>. It makes a <strong>Histogram</strong> of <code>mag</code>.</li><li>Under <strong>Data scope</strong>, keep <strong>Current layer filters</strong> (the chart follows any filter on the layer). <strong>All source records</strong> ignores filters, and <strong>Features in map extent</strong> counts only what is on screen.</li><li>Give it a <strong>Chart title</strong>: “Earthquakes by magnitude”.</li><li>Under <strong>Where should this chart appear?</strong>, keep <strong>Chart panel on this site</strong>, and choose <strong>Add chart panel to site</strong>.</li></ol>
<p>The chart opens in a panel beside the map, labelled <strong>Linked</strong>.</p>
<h2>3. Use the link between chart and map</h2>
<ol><li><strong>Click a bar</strong> in the chart. The map filters to just those earthquakes.</li><li>Open the chart builder again and build the same histogram with <strong>Data scope</strong> set to <strong>Features in map extent</strong>. Zoom the map to Japan: this chart counts only the earthquakes you can see.</li></ol>
<h2>4. Chart 2: how serious were they?</h2>
<p>For bigger earthquakes, USGS estimates the impact on people and gives an <code>alert</code> level: <strong>green</strong> (little damage expected), <strong>yellow</strong>, <strong>orange</strong> or <strong>red</strong> (more serious). Most earthquakes have no alert.</p>
<ol><li>Open the chart builder again. Choose <strong>Chart type</strong>: <strong>Bar chart</strong>.</li><li><strong>Group by</strong>: <code>alert</code>. <strong>Aggregation</strong>: <strong>Count</strong>.</li><li>Title it “Earthquakes by alert level” and add it as a chart panel. Click the yellow bar: where were those earthquakes?</li></ol>
${tryThis("Make a Metric card of the highest magnitude this month: Chart type Metric card, Value field mag, Aggregation Max. Then filter the layer to the Pacific and watch the number change.")}
<h2>5. Where else a chart can go</h2>
<ul><li><strong>Chart panel on this site</strong>: a panel beside the map, as you just made. Its <strong>Settings</strong> set the placement, size, theme and colour palette.</li><li><strong>Brief slide</strong>: a slide in your Level 4 briefing.</li><li><strong>Instant Dashboard</strong>: a quick dashboard. You will build a full one in Level 7.</li><li><strong>On the map</strong>: small charts drawn at the features themselves. This works best with a few areas, such as countries or states, rather than hundreds of points.</li></ul>
<p>You can tick more than one destination at once.</p>
<h2>Save and share your charts</h2>
<ul><li><strong>Charts are saved with your project.</strong> Save it, and download a new <code>.gis</code> file: the charts are inside.</li><li><strong>Share links do not carry chart panels.</strong> To share charts with someone who will open a link, build them into a dashboard (Level 7), which has its own link. Or send the <code>.gis</code> file.</li><li><strong>Download CSV</strong> in the chart builder saves the chart’s numbers as a spreadsheet file, for a report or a maths lesson.</li></ul>
${checkYourself([
  ["You want to know how many earthquakes had each alert level. Which chart, Group by and Aggregation?", "A bar or column chart, grouped by <code>alert</code>, with Count."],
  ["What happens when you click a bar in a linked chart?", "The map filters to the features in that bar."],
  ["You sent a friend a share link, but your charts are missing. Why, and what are two fixes?", "Share links do not carry chart panels. Build the charts into a dashboard and share its link, or send the .gis file."],
])}
${lessonNav("level-5")}`;

// ─── Level 6: AI chatbot ────────────────────────────────────────────────────

const level6Html = `${lessonCard({
  goal: "Connect an AI model to GISMap Online and ask it about your map in plain words: on your own computer with Ollama, or online with an AI provider’s API key.",
  time: "30 to 45 minutes (longer the first time you install a local model)",
  need: "Your Earthquake Watch project, and either a computer where you can install software (local) or an API key from an AI provider (online). Ask your teacher which your class will use.",
  learn: ["What a chatbot, a model and an API key are", "The difference between a local and an online model, and what each sends where", "How to connect Ollama or an online provider", "How to ask the Map assistant useful questions, and check its answers", "What is (and is not) saved and shared"],
})}
<h2>Some new words</h2>
<ul><li>A <strong>model</strong> (or <strong>large language model</strong>, LLM) is the AI program that reads your question and writes an answer. A <strong>chatbot</strong> is a conversation with a model.</li><li>A <strong>local</strong> model runs on your own computer. An <strong>online</strong> model runs on a company’s servers (OpenAI, Anthropic and others).</li><li>An <strong>API key</strong> (or <strong>token</strong>) is a long secret password that lets a program use an online model on your account. Using it can cost money. Treat it like a password: never put it in a share link, a slide or a screenshot.</li></ul>
<h2>Client side, again</h2>
<p>GISMap Online does not include its own AI model and does not pass your questions through its own server. Your browser talks <strong>directly</strong> to the model you choose. When you ask a question, the model receives your question and a summary of your map: the place you clicked, selected features, and what your layers contain.</p>
${table(["", "Local (Ollama)", "Online (API key)"], [
  ["Where the model runs", "Your computer", "The provider’s servers"],
  ["Cost", "Free", "Paid per use, on the key owner’s account"],
  ["Your question and map summary go to", "Nowhere else: they stay on your computer", "The provider"],
  ["Setup", "Install Ollama and download a model (a few GB)", "Get an API key"],
  ["Speed and quality", "Depends on your computer; larger models need a strong one", "Usually fast and capable"],
])}
<h2>Option A: a local model with Ollama</h2>
<ol><li>Install <a href="https://ollama.com/">Ollama</a> and start it. In a terminal, download a model, for example <code>ollama pull llama3.2</code>. Run <code>ollama list</code> to see its exact name.</li><li>Ollama only answers websites you allow. On a Mac, run this in Terminal, then quit Ollama from its menu-bar icon and reopen it:<pre class="endpoint"><code>launchctl setenv OLLAMA_ORIGINS "https://gismap.online"</code></pre>On Windows or Linux, set <code>OLLAMA_ORIGINS</code> to <code>https://gismap.online</code> where the Ollama service starts, and restart it. Do not use <code>*</code>, which would let any website use your model.</li><li>In GISMap Online, choose <strong>Tools → Connect to AI</strong>.</li><li>Under <strong>Provider</strong>, choose <strong>Ollama (local)</strong>. Keep the <strong>Endpoint</strong> <code>http://localhost:11434</code>.</li><li>Under <strong>Model</strong>, type the complete model name from <code>ollama list</code>, including anything after a colon (such as <code>:3b</code>).</li><li>Choose <strong>Test connection</strong>, then <strong>Use for this tab</strong>.</li></ol>
<h2>Option B: an online model with an API key</h2>
<ol><li>Get an API key from a provider (or from your teacher). The provider’s website shows the model names your key can use.</li><li>Choose <strong>Tools → Connect to AI</strong>, and under <strong>Provider</strong> choose <strong>OpenAI</strong>, <strong>Anthropic Claude</strong>, <strong>Amazon Bedrock</strong> or <strong>OpenAI-compatible endpoint</strong>.</li><li>Check the <strong>Endpoint</strong>, type a <strong>Model</strong> name, and paste the key into <strong>API token</strong>.</li><li>Choose <strong>Use for this tab</strong>.</li></ol>
<p>The key stays only in the page’s memory. It is never saved, put in a project file or added to a link, so you paste it again after you reload the page.</p>
<h2>Ask your map questions</h2>
<ol><li>Choose <strong>Tools → Map assistant</strong>.</li><li>Ask in plain words. Some to try with Earthquake Watch:<ul><li>“Which five earthquakes this month were the strongest, and where were they?”</li><li>“Why do so many earthquakes happen around the Pacific Ocean?”</li><li>“Show only the earthquakes of magnitude 6 or more.”</li><li>“Make a guided tour of the five strongest earthquakes.”</li></ul></li><li>The assistant reads your data first, and each step it takes shows in the conversation. When it changes the map, you can keep editing the result yourself.</li><li><strong>Check its answers.</strong> Open the layer’s <strong>Table</strong>, sort by <code>mag</code>, and compare. AI models can be confidently wrong. A good GIS user always checks.</li></ol>
${tryThis("Ask the same question to two different models (for example a small local one and an online one) and compare the answers with the table. Which was more accurate? Which explained the plate boundaries better?")}
<h2>No install, no key: chat from outside the app</h2>
<p>If you already use a chatbot such as Claude or ChatGPT, it can make GISMap Online maps for you and reply with a link. Connect it to the <a href="https://mcp.gismap.online/">GISMap Online MCP server</a> (no sign-in or key needed from GISMap Online), or just ask it for a map. What it returns opens as an ordinary map you can keep editing. See <a href="/ai-map-generator/">Create a GIS map with AI</a>.</p>
<h2>Save and share: what travels</h2>
<ul><li>Your <strong>AI connection is never saved or shared</strong>. The provider, endpoint and model may be remembered in your browser; the API key never is.</li><li>People who open your share link get the map, <strong>not your chatbot</strong>. To use the assistant, each person connects their own model.</li><li>What the assistant <em>made</em> (a filter, a style, a tour) is part of your map, so it is saved and shared like anything else you made.</li></ul>
<p>Reference: <a href="/ai-connection-guide/">Connect an AI model</a>.</p>
${checkYourself([
  ["You are mapping data you promised to keep private. Local or online model?", "Local. With Ollama, your question and map summary stay on your computer."],
  ["Why do you have to paste your API key again after reloading?", "GISMap Online keeps the key only in the page’s memory, so it is never stored or shared."],
  ["The assistant says the strongest earthquake was magnitude 7.9. How do you check?", "Open the layer’s Table, sort by <code>mag</code>, and look at the top row."],
  ["Your friend opens your share link. Can they chat with your AI model?", "No. The link carries the map, not the AI connection. They connect their own."],
])}
${lessonNav("level-6")}`;

// ─── Level 7: dashboard ─────────────────────────────────────────────────────

const level7Html = `${lessonCard({
  goal: "Build an Earthquake Watch dashboard: a map, headline numbers, charts, a filter and a table on one screen, laid out for a computer and a phone, then share it by link and QR code.",
  time: "40 minutes",
  need: "Your Earthquake Watch project.",
  learn: ["What a dashboard is and what widgets are", "How to start a dashboard from your map", "How to set up, move and resize widgets", "How filters link every widget", "How to design for a phone", "How a dashboard is saved, exported and shared"],
})}
<h2>What is a dashboard?</h2>
<p>A <strong>dashboard</strong> shows the most important facts about your data on one screen, so someone can understand it at a glance, like a car’s dashboard. Each box on it is a <strong>widget</strong>: a map, a number (a <em>metric</em>), a chart, a table, a filter, text or a picture. All the widgets read the same data, so a filter changes all of them at once.</p>
<h2>1. Open Dashboard Studio</h2>
<ol><li>Open Earthquake Watch with the earthquakes layer on the map.</li><li>Choose <strong>Tools → Dashboard Studio</strong>.</li><li>Under <strong>Create a dashboard</strong>, choose <strong>From current map</strong>. (The other choices: <strong>Blank dashboard</strong> starts empty, and <strong>From template</strong> offers ready-made layouts.)</li></ol>
<p>Dashboard Studio builds a first dashboard from your earthquakes layer: a map, numbers (<strong>Records</strong>, <strong>Total</strong>, <strong>Average</strong>), a <strong>Filter</strong>, a <strong>By category</strong> chart, an <strong>Over time</strong> chart and a table.</p>
<h2>2. Fix what needs setting up</h2>
<ol><li>A widget marked <strong>Needs setup</strong> could not guess a field. <strong>Over time</strong> is one: it groups dates by year, so a single month of data makes one point. Select it and choose <strong>Remove widget</strong> in its settings.</li><li>Click any widget and its settings open on the right (if they do not, choose the <strong>Settings panel</strong> button at the top right): <strong>Data</strong>, <strong>Title</strong>, <strong>Calculation</strong>, <strong>Field</strong>, <strong>Unit</strong> and <strong>Decimal places</strong>.</li><li>Make the numbers mean something. Adding up magnitudes is not useful, so select <strong>Total</strong>, set <strong>Calculation</strong> to <strong>max</strong> and the <strong>Title</strong> to “Strongest”. Retitle <strong>Average</strong> to “Average magnitude” and give it one decimal place.</li></ol>
<h2>3. Add and arrange widgets</h2>
<ol><li>Open the <strong>Widgets</strong> tab on the left. Click a widget to add it: <strong>Map</strong>, <strong>Attribute table</strong>, <strong>Category filter</strong>, <strong>Metric</strong>, <strong>Bar chart</strong>, <strong>Line chart</strong>, <strong>Text</strong>, <strong>Image</strong>, and story widgets that follow your <strong>Bookmarks</strong>, <strong>Tour</strong> or <strong>Briefing</strong>.</li><li>Add a <strong>Text</strong> widget that says what the dashboard shows and where the data comes from.</li><li>Add a <strong>Tour</strong> widget: your Level 2 tour, playable inside the dashboard.</li><li>Drag a widget’s title bar to move it and its corner to resize it. With the keyboard, use the arrow keys (Shift to resize).</li><li>Change the dashboard title at the top (“Earthquake Watch”), and choose a theme from the menu at the top: the default, <strong>Light</strong>, <strong>Dark</strong> or <strong>High contrast</strong>.</li></ol>
<h2>4. Filter everything at once</h2>
<ol><li>Studio guessed the <code>status</code> field for the <strong>Filter</strong> and <strong>By category</strong> widgets, but every earthquake here is “reviewed”, so they show one value. Select each one and set its <strong>Field</strong> (<strong>Category field</strong> on the chart) to <code>alert</code>, the USGS alert level from Level 5.</li><li>In the <strong>Filter</strong> widget, pick <strong>yellow</strong>. Every widget updates: the map, the numbers, the chart and the table all show only those earthquakes.</li><li>Open the <strong>Filters</strong> tab to see and clear every filter on the dashboard.</li><li>To narrow just one widget, use its <strong>Widget filter</strong> in the settings: for example a second metric that counts only earthquakes with <code>mag</code> of 6 or more, titled “Magnitude 6+”.</li></ol>
${tryThis("Ask a classmate to use your dashboard without explaining it. Can they find the strongest earthquake and the busiest day in under a minute? If not, change the titles, the order or the text.")}
<h2>5. Design for a phone</h2>
<ol><li>At the top, switch the device preview from <strong>Desktop</strong> to <strong>Mobile</strong>. Widgets stack in one column.</li><li>Select a widget and use <strong>Position on phones</strong> (under <strong>On phones</strong> in its settings) to choose its order, or <strong>Hide on phones</strong> for widgets that are too big for a small screen. Put the most important number first and the map second.</li><li>Choose <strong>Preview</strong> to use the dashboard as a viewer will, then return to editing.</li></ol>
<h2>Save and share your dashboard</h2>
<ul><li><strong>Saved in your browser as you work.</strong> Your dashboards are listed under <strong>Dashboards</strong> (“Saved in this browser”). Like any local save, clearing site data removes them.</li><li><strong>Export</strong> saves a <code>.gisdashboard</code> file to keep or send. <strong>Import</strong> (or <strong>Tools → Import dashboard (.gisdashboard)</strong>) opens one.</li><li><strong>Share</strong> gives a link and a QR code that open the dashboard, with the map’s layers. It is packed small so most dashboards fit in a QR code: scan it with a phone to see your mobile layout.</li><li>Choose <strong>Exit to map</strong> to go back to the map. Save the project and download a final <code>.gis</code> file.</li></ul>
<h2>You did it</h2>
<p>From zero, you have made an interactive map from live data services, a skin, a tour, a cinematic movie, a briefing, linked charts, an AI-assisted map and a dashboard, and you know how to save and share every one of them. See <a href="${ROOT}#graduate">what to do next</a>.</p>
${checkYourself([
  ["What is a widget?", "One box on a dashboard: a map, metric, chart, table, filter, text, image or story."],
  ["You pick “yellow” in the Filter widget. What changes?", "Every widget: the map, numbers, charts and table all show only earthquakes with a yellow alert."],
  ["Where is your dashboard saved, and how do you keep a copy that is safe?", "In this browser as you work. Export a .gisdashboard file to keep a copy."],
  ["How would you show your dashboard to someone on their phone?", "Choose Share and let them scan the QR code."],
])}
${lessonNav("level-7")}`;

// ─── Pages ──────────────────────────────────────────────────────────────────

const LESSON_PAGES = {
  basics: { title: "GIS basics: client side, saving and sharing", description: "Beginner primer: what GIS and client side mean, how to save and share GISMap Online projects, which file formats it uses, and where to find data.", intro: "Before you make your first map: the ideas, words and file types that every other lesson uses, explained from zero.", cta: { href: "/", label: "Open GISMap Online" }, html: basicsHtml },
  "level-1": { title: "Level 1: Your first map, saved and shared", description: "Beginner lesson: add live data services to GISMap Online, style them, customize the skin, save locally and as a file, then share by link and QR code.", intro: "Build Earthquake Watch: a live map of the world’s earthquakes. Then keep it and send it to a friend.", cta: { href: "/", label: "Open GISMap Online" }, html: level1Html },
  "level-1b": { title: "Level 1b: Print and share your map", description: "Beginner lesson: print a GISMap Online map as a report, poster or field sheet with the Print Editor, make an atlas and Smart Image, and embed it on a web page.", intro: "Turn Earthquake Watch into a printed page with a QR code back to the live map, and learn every other way to hand it on.", cta: { href: "/guides/print-share/", label: "Print and share tutorial" }, html: level1bHtml },
  "level-2": { title: "Level 2: Create a guided tour", description: "Beginner lesson: turn your GISMap Online map into a guided tour of earthquake hot spots, then present it and share it as a link, QR code or .gisatlas file.", intro: "Fly your audience around the Ring of Fire, one chapter at a time.", cta: { href: "/?workflow=tours", label: "Open Tours mode" }, html: level2Html },
  "level-3": { title: "Level 3: Create a cinematic map", description: "Beginner lesson: animate a month of earthquakes by date in GISMap Online Cinematic mode, save a Clip, and export a movie and poster to share.", intro: "Watch a month of earthquakes happen in order, then turn it into a movie.", cta: { href: "/", label: "Open GISMap Online" }, html: level3Html },
  "level-4": { title: "Level 4: Create a briefing", description: "Beginner lesson: build a GISMap Online briefing with slides that control a live map, add an animation, then present it and share a link, QR code or PDF.", intro: "Present this month’s strongest earthquakes as slides beside the live map.", cta: { href: "/?briefingExample=historical-quakes&tutorial=1", label: "See a finished briefing" }, html: level4Html },
  "level-5": { title: "Level 5: Add a chart to your map", description: "Beginner lesson: add charts linked to a GISMap Online map, learn grouping and aggregation, filter the map from a chart, and save and share charts.", intro: "Count the earthquakes by strength and by day, in charts that filter the map.", cta: { href: "/", label: "Open GISMap Online" }, html: level5Html },
  "level-6": { title: "Level 6: Add an AI chatbot to your map", description: "Beginner lesson: connect a local Ollama model or an online AI provider to GISMap Online, ask your map questions, check the answers, and keep keys private.", intro: "Ask your map questions in plain words, with a model on your own computer or online.", cta: { href: "/ai-connection-guide/", label: "AI connection guide" }, html: level6Html },
  "level-7": { title: "Level 7: Create a dashboard", description: "Beginner lesson: build a GISMap Online dashboard with a map, metrics, charts, filters and a table, design it for phones, and share it by link and QR code.", intro: "Put everything about Earthquake Watch on one screen that works on a phone.", cta: { href: "/", label: "Open GISMap Online" }, html: level7Html },
};

/** The course as GUIDES entries: the course home, then each lesson in order. */
export const COURSE_GUIDES = Object.freeze([
  { slug: "course", path: ROOT, title: "Beginner GIS course: zero to dashboard", description: "A free beginner GIS course: from no GIS knowledge to maps, tours, cinematic animations, briefings, charts, AI and dashboards, saved and shared.", eyebrow: "Beginner course", intro: "Eight short lessons that take you from no GIS knowledge to a shared, live dashboard, one step at a time, with one project the whole way through.", cta: { href: path("basics"), label: "Start with the basics" }, html: homeHtml, sections: [] },
  ...COURSE_LESSONS.map((lesson) => ({ slug: `course-${lesson.slug}`, path: lessonPath(lesson), eyebrow: `Beginner course · ${lesson.level}`, sections: [], ...LESSON_PAGES[lesson.slug] })),
]);

export const COURSE_PATHS = Object.freeze(COURSE_GUIDES.map((guide) => guide.path));
