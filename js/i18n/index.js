// Interface language.
//
// English is in the page itself, so English visitors download nothing extra.
// For another language, i18next and that language's packs load on demand. The
// trust layer (trust.js) drops any string that hasn't earned its trust level or
// whose English has changed, and those elements keep their English, marked
// lang="en" so screen readers pronounce them correctly.
//
// Markup: data-i18n="ns:key" sets the text; data-i18n-aria-label,
// data-i18n-title and data-i18n-placeholder set those attributes. The
// namespace defaults to "common". tests/i18n-markup.test.mjs keeps the English
// in index.html identical to locales/en.
import { LOCALE_MANIFEST } from "./locale-manifest.js?v=3a56d49e07e3";

export const SOURCE_LOCALE = "en";
export const INTERFACE_LANGUAGE_KEY = "gismap-online:interface-language:v1";
export const LOCALES_BASE_URL = new URL("../../locales", import.meta.url).href;
const I18NEXT_URL = "../vendor/i18next-27.2.11.js";
const ATTRIBUTES = Object.freeze(["aria-label", "title", "placeholder"]);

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
const originals = new WeakMap();

function remember(element) {
  if (originals.has(element)) return originals.get(element);
  const saved = { text: element.textContent, lang: element.getAttribute("lang"), attributes: {} };
  for (const name of ATTRIBUTES) saved.attributes[name] = element.getAttribute(name);
  originals.set(element, saved);
  return saved;
}

// Markup strings are plain text: a trusted string from this locale's own
// bundle, or null. i18next's English fallback is not used here.
function lookup(spec) {
  if (!i18n || current === SOURCE_LOCALE) return null;
  const { ns, key } = parseKey(spec);
  const text = i18n.getResource(current, ns, key);
  return typeof text === "string" ? text : null;
}

// The English for a key. An element copied from translated markup (the
// mobile menu is cloned from the desktop one) remembers translated text, so
// the English catalog wins when it is loaded.
function english(spec, fallback) {
  const { ns, key } = parseKey(spec);
  const text = i18n?.getResource(SOURCE_LOCALE, ns, key);
  return typeof text === "string" ? text : fallback;
}

/** Translates every tagged element under root, or restores its English. Returns how many strings fell back. */
export function applyTranslations(root = globalThis.document) {
  if (!root?.querySelectorAll) return 0;
  const selector = ["[data-i18n]", ...ATTRIBUTES.map((name) => `[data-i18n-${name}]`)].join(",");
  let fallbacks = 0;
  for (const element of root.querySelectorAll(selector)) {
    const saved = remember(element);
    let inEnglish = false;
    if (element.dataset.i18n) {
      const text = lookup(element.dataset.i18n);
      element.textContent = text ?? english(element.dataset.i18n, saved.text);
      if (text == null) inEnglish = true;
    }
    for (const name of ATTRIBUTES) {
      const spec = element.getAttribute(`data-i18n-${name}`);
      if (!spec) continue;
      const text = lookup(spec);
      if (text != null) element.setAttribute(name, text);
      else {
        inEnglish = true;
        const value = english(spec, saved.attributes[name]);
        if (value == null) element.removeAttribute(name);
        else element.setAttribute(name, value);
      }
    }
    if (inEnglish && current !== SOURCE_LOCALE) {
      element.setAttribute("lang", SOURCE_LOCALE);
      fallbacks += 1;
    } else if (saved.lang == null) element.removeAttribute("lang");
    else element.setAttribute("lang", saved.lang);
  }
  return fallbacks;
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
  globalThis.dispatchEvent?.(new CustomEvent("gismap:interface-language", { detail: { locale: current, untranslated: report.length } }));
  return { locale: current, report };
}

/** The interface language in use. */
export function interfaceLanguage() {
  return current;
}

/** Strings that fell back to English on the last switch, for the missing-translation metric. */
export function untranslatedReport() {
  return [...lastReport];
}

/**
 * Text for code that builds interface strings: t("ns:key", { defaultValue: "English" }).
 * Returns the translation when one is trusted, else defaultValue (the English).
 */
export function t(spec, options = {}) {
  const { ns, key } = parseKey(spec);
  if (i18n && current !== SOURCE_LOCALE && i18n.exists(key, { ...options, ns, lng: current, fallbackLng: false })) {
    return i18n.t(key, { ...options, ns, lng: current, fallbackLng: false });
  }
  if (i18n?.exists(key, { ...options, ns, lng: SOURCE_LOCALE })) return i18n.t(key, { ...options, ns, lng: SOURCE_LOCALE });
  return options.defaultValue ?? key;
}

/** Applies the language chosen for this visit (?lang=, then saved). English needs no work. */
export function startInterfaceLanguage({ search = globalThis.location?.search || "", storage = globalThis.localStorage } = {}) {
  const locale = chooseLocale({ search, storage });
  if (locale === SOURCE_LOCALE) return Promise.resolve({ locale, report: [] });
  return setInterfaceLanguage(locale);
}
