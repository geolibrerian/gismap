// Interface language.
//
// English is in the page itself, so English visitors download nothing extra.
// For another language, i18next and that language's packs load on demand. The
// trust layer (trust.js) drops any string that hasn't earned its trust level or
// whose English has changed, and those elements keep their English, marked
// lang="en" so screen readers pronounce them correctly.
//
// Markup: data-i18n="ns:key" sets the text; data-i18n-aria-label,
// data-i18n-title, data-i18n-placeholder and data-i18n-label (optgroups) set
// those attributes. The namespace defaults to "common". Values for {{name}}
// placeholders go in data-i18n-options as JSON, e.g. '{"count":3}'.
// A link to a page that takes ?lang= (the Discover pages) is tagged
// data-i18n-page as well, and opens it in the interface language.
// Markup that code adds after the language loads is translated as it arrives,
// and so is a tagged element whose text code rewrites.
// From code: t("ns:key", { defaultValue: "English" }).
// tests/i18n-locales.test.mjs keeps every English string in index.html and
// js/ identical to locales/en.
import { LOCALE_MANIFEST } from "./locale-manifest.js?v=21e4b6649836";

export const SOURCE_LOCALE = "en";
export const INTERFACE_LANGUAGE_KEY = "gismap-online:interface-language:v1";
export const LOCALES_BASE_URL = new URL("../../locales", import.meta.url).href;
const I18NEXT_URL = "../vendor/i18next-27.2.11.js";
const ATTRIBUTES = Object.freeze(["aria-label", "title", "placeholder", "label"]);

/** Locales that have a pack, English first. */
export function availableLocales(manifest = LOCALE_MANIFEST) {
  const packs = Object.keys(manifest.files || {})
    .map((file) => file.match(/^([\w-]+)\/_trust\.json$/)?.[1])
    .filter(Boolean)
    .sort();
  return [SOURCE_LOCALE, ...packs];
}

/** The best available locale for the browser's languages, or null. For a future "switch to …?" suggestion. */
export function browserLocale(languages = [], available = availableLocales()) {
  for (const language of languages) {
    const tag = String(language || "");
    const exact = available.find((locale) => locale.toLowerCase() === tag.toLowerCase());
    if (exact) return exact;
    const base = available.find((locale) => locale.split("-")[0] === tag.split("-")[0].toLowerCase());
    if (base) return base;
  }
  return null;
}

function readSaved(storage) {
  try {
    return storage?.getItem?.(INTERFACE_LANGUAGE_KEY) || null;
  } catch {
    return null;
  }
}

/** The language for this visit: the link's ?lang=, then the saved choice, then English. */
export function chooseLocale({ search = "", storage = null, available = availableLocales() } = {}) {
  const find = (value) => available.find((locale) => locale.toLowerCase() === String(value || "").toLowerCase());
  return find(new URLSearchParams(search).get("lang")) || find(readSaved(storage)) || SOURCE_LOCALE;
}

/** Saves the choice; English is saved as no choice. */
export function saveLocale(storage, locale) {
  try {
    if (!locale || locale === SOURCE_LOCALE) storage?.removeItem?.(INTERFACE_LANGUAGE_KEY);
    else storage?.setItem?.(INTERFACE_LANGUAGE_KEY, locale);
  } catch {
    // Storage can be unavailable (private mode); the choice then lasts this visit only.
  }
}

/** Splits "ns:key" (namespace defaults to common). */
export function parseKey(value) {
  const text = String(value || "");
  const colon = text.indexOf(":");
  return colon > 0 ? { ns: text.slice(0, colon), key: text.slice(colon + 1) } : { ns: "common", key: text };
}

let i18n = null;
let current = SOURCE_LOCALE;
let lastReport = [];
let observer = null;
const originalLang = new WeakMap();
const SELECTOR = ["[data-i18n]", ...ATTRIBUTES.map((name) => `[data-i18n-${name}]`)].join(",");

function optionsOf(element) {
  try {
    return element.dataset.i18nOptions ? JSON.parse(element.dataset.i18nOptions) : {};
  } catch {
    return {};
  }
}

const interpolate = (text, options) => String(text).replace(/\{\{\s*([\w.-]+)[^}]*\}\}/g, (match, name) => (name in options ? String(options[name]) : match));

// A trusted string from this locale's own bundle, or null. i18next's English
// fallback is not used here: the English is handled separately.
function lookup(spec, options) {
  if (!i18n || current === SOURCE_LOCALE) return null;
  const { ns, key } = parseKey(spec);
  const lookupOptions = { ...options, ns, lng: current, fallbackLng: false };
  return i18n.exists(key, lookupOptions) ? i18n.t(key, lookupOptions) : null;
}

// The English for a key from the loaded catalog, or null when that namespace
// was never loaded (its elements were then never changed).
function english(spec, options) {
  if (!i18n) return null;
  const { ns, key } = parseKey(spec);
  const lookupOptions = { ...options, ns, lng: SOURCE_LOCALE, fallbackLng: false };
  return i18n.exists(key, lookupOptions) ? i18n.t(key, lookupOptions) : null;
}

/** `href` with ?lang= set to `locale`, or without it for English, which those pages open in anyway. */
export function pageInLanguage(href, locale = current) {
  const [, path, search = "", hash = ""] = String(href).match(/^([^?#]*)(\?[^#]*)?(#.*)?$/);
  const query = new URLSearchParams(search);
  if (locale === SOURCE_LOCALE) query.delete("lang");
  else query.set("lang", locale);
  return `${path}${String(query) ? `?${query}` : ""}${hash}`;
}

function translateElement(element) {
  if (element.hasAttribute("data-i18n-page")) {
    const href = element.getAttribute("href");
    const localized = pageInLanguage(href);
    if (localized !== href) element.setAttribute("href", localized);
  }
  const options = optionsOf(element);
  if (!originalLang.has(element)) originalLang.set(element, element.getAttribute("lang"));
  let inEnglish = false;
  if (element.dataset.i18n) {
    const translated = lookup(element.dataset.i18n, options);
    if (translated == null) inEnglish = true;
    const text = translated ?? english(element.dataset.i18n, options);
    // Only write a change, so rewriting text doesn't wake the observer forever.
    if (text != null && element.textContent !== text) element.textContent = text;
  }
  for (const name of ATTRIBUTES) {
    const spec = element.getAttribute(`data-i18n-${name}`);
    if (!spec) continue;
    const translated = lookup(spec, options);
    if (translated == null) inEnglish = true;
    const text = translated ?? english(spec, options);
    if (text != null && element.getAttribute(name) !== text) element.setAttribute(name, text);
  }
  const lang = inEnglish && current !== SOURCE_LOCALE ? SOURCE_LOCALE : originalLang.get(element);
  if (lang == null) element.removeAttribute("lang");
  else if (element.getAttribute("lang") !== lang) element.setAttribute("lang", lang);
  return inEnglish;
}

/** Translates every tagged element in root (root included), or restores its English. Returns how many fell back. */
export function applyTranslations(root = globalThis.document) {
  if (!root?.querySelectorAll) return 0;
  const elements = [...(root.matches?.(SELECTOR) ? [root] : []), ...root.querySelectorAll(SELECTOR)];
  let fallbacks = 0;
  for (const element of elements) if (translateElement(element) && current !== SOURCE_LOCALE) fallbacks += 1;
  return fallbacks;
}

// Code keeps building English markup; this translates it as it lands.
function watch(root) {
  const MutationObserverImpl = globalThis.MutationObserver;
  if (observer || !MutationObserverImpl || !root?.documentElement) return;
  observer = new MutationObserverImpl((records) => {
    if (!i18n) return;
    for (const record of records) {
      if (record.type === "attributes") {
        translateElement(record.target);
        continue;
      }
      if (record.target.nodeType === 1 && record.target.matches(SELECTOR)) translateElement(record.target);
      for (const node of record.addedNodes) if (node.nodeType === 1) applyTranslations(node);
    }
  });
  observer.observe(root.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ["data-i18n", "data-i18n-options"] });
}

/**
 * Switches the interface language. Unknown locales, and packs that fail their
 * integrity check, leave the interface in English. Resolves to
 * { locale, report } where report lists the strings that fell back.
 */
export async function setInterfaceLanguage(locale, { root = globalThis.document, fetchImpl = globalThis.fetch } = {}) {
  const wanted = availableLocales().includes(locale) ? locale : SOURCE_LOCALE;
  let report = [];
  if (wanted === SOURCE_LOCALE) {
    current = SOURCE_LOCALE;
  } else {
    try {
      const [{ default: i18next }, { loadTrustedLocale }] = await Promise.all([
        import(I18NEXT_URL),
        import("./trust.js?v=0.1.0"),
      ]);
      const loaded = await loadTrustedLocale({ locale: wanted, baseUrl: LOCALES_BASE_URL, manifest: LOCALE_MANIFEST.files, fetchImpl });
      if (!i18n) {
        i18n = i18next.createInstance();
        await i18n.init({ lng: SOURCE_LOCALE, fallbackLng: SOURCE_LOCALE, resources: {}, interpolation: { escapeValue: false }, returnNull: true });
      }
      for (const [ns, strings] of Object.entries(loaded.english)) i18n.addResourceBundle(SOURCE_LOCALE, ns, strings, true, true);
      for (const [ns, strings] of Object.entries(loaded.bundles)) i18n.addResourceBundle(wanted, ns, strings, true, true);
      await i18n.changeLanguage(wanted);
      current = wanted;
      report = loaded.report;
    } catch (error) {
      console.warn(`[GISMap Online] Interface language ${wanted} is unavailable; staying in English.`, error);
      current = SOURCE_LOCALE;
    }
  }
  lastReport = report;
  const html = root?.documentElement;
  if (html) {
    html.lang = current;
    html.dir = current === SOURCE_LOCALE || !i18n ? "ltr" : i18n.dir(current);
  }
  applyTranslations(root);
  if (current !== SOURCE_LOCALE) watch(root);
  globalThis.dispatchEvent?.(new CustomEvent("gismap:interface-language", { detail: { locale: current, untranslated: report.length } }));
  return { locale: current, report };
}

/** The interface language in use. */
export function interfaceLanguage() {
  return current;
}

/** The locale for dates and numbers beside interface text: the interface language, or the browser's own locale in English. */
export function formatLocale() {
  return current === SOURCE_LOCALE ? undefined : current;
}

/** Strings that fell back to English on the last switch, for the missing-translation metric. */
export function untranslatedReport() {
  return [...lastReport];
}

/**
 * Text for code that builds interface strings:
 *   t("ns:key", { defaultValue: "{{count}} loaded", count: 3 })
 * The trusted translation when there is one, else the English, with {{name}}
 * placeholders filled from options either way. With a count, defaultValue_one is
 * the English for exactly one.
 */
export function t(spec, options = {}) {
  const translated = lookup(spec, options);
  if (translated != null) return translated;
  const fallback = (options.count === 1 && options.defaultValue_one) || options.defaultValue;
  return english(spec, options) ?? interpolate(fallback ?? parseKey(spec).key, options);
}

/**
 * Names an element from code: sets its text, or the attributes listed, and tags
 * it, so the name follows a later change of language.
 *   setLabel("ns:key", { defaultValue: "Hide map tools" }, button, "aria-label", "title")
 */
export function setLabel(spec, options, element, ...names) {
  const text = t(spec, options);
  const { defaultValue, defaultValue_one, ...values } = options;
  if (Object.keys(values).length) element.dataset.i18nOptions = JSON.stringify(values);
  for (const name of names.length ? names : ["text"]) {
    if (name === "text") { element.dataset.i18n = spec; element.textContent = text; }
    else { element.setAttribute(`data-i18n-${name}`, spec); element.setAttribute(name, text); }
  }
}

/** Applies the language chosen for this visit (?lang=, then saved). English needs no work. */
export function startInterfaceLanguage({ search = globalThis.location?.search || "", storage = globalThis.localStorage } = {}) {
  const locale = chooseLocale({ search, storage });
  if (locale === SOURCE_LOCALE) return Promise.resolve({ locale, report: [] });
  return setInterfaceLanguage(locale);
}
