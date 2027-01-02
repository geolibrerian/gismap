// The English catalog, the tagged markup and the shipped packs stay in step,
// and the validator's checks catch what they should.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";
import { flatten } from "../js/i18n/trust.js";
import { availableLocales, browserLocale, chooseLocale, formatLocale, parseKey, saveLocale, setInterfaceLanguage, t, INTERFACE_LANGUAGE_KEY } from "../js/i18n/index.js";
import { CATALOG_TEXT, exampleText, serviceText } from "../js/catalog-text.js";
import { EXAMPLE_PROJECTS } from "../js/example-projects.js";
import { POPULAR_SERVICES } from "../js/catalog.js";
import { BRIEFING_LABELS } from "../js/briefing-text.js";
import { STORIES, UPDATES } from "../js/side-panel-news.js";
import { BASEMAPS } from "../js/basemap-catalog.js";
import { MAPLIBRE_GROUNDS } from "../js/engines/maplibre/terrain.js";
import { optionName } from "../js/map-option-names.js";
import { panelToggleText } from "../js/panel-names.js";
import { TOUR_STEPS } from "../js/tour-guide.js";
import { MAP_ASSISTANT_PROFILE, describeToolCall } from "../js/assistant-panel.js";
import { listKey } from "../js/listed-text.js";
import { MARKER_GROUPS, MARKER_SYMBOLS, RAMPS } from "../js/renderer-spec.js";
import { TEXT_BOX_FONTS } from "../js/text-boxes.js";
import { EFFECT_SWATCHES, OPERATORS } from "../js/effect-colors.js";
import { EFFECT_RAMPS } from "../js/cinematic/effect-data.js";
import { CINEMATIC_EFFECTS, CINEMATIC_EFFECT_CATEGORIES, sizeLabel } from "../js/cinematic/cinematic-effects.js";
import { VIEW3D_STATISTICS, VIEW3D_TYPES } from "../js/view3d.js";
import { PLAY_REPEATS } from "../js/view3d-play.js";
import { SPATIAL_CHART_MODES } from "../js/spatial-chart.js";
import { SPATIAL_OPERATIONS, runSpatialOperation } from "../js/spatial-analysis.js";
import { DISTANCE_UNITS } from "../js/distance-units.js";
import { PROGRESS_LABELS } from "../js/spatial-select-job.js";
import { CHART_FAMILIES, CHART_TYPES, chartColors, displayChartRows, recommendCharts } from "../js/charting-tools.js";
import { IMAGE_ANCHORS, MAP_TEMPLATES } from "../js/map-templates.js";
import { checkLocale, checkString, extractTaggedStrings, loadGlossary, localeDirs, namespacesOf, placeholders, protectedTermsIn } from "../scripts/locale-tools.mjs";

const catalog = (ns) => flatten(JSON.parse(readFileSync(`locales/en/${ns}.json`, "utf8")));
const glossary = loadGlossary();
const sources = ["index.html", ...readdirSync("js", { recursive: true }).filter((file) => file.endsWith(".js") && !file.includes("vendor")).map((file) => `js/${file}`)];
const tagged = sources.map((file) => ({ file, ...extractTaggedStrings(readFileSync(file, "utf8")) }));

// Names in lists of data that projects, assistants and the API also use (js/listed-text.js).
const NAMES = {
  style: [
    ...TEXT_BOX_FONTS.map(({ label }) => label), ...Object.keys(RAMPS).map((name) => name.replaceAll("-", " ")),
    ...Object.values(EFFECT_RAMPS).map(({ label }) => label), ...EFFECT_SWATCHES.map(([, name]) => name), ...Object.values(OPERATORS).flatMap((words) => words.map(([, label]) => label)),
    ...Object.values(CINEMATIC_EFFECTS).flatMap(({ label, note }) => [label, note]), ...CINEMATIC_EFFECT_CATEGORIES, ...Object.keys(CINEMATIC_EFFECTS).map(sizeLabel), "Effect size", "None",
    ...Object.values(VIEW3D_TYPES).flatMap(({ label, note }) => [`3D ${label.toLowerCase()}`, note]), ...Object.values(VIEW3D_STATISTICS), ...Object.values(PLAY_REPEATS),
    ...SPATIAL_CHART_MODES.filter((mode) => mode !== "attribute-extrusion").map((mode) => mode.replaceAll("-", " ")),
  ],
  symbols: [...Object.values(MARKER_GROUPS), ...Object.values(MARKER_SYMBOLS).map(({ label }) => label), "Circle"],
  spatial: [
    ...SPATIAL_OPERATIONS.flatMap(({ label, group, description, options }) => [label, group, description, ...options.flatMap((option) => [option.label, ...(option.choices || []).map(([, name]) => name)])]),
    ...DISTANCE_UNITS.map(({ label }) => label), ...Object.values(PROGRESS_LABELS), "Point", "Line", "Polygon", "Rectangle",
  ],
  charting: [
    ...CHART_FAMILIES.map(({ label }) => label), ...CHART_TYPES.map(({ label }) => label), "Count", "Sum", "Average", "Min", "Max",
    "Feature geometry", "Point", "Line midpoint", "Polygon interior", "Polygon centroid", "Hide overlap", "Cluster", "Reposition", "Progressive", "All features", "Clustered",
  ],
  printing: [...MAP_TEMPLATES.flatMap(({ label, description }) => [label, description]), ...IMAGE_ANCHORS.map((anchor) => anchor.replace("-", " "))],
};

// Text kept in lists of data instead of beside its key: [spec, English].
const listed = [
  ...Object.entries(NAMES).flatMap(([ns, names]) => [...new Set(names.filter(Boolean))].map((name) => [`${ns}:${listKey(name)}`, name])),
  ...BRIEFING_LABELS.map(([key, english]) => [`briefing:${key}`, english]),
  ...CATALOG_TEXT.map(([key, english]) => [`datasets:${key}`, english]),
  ...TOUR_STEPS.map((step, index) => [`shell:guide.step${index + 1}`, step]),
  ...STORIES.flatMap((story) => ["kicker", "title", "text", "label"].map((field) => [`news:stories.${story.id}.${field}`, story[field]])),
  ...UPDATES.flatMap((update) => ["title", "text"].map((field) => [`news:updates.${update.id}.${field}`, update[field]])),
];

// The English for a key, choosing the plural form and filling {{placeholders}}.
function englishFor(spec, options = {}) {
  const { ns, key } = parseKey(spec);
  const flat = catalog(ns);
  const form = key in flat ? key : `${key}_${new Intl.PluralRules("en").select(options.count ?? 0)}`;
  const text = flat[form];
  return text == null ? undefined : text.replace(/\{\{\s*([\w.-]+)[^}]*\}\}/g, (match, name) => (name in options ? String(options[name]) : match));
}

test("every English string paired with a key, in index.html and js/, is its catalog entry", () => {
  const pairs = tagged.flatMap(({ file, pairs: found }) => found.map((pair) => ({ file, ...pair })));
  assert.ok(pairs.length >= 120, `the welcome panel, navigation, workspace and display settings are tagged (${pairs.length})`);
  const mismatches = pairs.filter((pair) => englishFor(pair.spec, pair.options) !== pair.english)
    .map((pair) => `${pair.file} ${pair.spec}: page has ${JSON.stringify(pair.english)}, catalog has ${JSON.stringify(englishFor(pair.spec, pair.options))}`);
  assert.deepEqual(mismatches, []);
  assert.deepEqual(listed.filter(([spec, english]) => englishFor(spec) !== english), [], "Briefing labels, tour steps and News entries match their catalogs");
});

test("every key the interface uses is in the English catalog, and every catalog entry is used", () => {
  const normal = (spec) => `${parseKey(spec).ns}:${parseKey(spec).key}`;
  const specs = new Set(tagged.flatMap(({ specs: found }) => [...found]).map(normal));
  const used = new Set([...specs, ...tagged.flatMap(({ mentions }) => [...mentions]).map(normal), ...listed.map(([spec]) => spec)]);
  const catalogued = new Set(namespacesOf("en").flatMap((ns) => Object.keys(catalog(ns)).map((key) => `${ns}:${key.replace(/_(zero|one|two|few|many|other)$/, "")}`)));
  assert.deepEqual([...specs].filter((spec) => !catalogued.has(spec)), [], "keys with no English");
  assert.deepEqual([...catalogued].filter((spec) => !used.has(spec)), [], "catalog entries nothing uses");
});

test("a translatable element holds only text, so translating it can't drop markup", () => {
  for (const { file } of tagged) {
    const text = readFileSync(file, "utf8");
    for (const [, , spec, inner] of text.matchAll(/<(\w+)\b[^<>]*?\sdata-i18n="([^"]+)"[^<>]*>([\s\S]*?)<\/\1>/g)) {
      assert.doesNotMatch(inner.replace(/\$\{[^}]*\}/g, ""), /</, `${file} ${spec}`);
    }
  }
});

test("every module imports the interface-language module at one version, so they share its state", () => {
  const versions = new Set();
  for (const file of sources.filter((name) => name.endsWith(".js"))) {
    for (const [, version] of readFileSync(file, "utf8").matchAll(/i18n\/index\.js(\?v=[^"']*)?["']/g)) versions.add(version || "(none)");
  }
  assert.equal(versions.size, 1, [...versions].join(", "));
});

test("every shipped pack passes validation and has a current trust record for each string", async () => {
  for (const locale of localeDirs().filter((name) => name !== "en")) {
    const { problems } = await checkLocale(locale);
    assert.deepEqual(problems.filter((problem) => problem.level === "error"), [], locale);
    assert.deepEqual(problems.filter((problem) => /trust record|English changed/.test(problem.message)), [], locale);
    for (const ns of namespacesOf(locale)) assert.ok(catalog(ns), `${locale}/${ns} has an English source`);
  }
});

test("the locale manifest matches the packs", () => {
  execFileSync(process.execPath, ["scripts/build-locale-manifest.mjs", "--check"], { stdio: "pipe" });
});

test("the validator catches dropped placeholders, changed protected terms and glossary misses", () => {
  assert.deepEqual(placeholders("Buffer {{distance}} {{units, lowercase}} $t(common:x)"), ["$t(common:x)", "{{distance}}", "{{units}}"]);
  assert.deepEqual(protectedTermsIn("Add ArcGIS REST and ArcGIS Online", glossary.protectedTerms), ["ArcGIS REST", "ArcGIS"]);
  const check = (english, translated, locale = "es") => checkString({ english, translated, locale, glossary });
  assert.match(check("Buffer {{distance}} {{units}}", "Zona de influencia {{distance}}").errors[0], /placeholders differ/);
  assert.match(check("Add GeoJSON", "Añadir GeoJson").errors[0], /protected term "GeoJSON"/);
  assert.deepEqual(check("Layers", "Capas"), { errors: [], warnings: [] });
  assert.deepEqual(check("{{layer}}: unavailable", "{{layer}}: no disponible").warnings, [], "a placeholder's name is not a word");
  const miss = check("Layers", "Niveles");
  assert.equal(miss.errors.length, 0, "a proposed term only warns");
  assert.match(miss.warnings[0], /"layer" should be "capa" or "capas"/);
  const approved = { ...glossary, terms: { layer: { ...glossary.terms.layer, status: "approved" } } };
  assert.match(checkString({ english: "Layers", translated: "Niveles", locale: "es", glossary: approved }).errors[0], /glossary/);
  assert.match(check("Map", " ").errors[0], /empty/);
});

test("the language for a visit comes from ?lang=, then the saved choice, then English", () => {
  const store = new Map();
  const storage = { getItem: (key) => store.get(key) ?? null, setItem: (key, value) => store.set(key, value), removeItem: (key) => store.delete(key) };
  const available = ["en", "es", "fr", "pt-BR"];
  assert.equal(chooseLocale({ search: "", storage, available }), "en");
  saveLocale(storage, "pt-BR");
  assert.equal(store.get(INTERFACE_LANGUAGE_KEY), "pt-BR");
  assert.equal(chooseLocale({ search: "", storage, available }), "pt-BR");
  assert.equal(chooseLocale({ search: "?lang=es", storage, available }), "es");
  assert.equal(chooseLocale({ search: "?lang=xx", storage, available }), "pt-BR");
  saveLocale(storage, "en");
  assert.equal(store.has(INTERFACE_LANGUAGE_KEY), false);
  assert.equal(chooseLocale({ search: "", storage: { getItem() { throw new Error("blocked"); } }, available }), "en");
  assert.equal(browserLocale(["es-MX", "en"], available), "es");
  assert.equal(browserLocale(["pt-br"], available), "pt-BR");
  assert.equal(browserLocale(["fr-CA", "en"], available), "fr");
  assert.equal(browserLocale(["sw"], available), null);
  assert.deepEqual(availableLocales().slice(0, 1), ["en"]);
});

// Serves /locales from disk; `tamper` changes one pack's bytes.
const fileFetch = (tamper) => async (url) => {
  const path = decodeURIComponent(new URL(url).pathname);
  let body = readFileSync(path);
  if (tamper && path.endsWith(tamper)) body = Buffer.concat([body, Buffer.from(" ")]);
  return new Response(body);
};

test("switching language loads the trusted Spanish strings and falls back to English on a bad pack", async () => {
  // Before any language loads, code gets its own English with placeholders filled.
  assert.equal(t("workspace:notes.count", { count: 3, defaultValue: "{{count}} items" }), "3 items");
  assert.equal(t("workspace:notes.count", { count: 1, defaultValue: "{{count}} items", defaultValue_one: "{{count}} item" }), "1 item");
  assert.equal(formatLocale(), undefined, "English keeps the browser's own date format");
  const spanish = await setInterfaceLanguage("es", { root: null, fetchImpl: fileFetch() });
  assert.equal(t("workspace:notes.count", { count: 1, defaultValue: "{{count}} items" }), "1 elemento");
  assert.equal(t("workspace:notes.count", { count: 4, defaultValue: "{{count}} items" }), "4 elementos");
  assert.equal(t("settings:display.title", { defaultValue: "Display settings" }), "Ajustes de visualización");
  assert.equal(spanish.locale, "es");
  assert.deepEqual(spanish.report, []);
  assert.equal(t("common:nav.layers"), "Capas");
  assert.equal(t("common:nav.unknown", { defaultValue: "Fallback" }), "Fallback");
  assert.equal(formatLocale(), "es");

  const tampered = await setInterfaceLanguage("es", { root: null, fetchImpl: fileFetch("es/common.json") });
  assert.equal(tampered.locale, "en");
  assert.equal(t("common:nav.layers"), "Layers");

  assert.equal((await setInterfaceLanguage("xx", { root: null })).locale, "en");
});

test("every language translates everything the English catalog has", () => {
  const base = (key) => key.replace(/_(zero|one|two|few|many|other)$/, "");
  for (const locale of localeDirs().filter((name) => name !== "en")) {
    for (const ns of namespacesOf("en")) {
      const strings = new Set(Object.keys(flatten(JSON.parse(readFileSync(`locales/${locale}/${ns}.json`, "utf8")))).map(base));
      assert.deepEqual(Object.keys(catalog(ns)).filter((key) => !strings.has(base(key))), [], `${locale}/${ns}`);
    }
  }
});

test("menu names quoted in a sentence are the menu's own names in that language", () => {
  const read = (locale, ns) => flatten(JSON.parse(readFileSync(`locales/${locale}/${ns}.json`, "utf8")));
  for (const locale of localeDirs()) {
    const project = read(locale, "common")["nav.project"];
    const menu = read(locale, "menu");
    const save = `${project} → ${menu["project.saveProject"]}`;
    const select = `${project} → ${menu["project.selectProject"]}`;
    for (const key of ["recentHelp", "openedLatest", "openedSession"]) assert.ok(read(locale, "saved")[key].includes(save), `${locale} saved:${key}`);
    for (const key of ["project.changedTitle", "project.keptTitle"]) assert.ok(read(locale, "workspace")[key].includes(select), `${locale} workspace:${key}`);
  }
});

test("saved maps and Briefing text built in code follow the language", async () => {
  const { describeChanges } = await import("../js/autosave.js");
  const { briefingLabel, slideTypeText } = await import("../js/briefing-text.js");
  const { conditionLabel } = await import("../js/briefing-conditions.js");
  const { operatorText } = await import("../js/briefing-text.js");
  const before = { name: "A", layers: [], presentation: {} };
  const after = { name: "A", layers: [{ id: "1", title: "Roads" }], presentation: {} };
  const type = { id: "numbers", label: "Key numbers", description: "Two to four statistics from the data" };
  assert.deepEqual(describeChanges(before, after), ["added Roads"]);
  assert.equal(slideTypeText(type).label, "Key numbers");
  // These modules import the interface-language module with its version, so they have their own state here.
  const version = readFileSync("js/autosave.js", "utf8").match(/i18n\/index\.js(\?v=[^"]+)/)[1];
  const shared = await import(`../js/i18n/index.js${version}`);
  for (const [locale, added, numbers, minimum, between] of [
    ["es", "se añadió Roads", "Cifras clave", "Mínimo", /entre 1 y 5/],
    ["pt-BR", "adição de Roads", "Números-chave", "Mínimo", /entre 1 e 5/],
    ["fr", "ajout de Roads", "Chiffres clés", "Minimum", /entre 1 et 5/],
  ]) {
    const { report } = await shared.setInterfaceLanguage(locale, { root: null, fetchImpl: fileFetch() });
    assert.deepEqual(report, [], locale);
    assert.deepEqual(describeChanges(before, after), [added]);
    assert.equal(slideTypeText(type).label, numbers);
    assert.equal(briefingLabel("stat", "min"), minimum);
    assert.match(conditionLabel({ field: "depth", op: "between", value: 1, value2: 5 }, "number", "Depth", operatorText), between);
  }
  await shared.setInterfaceLanguage("en", { root: null });
});

// Text on the main screen that needs no translation, or is filled in by code before it is seen.
const SAME_IN_EVERY_LANGUAGE = new Set(["GISMap Online", "Google Maps ↗", "ArcGIS", "3D"]);
const FILLED_IN_BY_CODE = ["data-sidebar-panel-toggle", "data-panel-top-nav", "data-brand-", "data-camera-dimension", 'id="atlas-chapter-position"', 'id="atlas-chapter-title"', 'id="table-title"', 'id="table-page"', 'id="dialog-', "<option"];

test("no label on the main screen is left without a translation key", () => {
  const page = readFileSync("index.html", "utf8");
  const shell = page.slice(page.indexOf('<div id="app"'), page.indexOf('id="agent-docs-title"')).replace(/<!--[\s\S]*?-->/g, "");
  const byCode = (tag) => FILLED_IN_BY_CODE.some((mark) => tag.includes(mark));
  const missing = [];
  for (const [tag] of shell.matchAll(/<\w+\b[^<>]*>/g)) {
    if (byCode(tag)) continue;
    for (const [, name, text] of tag.matchAll(/\s(aria-label|title|placeholder)="([^"]*[A-Za-z]{2}[^"]*)"/g)) {
      if (!tag.includes(`data-i18n-${name}=`) && !SAME_IN_EVERY_LANGUAGE.has(text)) missing.push(`${name}: ${text}`);
    }
  }
  for (const [, name, attributes, text] of shell.matchAll(/<(\w+)\b([^<>]*)>\s*([^<>]*[A-Za-z]{2}[^<>]*?)\s*(?=<)/g)) {
    const tag = `<${name}${attributes}>`;
    if (!tag.includes("data-i18n=") && !byCode(tag) && !SAME_IN_EVERY_LANGUAGE.has(text)) missing.push(`text: ${text}`);
  }
  assert.deepEqual(missing, []);
});

test("the side panels, map names and tour steps have their names in every language", async () => {
  await setInterfaceLanguage("en");
  const labels = ["Hide Layers panel", "Add Notes & Tasks panel"];
  assert.deepEqual([panelToggleText("layers-panel", true), panelToggleText("observations-panel", false)], labels);
  for (const locale of availableLocales().filter((code) => code !== "en")) {
    const shell = JSON.parse(readFileSync(`locales/${locale}/shell.json`, "utf8"));
    const chapter = Object.values({ ...shell.tour, ...shell.chapter });
    // The steps name buttons, so each name must be what the button says.
    for (let step = 1; step <= TOUR_STEPS.length; step += 1) {
      for (const [, name] of shell.guide[`step${step}`].matchAll(/\*\*(.+?)\*\*/g)) assert.ok(chapter.includes(name), `${locale} step ${step}: ${name}`);
    }
  }
  for (const { label, group } of BASEMAPS) for (const name of [label, group]) assert.equal(optionName(name), name, "English is unchanged");
  for (const { label } of MAPLIBRE_GROUNDS) assert.ok(readFileSync("js/map-option-names.js", "utf8").includes(`'${label}'`), label);
});

test("a window opened from a menu has the name the menu gives it, in every language", () => {
  const read = (locale, ns) => flatten(JSON.parse(readFileSync(`locales/${locale}/${ns}.json`, "utf8")));
  const plain = (text) => text.replace(/…$/, "");
  for (const locale of localeDirs()) {
    const packs = Object.fromEntries(["menu", "common", "assistant", "data", "projects", "spatial", "charting", "printing"].map((ns) => [ns, read(locale, ns)]));
    for (const [name, item] of [
      ["assistant:map.name", "tools.mapAssistant"], ["assistant:analysis.name", "tools.analysisAssistant"], ["assistant:charts.name", "tools.chartsAssistant"],
      ["data:url.geoTitle", "data.addGeoUrl"], ["data:url.arcgisTitle", "data.addArcgisRestService"], ["data:url.wmsTitle", "data.addWmsService"],
      ["data:url.wfsTitle", "data.addWfsService"], ["data:url.tilesTitle", "data.addVectorTilesMvt"], ["data:catalog.services", "data.popularDataServices"],
      ["projects:create.title", "project.createProject"], ["projects:save.title", "project.saveProject"], ["projects:delete.title", "project.deleteProjects"],
      ["projects:download.title", "project.downloadProject"], ["projects:share.title", "project.shareExport"], ["projects:mapPdf", "project.mapPdf"], ["projects:skin.title", "modes.interfaceSkin"],
      ["spatial:title", "tools.spatialAnalysis"], ["charting:title", "tools.chartTools"], ["printing:title", "tools.printEditor"],
    ]) {
      const { ns, key } = parseKey(name);
      assert.equal(packs[ns][key], plain(packs.menu[item]), `${locale} ${name}`);
    }
    assert.ok(packs.projects["delete.warning"].includes(`${packs.common["nav.project"]} → ${packs.menu["project.downloadProject"]}`), `${locale} projects:delete.warning`);
  }
});

test("an assistant's words and its account of each step follow the interface language", async () => {
  const call = { name: "create_tour", arguments: {} };
  assert.equal(describeToolCall(call, { chapters: [1, 2] }, true), "Made a tour (places: 2)");
  // The panel imports the interface-language module with its version, so it has its own state here.
  const version = readFileSync("js/assistant-panel.js", "utf8").match(/i18n\/index\.js(\?v=[^"]+)/)[1];
  const shared = await import(`../js/i18n/index.js${version}`);
  for (const [locale, name, step] of [["es", "Asistente de mapas", "Recorrido creado (lugares: 2)"], ["pt-BR", "Assistente de mapas", "Tour criado (lugares: 2)"], ["fr", "Assistant de carte", "Visite créée (lieux\u00a0: 2)"]]) {
    await shared.setInterfaceLanguage(locale, { root: null, fetchImpl: fileFetch() });
    assert.equal(MAP_ASSISTANT_PROFILE.name, name);
    assert.ok(MAP_ASSISTANT_PROFILE.note("Ollama").includes("Ollama"));
    assert.notEqual(MAP_ASSISTANT_PROFILE.starters[0].prompt, MAP_ASSISTANT_PROFILE.starters[0].label);
    assert.equal(describeToolCall(call, { chapters: [1, 2] }, true), step);
  }
  await shared.setInterfaceLanguage("en", { root: null });
  assert.equal(MAP_ASSISTANT_PROFILE.name, "Map assistant");
});

test("text that code rewrites isn't also tagged with the wording it started with", () => {
  // A tagged element is translated again when its text changes, which would put the first wording back.
  const markup = { "js/link-loader-dialog.js": ["data-link-add"], "js/label-editor.js": ["data-label-template-title"], "js/ui.js": ["data-workflow-share-status", "data-export-status"] };
  for (const [file, hooks] of Object.entries(markup)) {
    const text = readFileSync(file, "utf8");
    for (const hook of hooks) assert.doesNotMatch(text, new RegExp(`<[^<>]*\\s${hook}\\b[^<>]*\\sdata-i18n=`), `${file} ${hook}`);
  }
});

test("the starter catalog's datasets and examples follow the interface language", async () => {
  const wildfires = POPULAR_SERVICES.find(({ id }) => id === "esri-usa-wildfires");
  const tour = EXAMPLE_PROJECTS.find(({ id }) => id === "classic-ballparks-tour");
  assert.deepEqual(POPULAR_SERVICES.map(serviceText), POPULAR_SERVICES, "English is the catalog as written");
  assert.deepEqual(EXAMPLE_PROJECTS.map(exampleText), [...EXAMPLE_PROJECTS]);
  const version = readFileSync("js/catalog-text.js", "utf8").match(/i18n\/index\.js(\?v=[^"]+)/)[1];
  const shared = await import(`../js/i18n/index.js${version}`);
  for (const [locale, title, layer, kind] of [
    ["es", "Incendios forestales en EE. UU.", "Incidentes actuales", "Recorrido guiado"],
    ["pt-BR", "Incêndios florestais nos EUA", "Incidentes atuais", "Tour guiado"],
    ["fr", "Feux de forêt aux États-Unis", "Incidents en cours", "Visite guidée"],
  ]) {
    await shared.setInterfaceLanguage(locale, { root: null, fetchImpl: fileFetch() });
    const named = serviceText(wildfires);
    assert.deepEqual([named.title, named.layers[0].title, exampleText(tour).kind], [title, layer, kind]);
    assert.deepEqual([named.url, named.provider, named.layers[0].url, named.layers.length], [wildfires.url, wildfires.provider, wildfires.layers[0].url, wildfires.layers.length], "only words change");
    for (const item of POPULAR_SERVICES) assert.notEqual(serviceText(item).description, item.description, `${locale} ${item.id}`);
    for (const item of EXAMPLE_PROJECTS) assert.notEqual(exampleText(item).description, item.description, `${locale} ${item.id}`);
  }
  await shared.setInterfaceLanguage("en", { root: null });
});

test("analyses, chart suggestions and chart drawings speak the interface language", async () => {
  const version = readFileSync("js/listed-text.js", "utf8").match(/i18n\/index\.js(\?v=[^"]+)/)[1];
  const shared = await import(`../js/i18n/index.js${version}`);
  const fields = [{ name: "region", alias: "Region", type: "string" }, { name: "sales", alias: "Sales", type: "double" }];
  const row = (label, value) => ({ label, value, records: [] });
  const chart = { chart: { type: "donut", style: { topN: 1 } }, rows: [row("North", 5), row("South", 3), row("(No value)", 1)] };
  const square = (x) => ({ type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: [[[x, 0], [x + 1, 0], [x + 1, 1], [x, 1], [x, 0]]] } });
  const sandbox = {};
  sandbox.globalThis = sandbox; sandbox.self = sandbox;
  vm.runInNewContext(readFileSync("js/vendor/turf-7.4.0.min.js", "utf8"), sandbox);
  const { turf } = sandbox;
  const measured = () => runSpatialOperation(turf, "measure", { input: { type: "FeatureCollection", features: [square(0), square(2)] } }).summary;
  const needed = () => { try { runSpatialOperation(turf, "clip", { input: { type: "FeatureCollection", features: [square(0)] } }); } catch (error) { return error.message; } return ""; };
  const words = () => [recommendCharts(fields, { family: "bar-column" })[0].label, displayChartRows(chart).at(-1).label, measured(), needed(), chartColors(chart, displayChartRows(chart), { renderer: { type: "simple", symbol: { type: "simple-marker", color: [1, 2, 3, 255] } } }).note];
  await shared.setInterfaceLanguage("en", { root: null });
  const english = words();
  assert.deepEqual(english.slice(0, 2), ["Sales by Region", "Other (2)"]);
  for (const [locale, suggestion, other, clip] of [["es", "Sales por Region", "Otros (2)", /^Recortar necesita/], ["pt-BR", "Sales por Region", "Outros (2)", /^Recortar precisa/], ["fr", "Sales par Region", "Autres (2)", /^Découper/]]) {
    await shared.setInterfaceLanguage(locale, { root: null, fetchImpl: fileFetch() });
    const translated = words();
    assert.deepEqual(translated.slice(0, 2), [suggestion, other], locale);
    assert.match(translated[3], clip);
    translated.forEach((text, index) => assert.notEqual(text, english[index], `${locale} ${index}`));
  }
  await shared.setInterfaceLanguage("en", { root: null });
});

test("a chart keeps the stored name of its empty group and shows a translated one", async () => {
  const { chartLabel } = await import("../js/charting-tools.js");
  const version = readFileSync("js/charting-tools.js", "utf8").match(/i18n\/index\.js(\?v=[^"]+)/)[1];
  const shared = await import(`../js/i18n/index.js${version}`);
  await shared.setInterfaceLanguage("es", { root: null, fetchImpl: fileFetch() });
  // Hidden groups are saved by name, so a project opened in another language must still find them.
  const result = { chart: { type: "bar", style: { hidden: ["(No value)"] } }, rows: [{ label: "North", value: 2, records: [] }, { label: "(No value)", value: 1, records: [] }] };
  assert.deepEqual(displayChartRows(result).map(({ label }) => label), ["North"]);
  assert.deepEqual([chartLabel("(No value)"), chartLabel("North")], ["(Sin valor)", "North"]);
  await shared.setInterfaceLanguage("en", { root: null });
});
