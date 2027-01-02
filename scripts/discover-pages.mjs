// The Discover pages in other languages.
//
// Each English page (discover/**/index.html) is hand-written and is also the
// template for its translations: this takes its text out piece by piece, puts in
// the translation from scripts/discover-locales/<lang>.json, and points its links
// at the same language where that page exists. Layout, ids and links therefore
// can't drift from the English.
//
// A catalog maps the exact English to its translation, so when the English
// changes the old translation no longer matches: the page shows the new English
// (marked lang="en") and tests/discover-languages.test.mjs names what to
// translate. Inline tags are numbered, in the order they open:
//   English  Read <a href="/guides/">the guides</a>.   key  Read <1>the guides</1>.
// A translation may move <1>…</1> but must keep every number.
// The catalogs are machine drafts that pass the protected-term checks; no person
// has reviewed them yet.
import { rootLinksHtml } from "./relative-links.mjs";

/** Each Discover page's path, in English and in each language. */
export const DISCOVER_PATHS = Object.freeze([
  { en: "/discover/", es: "/es/descubrir/", "pt-BR": "/pt-br/descobrir/", fr: "/fr/decouvrir/" },
  { en: "/discover/examples/3d-strata/", es: "/es/descubrir/ejemplos/estratos-3d/", "pt-BR": "/pt-br/descobrir/exemplos/estratos-3d/", fr: "/fr/decouvrir/exemples/strates-3d/" },
  { en: "/discover/engines/", es: "/es/descubrir/motores/", "pt-BR": "/pt-br/descobrir/motores/", fr: "/fr/decouvrir/moteurs/" },
  { en: "/discover/learn/", es: "/es/descubrir/aprender/", "pt-BR": "/pt-br/descobrir/aprender/", fr: "/fr/decouvrir/apprendre/" },
  { en: "/discover/ai/", es: "/es/descubrir/ia/", "pt-BR": "/pt-br/descobrir/ia/", fr: "/fr/decouvrir/ia/" },
  { en: "/discover/ai/publish-with-gismap-si/", es: "/es/descubrir/ia/publicar-con-gismap-si/", "pt-BR": "/pt-br/descobrir/ia/publicar-com-gismap-si/", fr: "/fr/decouvrir/ia/publier-avec-gismap-si/" },
  { en: "/discover/data/", es: "/es/descubrir/datos/", "pt-BR": "/pt-br/descobrir/dados/", fr: "/fr/decouvrir/donnees/" },
  { en: "/discover/demos/", es: "/es/descubrir/demostraciones/", "pt-BR": "/pt-br/descobrir/demonstracoes/", fr: "/fr/decouvrir/demonstrations/" },
  { en: "/discover/embed/", es: "/es/descubrir/insertar/", "pt-BR": "/pt-br/descobrir/incorporar/", fr: "/fr/decouvrir/integrer/" },
  { en: "/discover/save-share/", es: "/es/descubrir/guardar-compartir/", "pt-BR": "/pt-br/descobrir/salvar-compartilhar/", fr: "/fr/decouvrir/enregistrer-partager/" },
  { en: "/discover/news/", es: "/es/descubrir/novedades/", "pt-BR": "/pt-br/descobrir/novidades/", fr: "/fr/decouvrir/nouveautes/" },
  { en: "/discover/about/", es: "/es/descubrir/acerca-de/", "pt-BR": "/pt-br/descobrir/sobre/", fr: "/fr/decouvrir/a-propos/" },
  { en: "/discover/about/silas-toms/", es: "/es/descubrir/acerca-de/silas-toms/", "pt-BR": "/pt-br/descobrir/sobre/silas-toms/", fr: "/fr/decouvrir/a-propos/silas-toms/" },
  { en: "/discover/get-involved/", es: "/es/descubrir/participar/", "pt-BR": "/pt-br/descobrir/participar/", fr: "/fr/decouvrir/participer/" },
].map(Object.freeze));

/** The languages of the Discover pages, each named in itself. */
export const DISCOVER_LANGUAGES = Object.freeze([["en", "English"], ["es", "Español"], ["pt-BR", "Português (Brasil)"], ["fr", "Français"]]);

const INLINE = new Set(["a", "abbr", "b", "br", "code", "em", "i", "kbd", "mark", "s", "small", "span", "strong", "sub", "sup", "time", "wbr"]);
const VOID = new Set(["br", "wbr", "img", "hr", "input", "source", "meta", "link"]);
const OPAQUE = new Set(["script", "style", "svg", "pre"]);
const TEXT_ATTRIBUTES = /(\s(?:alt|aria-label|title|placeholder)=")([^"]*)(")/g;
const META = /(<meta (?:name|property)="(?:description|og:title|og:description|twitter:title|twitter:description)" content=")([^"]*)(">)/g;
const hasLetters = (text) => /\p{L}/u.test(text.replace(/&#?\w+;/g, " "));
const tagName = (tag) => tag.match(/^<\/?([a-z][\w-]*)/i)?.[1].toLowerCase();

/** HTML as tags, text, and whole elements whose content is never translated. */
function tokenize(html) {
  const tokens = [];
  const pattern = /<!--[\s\S]*?-->|<\/?[a-z](?:"[^"]*"|'[^']*'|[^'">])*>/gi;
  let end = 0;
  for (let match; (match = pattern.exec(html));) {
    if (match.index > end) tokens.push({ text: html.slice(end, match.index) });
    const name = tagName(match[0]);
    end = pattern.lastIndex;
    if (OPAQUE.has(name) && match[0][1] !== "/") {
      const close = html.indexOf(`</${name}>`, end);
      end = pattern.lastIndex = close < 0 ? html.length : close + name.length + 3;
      tokens.push({ opaque: html.slice(match.index, end) });
    } else tokens.push(name ? { tag: match[0], name, close: match[0][1] === "/" } : { opaque: match[0] });
  }
  if (end < html.length) tokens.push({ text: html.slice(end) });
  return tokens;
}

/** A run of inline tokens with its text passed through `translate`. */
function mapRun(tokens, translate) {
  // Group the run into its top-level pieces.
  const pieces = [];
  let depth = 0;
  for (const token of tokens) {
    if (depth === 0) pieces.push([token]); else pieces.at(-1).push(token);
    if (token.tag && !VOID.has(token.name)) depth = Math.max(0, depth + (token.close ? -1 : 1));
  }
  const source = (list) => list.map((token) => token.text ?? token.tag ?? token.opaque).join("");
  // Siblings with no words between them (links in a row) are translated one by one.
  if (!pieces.some(([first]) => first.text && hasLetters(first.text))) {
    return pieces.map((piece) => {
      if (piece.length < 3 || piece[0].name === "code") return source(piece);
      return source([piece[0]]) + mapRun(piece.slice(1, -1), translate) + source([piece.at(-1)]);
    }).join("");
  }
  const tags = [];
  const open = [];
  const key = tokens.map((token) => {
    if (token.text != null) return token.text;
    if (token.close) return `</${open.pop()}>`;
    tags.push(token);
    if (VOID.has(token.name)) return `<${tags.length}/>`;
    open.push(tags.length);
    return `<${tags.length}>`;
  }).join("");
  const [, before, body, after] = key.match(/^(\s*)([\s\S]*?)(\s*)$/);
  const translated = translate(body);
  const filled = (translated ?? `<span lang="en">${body}</span>`).replace(/<(\/?)(\d+)(\/?)>/g, (_, close, number) => (close ? `</${tags[number - 1].name}>` : tags[number - 1].tag));
  return before + filled + after;
}

/**
 * The page's <main>, title and descriptions with each piece of text passed
 * through `translate(english)`. null keeps the English, marked lang="en".
 */
export function mapPageText(html, translate) {
  const plain = (text) => (hasLetters(text) ? translate(text) ?? text : text);
  const start = html.indexOf("<main");
  const end = html.indexOf("</main>");
  if (start < 0 || end < 0) throw new Error("The page has no <main>.");
  const head = html.slice(0, start)
    .replace(/(<title>)([^<]*)(<\/title>)/, (_, open, text, close) => open + plain(text) + close)
    .replace(META, (_, open, text, close) => open + plain(text) + close);
  let main = "";
  let run = [];
  const flush = () => { main += mapRun(run, translate); run = []; };
  for (const token of tokenize(html.slice(start, end))) {
    if (token.text != null || (token.tag && INLINE.has(token.name))) { run.push(token); continue; }
    flush();
    main += token.tag ?? token.opaque;
  }
  flush();
  return head + main.replace(/<[a-z](?:"[^"]*"|'[^']*'|[^'">])*>/gi, (tag) => tag.replace(TEXT_ATTRIBUTES, (_, open, text, close) => open + plain(text) + close)) + html.slice(end);
}

/** Every distinct piece of English on a page, in order. */
export function pageText(html) {
  const found = new Set();
  mapPageText(html, (text) => { found.add(text); return text; });
  return [...found];
}

/** The language switch's entries for a Discover page (English path): [[lang, name, path]]. */
export function discoverVersions(path) {
  const paths = DISCOVER_PATHS.find((entry) => entry.en === path);
  return paths ? DISCOVER_LANGUAGES.map(([lang, name]) => [lang, name, paths[lang]]) : [];
}

/** The hreflang links for a Discover page (English path), x-default last. */
export const discoverAlternates = (path) => [...discoverVersions(path).map(([lang, , href]) => [lang, href]), ["x-default", path]]
  .map(([lang, href]) => `<link rel="alternate" hreflang="${lang}" href="https://gismap.online${href}">`).join("");

/**
 * A Discover page in another language, with root links.
 * `localize(path)` gives the same page in that language, or null; `appHref`
 * opens a link into the application in it.
 */
export function translateDiscoverPage({ path, html, lang, catalog, localize, appHref, header, footer }) {
  const here = DISCOVER_PATHS.find((entry) => entry.en === path)[lang];
  let page = mapPageText(rootLinksHtml(`${path.slice(1)}index.html`, html), (english) => catalog[english] ?? null);
  // Structured data repeats the title, the description and the questions, without inline tags.
  // An @id names the same person or product in every language, so it stays.
  const plain = (text) => text.replace(/<\/?\d+\/?>/g, "").replaceAll("&amp;", "&");
  const plainCatalog = new Map(Object.entries(catalog).map(([english, translated]) => [plain(english), plain(translated)]));
  const address = `https://gismap.online${path}`;
  page = page.replace(/(<script type="application\/ld\+json">)([\s\S]*?)(<\/script>)/, (_, open, json, close) => {
    const translate = (value) => {
      if (Array.isArray(value)) return value.map(translate);
      if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([key, entry]) => [key, key === "@id" ? entry : translate(entry)]));
      if (typeof value !== "string") return value;
      if (value === address || value.startsWith(`${address}#`)) return `https://gismap.online${here}${value.slice(address.length)}`;
      return plainCatalog.get(value) ?? value;
    };
    return open + JSON.stringify(translate(JSON.parse(json))).replace(/</g, "\\u003c") + close;
  });
  page = page
    .replace(/<html lang="en">/, `<html lang="${lang}">`)
    .replace(/(<link rel="canonical" href="|<meta property="og:url" content=")[^"]*"/g, (_, open) => `${open}https://gismap.online${here}"`)
    .replace(/(?:<a class="skip"[^>]*>[^<]*<\/a>\s*)?<header class="site-header">[\s\S]*?<\/header>/, () => header)
    .replace(/<footer class="site-footer">[\s\S]*?<\/footer>/, () => footer);
  const start = page.indexOf("<main");
  const end = page.indexOf("</main>");
  const main = page.slice(start, end).replace(/<a\b(?:"[^"]*"|'[^']*'|[^'">])*>/g, (tag) => {
    const href = tag.match(/\shref="([^"]*)"/)?.[1];
    if (!href || href.startsWith("#")) return tag;
    const to = (target, extra = "") => tag.replace(/\shref="[^"]*"/, () => ` href="${target}"${extra}`);
    if (!/^(?:\/(?!\/)|https:\/\/gismap\.online\/)/.test(href)) return tag;
    const raw = href.replaceAll("&amp;", "&");
    const app = appHref(raw);
    if (app !== raw) return to(app.replaceAll("&", "&amp;"));
    const [, target, rest] = href.match(/^([^?#]*)(.*)$/);
    const local = localize(target);
    if (local) return to(local + rest);
    // The page it opens is in English.
    return /\shreflang=/.test(tag) || !target.endsWith("/") ? tag : to(href, ' hreflang="en"');
  });
  return page.slice(0, start) + main + page.slice(end);
}
