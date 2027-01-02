// GISMap Online may be installed in a subfolder (example.com/app/), so its pages never
// link from the server root: "/examples/" written in a page becomes a path
// relative to that page ("../examples/"), which works at any install location.
import { posix } from "node:path";

// A value runs to its closing quote: a double-quoted link may hold ' (as in where=STATE = 'AZ').
const ROOT_LINK = /(\b(?:href|src|action|poster)\s*=\s*)(["'])(\/(?!\/)(?:(?!\2)[^\n])*)\2/g;

/**
 * `target` ("/examples/?x#y") as a link from the page at `page` ("discover/index.html").
 * It always climbs to the site folder first ("../discover/learn/", not "./learn/"): the
 * site's AI search index (/.well-known/search) reads a page's links as if the page were at
 * the top of the site, where "./learn/" is a 404 and extra "../" steps change nothing.
 */
export function relativeLink(page, target) {
  const [, path, rest = ""] = target.match(/^([^?#]*)(.*)$/);
  const climb = "../".repeat(posix.normalize(page).split("/").length - 1) || "./";
  return climb + path.replace(/^\/+/, "") + rest;
}

/** The page's HTML with every root link (href, src, action, poster) made relative. */
export function relativizeHtml(page, html) {
  return html.replace(ROOT_LINK, (_, attribute, quote, target) => `${attribute}${quote}${relativeLink(page, target)}${quote}`);
}

const RELATIVE_LINK = /(\b(?:href|src|action|poster)\s*=\s*)(["'])(\.{1,2}\/(?:(?!\2)[^\n])*)\2/g;

/** The reverse, for checks written against root paths: "../examples/" in `page` becomes "/examples/". */
export function rootLinksHtml(page, html) {
  const from = posix.dirname(page);
  return html.replace(RELATIVE_LINK, (_, attribute, quote, link) => {
    const [, path, rest = ""] = link.match(/^([^?#]*)(.*)$/);
    let target = `/${posix.normalize(posix.join(from === "." ? "" : from, path))}`.replace(/\/\.$/, "/");
    if (path.endsWith("/") && !target.endsWith("/")) target += "/";
    return `${attribute}${quote}${target.replace(/^\/\.\/?/, "/")}${rest}${quote}`;
  });
}
