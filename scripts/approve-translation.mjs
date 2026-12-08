// Records a person's decision about translated strings in locales/<locale>/_trust.json.
//
//   node scripts/approve-translation.mjs <locale> <namespace> <key|prefix.*|*> --status <level> --by "<name>"
//
//   --status community   a community reviewer approved it
//   --status verified    a native-speaking GIS professional approved it
//   --status machine     a new draft was written for the current English
//
// The record is tied to the English as it is now, so a later edit to the
// English sends the string back to English until it is reviewed again.
// Strings that fail the automated checks cannot be approved.
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { flatten, sourceHash, sourceKeyFor } from "../js/i18n/trust.js";
import { checkString, loadGlossary, LOCALES_DIR, readJson, readTrust, SOURCE_LOCALE, writeJsonText } from "./locale-tools.mjs";

const [locale, ns, pattern] = process.argv.slice(2);
const option = (name) => { const index = process.argv.indexOf(`--${name}`); return index > 0 ? process.argv[index + 1] : undefined; };
const status = option("status");
const by = option("by");
const STATUSES = ["machine", "community", "verified"];

if (!locale || !ns || !pattern || !STATUSES.includes(status) || (status !== "machine" && !by)) {
  console.error('Usage: node scripts/approve-translation.mjs <locale> <namespace> <key|prefix.*|*> --status community|verified|machine --by "<name>"');
  process.exit(2);
}
if (locale === SOURCE_LOCALE) {
  console.error("English is the source; it has no trust records.");
  process.exit(2);
}

const glossary = loadGlossary();
const source = flatten(readJson(join(LOCALES_DIR, SOURCE_LOCALE, `${ns}.json`)));
const strings = flatten(readJson(join(LOCALES_DIR, locale, `${ns}.json`)));
const matches = (key) => pattern === "*" || key === pattern || (pattern.endsWith(".*") && key.startsWith(pattern.slice(0, -1)));
const trust = readTrust(locale);
const records = trust[ns] ??= {};
const today = new Date().toISOString().slice(0, 10);
let changed = 0;
let refused = 0;

for (const [key, translated] of Object.entries(strings)) {
  if (!matches(key)) continue;
  const sourceKey = sourceKeyFor(key, source);
  if (!sourceKey) { console.log(`skip ${ns}:${key}: not in the English source`); refused += 1; continue; }
  const { errors } = checkString({ english: source[sourceKey], translated, locale, glossary });
  if (errors.length && status !== "machine") { console.log(`refused ${ns}:${key}: ${errors.join("; ")}`); refused += 1; continue; }
  records[key] = { status, src: await sourceHash(source[sourceKey]), ...(by ? { by } : {}), ...(status === "machine" ? {} : { at: today }) };
  changed += 1;
}
writeFileSync(join(LOCALES_DIR, locale, "_trust.json"), writeJsonText(trust));
console.log(`${changed} string(s) recorded as ${status}${refused ? `, ${refused} refused` : ""}. Run scripts/build-locale-manifest.mjs next.`);
if (!changed) process.exitCode = 1;
