// Checks every translation pack in locales/ against its English source.
//
//   node scripts/validate-locales.mjs           check; exit 1 on any error (CI)
//   node scripts/validate-locales.mjs --write   also update trust records:
//                                               clean drafts become "checked",
//                                               failing strings drop to "machine"
//
// Errors: placeholders that differ from the English, a changed protected term
// (GeoJSON, ArcGIS, GISMap Online…), keys the English doesn't have, empty
// strings, unknown trust levels, and approved glossary terms not used.
// Warnings: proposed glossary terms not used, stale or missing trust records.
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { checkLocale, LOCALES_DIR, localeDirs, SOURCE_LOCALE, writeJsonText } from "./locale-tools.mjs";

const write = process.argv.includes("--write");
let errors = 0;
let warnings = 0;
for (const locale of localeDirs().filter((name) => name !== SOURCE_LOCALE)) {
  const { problems, trust } = await checkLocale(locale, { write });
  for (const { level, ns, key, message } of problems) {
    console.log(`${level === "error" ? "ERROR" : "WARN "} ${locale} ${ns}:${key}: ${message}`);
    if (level === "error") errors += 1;
    else warnings += 1;
  }
  if (write) writeFileSync(join(LOCALES_DIR, locale, "_trust.json"), writeJsonText(trust));
}
console.log(`\n${errors} error(s), ${warnings} warning(s)${write ? "; trust records updated" : ""}`);
if (errors) process.exitCode = 1;
