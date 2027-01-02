// Shared by validate-locales.mjs, approve-translation.mjs and
// build-locale-manifest.mjs: reading packs, and the checks a translation must
// pass before it can be trusted.
import { readdirSync, readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { flatten, sourceHash, sourceKeyFor, TRUST } from "../js/i18n/trust.js";

export const ROOT = new URL("..", import.meta.url).pathname;
export const LOCALES_DIR = join(ROOT, "locales");
export const SOURCE_LOCALE = "en";

export const readJson = (file) => JSON.parse(readFileSync(file, "utf8"));
export const writeJsonText = (value) => `${JSON.stringify(value, null, 2)}\n`;

export function localeDirs(dir = LOCALES_DIR) {
  return readdirSync(dir, { withFileTypes: true }).filter((entry) => entry.isDirectory()).map((entry) => entry.name).sort();
}

export function namespacesOf(locale, dir = LOCALES_DIR) {
  return readdirSync(join(dir, locale))
    .filter((file) => file.endsWith(".json") && file !== "_trust.json")
    .map((file) => file.slice(0, -5))
    .sort();
}

export function loadGlossary(dir = join(ROOT, "glossary")) {
  return {
    protectedTerms: [...readJson(join(dir, "protected-terms.json")).terms].sort((a, b) => b.length - a.length),
    terms: readJson(join(dir, "gis-terminology.json")).terms,
  };
}

export function readTrust(locale, dir = LOCALES_DIR) {
  const file = join(dir, locale, "_trust.json");
  return existsSync(file) ? readJson(file) : {};
}

// i18next interpolation ({{name}}, {{name, number}}) and nesting ($t(key)).
export function placeholders(text) {
  const found = new Set();
  for (const match of String(text).matchAll(/\{\{\s*([\w.-]+)[^}]*\}\}/g)) found.add(`{{${match[1]}}}`);
  for (const match of String(text).matchAll(/\$t\(([^)]*)\)/g)) found.add(`$t(${match[1]})`);
  return [...found].sort();
}

// Protected terms in a string, longest first, so "ArcGIS REST" is not also
// counted as "ArcGIS".
export function protectedTermsIn(text, protectedTerms) {
  let rest = String(text);
  const found = [];
  for (const term of protectedTerms) {
    if (!rest.includes(term)) continue;
    found.push(term);
    rest = rest.split(term).join(" ");
  }
  return found;
}

const escape = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * Check one translated string against its English source.
 * Returns { errors: [], warnings: [] } of plain-language messages.
 */
export function checkString({ english, translated, locale, glossary }) {
  const errors = [];
  const warnings = [];
  if (typeof translated !== "string" || !translated.trim()) errors.push("empty translation");
  const want = placeholders(english).join(" ");
  const got = placeholders(translated).join(" ");
  if (want !== got) errors.push(`placeholders differ: English has [${want}], translation has [${got}]`);
  for (const term of protectedTermsIn(english, glossary.protectedTerms)) {
    if (!String(translated).includes(term)) errors.push(`protected term "${term}" must stay unchanged`);
  }
  const lower = String(translated).toLocaleLowerCase(locale);
  // A placeholder's name, such as {{layer}}, is not a word of the sentence.
  const words = String(english).replace(/\{\{[^}]*\}\}/g, " ");
  for (const [term, entry] of Object.entries(glossary.terms)) {
    const forms = [entry[locale] ?? entry[locale.split("-")[0]]].flat().filter(Boolean);
    if (!forms.length || !new RegExp(`\\b${escape(term)}s?\\b`, "i").test(words)) continue;
    if (forms.some((form) => lower.includes(form.toLocaleLowerCase(locale)))) continue;
    const message = `glossary: "${term}" should be ${forms.map((form) => `"${form}"`).join(" or ")}`;
    (entry.status === "approved" ? errors : warnings).push(message);
  }
  return { errors, warnings };
}

/**
 * Check a whole locale and work out the trust records it should have.
 * write: promote clean, current machine drafts to "checked", demote failing
 * strings to "machine", add missing records as "machine" and drop records for
 * keys that no longer exist. People's reviews (community, verified) are never
 * raised here, and a stale string is never refreshed: a new draft is recorded
 * with approve-translation.mjs --status machine, a review with community or
 * verified.
 * Returns { problems: [{ level, ns, key, message }], trust }.
 */
export async function checkLocale(locale, { dir = LOCALES_DIR, glossary = loadGlossary(), write = false } = {}) {
  const problems = [];
  const add = (level, ns, key, message) => problems.push({ level, ns, key, message });
  const trust = structuredClone(readTrust(locale, dir));
  for (const ns of namespacesOf(locale, dir)) {
    const englishFile = join(dir, SOURCE_LOCALE, `${ns}.json`);
    if (!existsSync(englishFile)) {
      add("error", ns, "*", `no English source locales/${SOURCE_LOCALE}/${ns}.json`);
      continue;
    }
    const source = flatten(readJson(englishFile));
    const strings = flatten(readJson(join(dir, locale, `${ns}.json`)));
    const records = trust[ns] ??= {};
    for (const [key, translated] of Object.entries(strings)) {
      const sourceKey = sourceKeyFor(key, source);
      if (!sourceKey) {
        add("error", ns, key, "key is not in the English source");
        continue;
      }
      const result = checkString({ english: source[sourceKey], translated, locale, glossary });
      result.errors.forEach((message) => add("error", ns, key, message));
      result.warnings.forEach((message) => add("warning", ns, key, message));
      const hash = await sourceHash(source[sourceKey]);
      const record = records[key];
      if (!record) {
        if (write) records[key] = { status: result.errors.length ? "machine" : "checked", src: hash };
        else add("warning", ns, key, "no trust record (shown in English); run validate:write");
        continue;
      }
      if (!(record.status in TRUST)) {
        add("error", ns, key, `unknown trust status "${record.status}"`);
        continue;
      }
      const stale = record.src !== hash;
      if (stale) add("warning", ns, key, `English changed since this was ${record.status}; shown in English until re-reviewed`);
      if (!write) continue;
      if (result.errors.length && record.status !== "machine") records[key] = { status: "machine", src: record.src };
      else if (!result.errors.length && !stale && record.status === "machine") records[key] = { status: "checked", src: hash };
    }
    for (const key of Object.keys(records)) {
      if (key in strings) continue;
      if (write) delete records[key];
      else add("warning", ns, key, "trust record for a key the pack does not have");
    }
  }
  return { problems, trust };
}

const decodeEntities = (text) => text.replace(/\\'/g, "'").replace(/\\"/g, "\"").replace(/&quot;/g, "\"").replace(/&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
const literal = (text) => !/\$\{/.test(text);

/**
 * Every place a file pairs a translation key with its English, in the forms
 * the interface code uses:
 *   <tag data-i18n="ns:key" data-i18n-options='{"count":0}'>English</tag>
 *   <tag aria-label="English" data-i18n-aria-label="ns:key">  (title, placeholder, label too)
 *   t("ns:key", { defaultValue: "English" })
 *   ['ns:key', 'English']  (lists that build markup)
 *   setAttribute('aria-label', 'English'); node.dataset.i18nAriaLabel = 'ns:key'
 * Returns { pairs: [{ spec, english, options }], specs, mentions }: specs are
 * the keys markup and t() use; mentions are any other quoted "ns:key" strings
 * (such as a key chosen in code), which may also be unrelated text.
 */
export function extractTaggedStrings(text, namespaces = namespacesOf(SOURCE_LOCALE)) {
  const pairs = [];
  const specs = new Set();
  const mentions = new Set();
  const known = (spec) => namespaces.includes(spec.includes(":") ? spec.slice(0, spec.indexOf(":")) : "common");
  const add = (spec, english, options = {}) => {
    if (!literal(spec) || !known(spec)) return;
    specs.add(spec);
    if (english != null && literal(english)) pairs.push({ spec, english: decodeEntities(english), options });
  };
  for (const match of text.matchAll(/<(\w+)\b([^<>]*?)\sdata-i18n="([^"]+)"([^<>]*)>([^<]*?)<\/\1>/g)) {
    const attrs = `${match[2]} ${match[4]}`;
    let options = {};
    const raw = attrs.match(/data-i18n-options='([^']*)'/)?.[1];
    if (raw && literal(raw)) options = JSON.parse(raw);
    add(match[3], match[5], options);
  }
  for (const [tag] of text.matchAll(/<\w+\b[^<>]*>/g)) {
    for (const [, name, spec] of tag.matchAll(/\sdata-i18n-(aria-label|title|placeholder|label)="([^"]+)"/g)) {
      add(spec, tag.match(new RegExp(`\\s${name}="([^"]*)"`))?.[1]);
    }
  }
  for (const [, spec, english] of text.matchAll(/\b(?:t|setLabel)\(\s*["']([\w-]+:[\w.-]+)["']\s*,\s*\{\s*defaultValue:\s*"((?:[^"\\]|\\.)*)"/g)) add(spec, english);
  for (const [, spec, english] of text.matchAll(/['"]([\w-]+:[\w.-]+)['"]\s*,\s*'((?:[^'\\]|\\.)*)'\s*\]/g)) add(spec, english);
  for (const [, english, spec] of text.matchAll(/setAttribute\('aria-label', '([^']+)'\);?\s*\w+\.dataset\.i18nAriaLabel = '([^']+)'/g)) add(spec, english);
  for (const [, spec] of text.matchAll(/["']([\w-]+:[\w.-]+)["']/g)) if (known(spec)) mentions.add(spec);
  for (const [, spec] of text.matchAll(/data-i18n(?:-[\w-]+)?="([^"$]+)"/g)) if (known(spec)) specs.add(spec);
  for (const [, spec] of text.matchAll(/\b(?:t|setLabel)\(\s*["']([^"']+)["']/g)) if (known(spec)) specs.add(spec);
  return { pairs, specs, mentions };
}
