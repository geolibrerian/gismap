// Trusted translation layer for interface text.
//
// Sits between the static locale packs in /locales and i18next:
//   1. Each pack is checked against the SHA-256 recorded in locale-manifest.js,
//      which ships with the application code. A pack from a stale cache or a
//      half-finished deploy is refused, and the interface stays in English.
//   2. A string is dropped when its trust level is below the policy for its
//      namespace, or when the English it was translated from has changed.
//      i18next then falls back to English for that key.
//   3. What was dropped is reported, for the missing-translation metric.
//
// Works in browsers and in Node 20+ (scripts and tests use the same code).

export const TRUST = Object.freeze({
  machine: 0,   // raw LLM or machine output, or a string that failed a check
  checked: 1,   // passed placeholder, protected-term and glossary checks
  community: 2, // approved by a community reviewer
  verified: 3,  // approved by a native-speaking GIS professional
});

// The lowest trust a string needs before people see it. A wrong word in an
// analysis, a tool, an error or an export changes what someone thinks happened,
// so those need a person's review.
export const DEFAULT_POLICY = Object.freeze({
  default: TRUST.checked,
  namespaces: Object.freeze({
    analysis: TRUST.community,
    tools: TRUST.community,
    errors: TRUST.community,
    exports: TRUST.community,
  }),
});

export function minimumTrust(ns, policy = DEFAULT_POLICY) {
  return policy.namespaces?.[ns] ?? policy.default;
}

const PLURAL_SUFFIX = /_(zero|one|two|few|many|other)$/;

const hex = (buffer) => [...new Uint8Array(buffer)].map((b) => b.toString(16).padStart(2, "0")).join("");

/** SHA-256 of bytes or text, as lowercase hex. */
export async function sha256Hex(data) {
  const bytes = typeof data === "string" ? new TextEncoder().encode(data) : data;
  return hex(await globalThis.crypto.subtle.digest("SHA-256", bytes));
}

/** Short hash of an English string; a translation records the hash of the English it was made from. */
export async function sourceHash(text) {
  return (await sha256Hex(String(text))).slice(0, 12);
}

export function flatten(object, prefix = "", out = {}) {
  for (const [key, value] of Object.entries(object || {})) {
    const path = prefix ? `${prefix}.${key}` : key;
    if (value && typeof value === "object") flatten(value, path, out);
    else out[path] = value;
  }
  return out;
}

export function unflatten(flat) {
  const out = {};
  for (const [path, value] of Object.entries(flat)) {
    const parts = path.split(".");
    let node = out;
    for (const part of parts.slice(0, -1)) node = node[part] ??= {};
    node[parts.at(-1)] = value;
  }
  return out;
}

/**
 * The English key a translated key comes from. Languages have plural forms
 * English lacks (Arabic has _zero, _two, _few, _many), so "count_few" comes
 * from "count_other". Returns null for a key with no English source.
 */
export function sourceKeyFor(key, flatSource) {
  if (key in flatSource) return key;
  const match = key.match(PLURAL_SUFFIX);
  if (!match) return null;
  const other = `${key.slice(0, -match[0].length)}_other`;
  return other in flatSource ? other : null;
}

/**
 * Filter one namespace of one locale.
 *   strings: the translated namespace (nested JSON)
 *   trust:   { "<key>": { status, src, by?, at? } } for this namespace
 *   source:  the English namespace (nested JSON)
 * Returns { strings, dropped: [{ key, reason }] }.
 */
export async function applyTrustPolicy({ ns, strings, trust, source, policy = DEFAULT_POLICY }) {
  const min = minimumTrust(ns, policy);
  const flatSource = flatten(source);
  const kept = {};
  const dropped = [];
  for (const [key, value] of Object.entries(flatten(strings))) {
    const sourceKey = sourceKeyFor(key, flatSource);
    const meta = trust?.[key];
    let reason = null;
    if (!sourceKey) reason = "orphan";
    else if (!meta) reason = "no-trust-record";
    else if (!(meta.status in TRUST) || TRUST[meta.status] < min) reason = `below-policy:${meta.status}`;
    else if (meta.src !== await sourceHash(flatSource[sourceKey])) reason = "stale-source";
    if (reason) dropped.push({ key, reason });
    else kept[key] = value;
  }
  return { strings: unflatten(kept), dropped };
}

/** Where a pack is served from. The hash in the query keeps caches from serving an old pack. */
export function packUrl(baseUrl, file, sha) {
  return `${baseUrl}/${file}?v=${String(sha).slice(0, 12)}`;
}

/** Fetch a pack and refuse it unless its bytes match the manifest. */
export async function fetchVerifiedJson(url, expectedSha256, fetchImpl = globalThis.fetch) {
  if (!expectedSha256) throw new Error(`Locale pack ${url} is not in the manifest`);
  const response = await fetchImpl(url);
  if (!response.ok) throw new Error(`Locale pack ${url}: HTTP ${response.status}`);
  const buffer = await response.arrayBuffer();
  if (await sha256Hex(buffer) !== expectedSha256) throw new Error(`Locale pack ${url} failed its integrity check`);
  return JSON.parse(new TextDecoder().decode(buffer));
}

/**
 * Load every namespace a locale has, verified and filtered, ready for
 * i18next.addResourceBundle. The English source is loaded from the same
 * manifest, so stale translations can be found.
 *   manifest: { "<locale>/<ns>.json": "<sha256>", ... } (LOCALE_MANIFEST.files)
 * Returns { bundles: { ns: strings }, english: { ns: strings }, report: [{ ns, key, reason }] }.
 */
export async function loadTrustedLocale({ locale, baseUrl, manifest, policy = DEFAULT_POLICY, fetchImpl = globalThis.fetch }) {
  const get = (file) => fetchVerifiedJson(packUrl(baseUrl, file, manifest[file]), manifest[file], fetchImpl);
  const namespaces = Object.keys(manifest)
    .map((file) => file.match(new RegExp(`^${locale.replace(/[-]/g, "\\-")}/([\\w-]+)\\.json$`))?.[1])
    .filter((ns) => ns && ns !== "_trust");
  const trustAll = await get(`${locale}/_trust.json`);
  const bundles = {};
  const english = {};
  const report = [];
  for (const ns of namespaces) {
    if (!manifest[`en/${ns}.json`]) continue; // no English source: nothing to translate
    const [strings, source] = await Promise.all([get(`${locale}/${ns}.json`), get(`en/${ns}.json`)]);
    const result = await applyTrustPolicy({ ns, strings, trust: trustAll[ns] ?? {}, source, policy });
    bundles[ns] = result.strings;
    english[ns] = source;
    report.push(...result.dropped.map((entry) => ({ ns, ...entry })));
  }
  return { bundles, english, report };
}
