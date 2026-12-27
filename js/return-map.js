// Field Mode is a page of its own, so opening it closes the map. The app leaves a
// copy of the map in this tab's session storage on the way out, and opens that copy
// when the person comes back. It is used once, and never leaves the tab.
const KEY = "gismap-online:return-map";
const APP_URL = new URL("../", import.meta.url).href;
export const FIELD_MODE_URL = new URL("../field/", import.meta.url).href;

const tabStorage = () => { try { return globalThis.sessionStorage ?? null; } catch { return null; } };
const withoutHash = (url) => { try { const page = new URL(url); page.hash = ""; return page.href; } catch { return ""; } };
const isFieldMode = (url) => withoutHash(url).split("?")[0] === FIELD_MODE_URL;

/** Keeps the map for the way back, with the colors its "skin" basemap is drawn in (`theme`). False when the tab cannot hold it (storage is blocked or full). */
export function rememberMap(project, { theme = null, href = globalThis.location?.href, storage = tabStorage() } = {}) {
  try {
    storage.setItem(KEY, JSON.stringify({ href, project, theme }));
    return true;
  } catch {
    forgetMap({ storage });
    return false;
  }
}

export function forgetMap({ storage = tabStorage() } = {}) {
  try { storage?.removeItem(KEY); } catch { /* Nothing was kept. */ }
}

/** The map this tab left for Field Mode, without using it up: { href, project, theme }, or null. */
export function rememberedMap({ storage = tabStorage() } = {}) {
  try {
    const kept = JSON.parse(storage.getItem(KEY));
    return kept?.project && typeof kept.href === "string" && kept.href.startsWith(APP_URL) ? kept : null;
  } catch { return null; }
}

/** The project to reopen when this page load is the way back from Field Mode, else null. Used once. */
export function takeReturnMap({ href = globalThis.location?.href, referrer = globalThis.document?.referrer ?? "", navigation = globalThis.performance?.getEntriesByType?.("navigation")?.[0]?.type, storage = tabStorage() } = {}) {
  const kept = rememberedMap({ storage });
  forgetMap({ storage });
  if (!kept || kept.href !== href) return null;
  return navigation === "back_forward" || (navigation !== "reload" && isFieldMode(referrer)) ? kept.project : null;
}

/**
 * How Field Mode goes back: "history" when the map is the page before this one (the browser
 * may still have it open), otherwise the address to open.
 */
export function wayBack({ referrer = globalThis.document?.referrer ?? "", entries = globalThis.history?.length ?? 1, storage = tabStorage() } = {}) {
  const kept = rememberedMap({ storage });
  if (kept && withoutHash(kept.href) === withoutHash(referrer) && entries > 1) return { history: true, href: kept.href };
  return { history: false, href: kept?.href ?? APP_URL };
}
