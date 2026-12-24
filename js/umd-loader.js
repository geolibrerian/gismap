// Loads a UMD library (Turf, H3, ECharts, MapLibre…) as a global without the page's AMD loader seeing it.
//
// The ArcGIS Maps SDK puts an AMD `define` on the page. A UMD file run from a script tag
// registers with it as an unnamed module, and the SDK's loader gives that module to
// whichever of its own files arrives next: a layer then gets H3 where it expected one of
// its classes ("r is not a constructor"), and the library's global is never set. Hiding
// `define` while a script tag loads leaves a gap whenever two loads overlap, so the file
// runs here with its own CommonJS `module` instead and the page's `define` is not touched.

const pending = new Map();

async function run({ url, name, ready, failure, fetchImpl, extendsGlobal }) {
  try {
    const response = await fetchImpl(url);
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const source = await response.text();
    const code = `${source}\n//# sourceURL=${url}`;
    const module = { exports: {} };
    if (extendsGlobal) new Function("define", code).call(globalThis, undefined);
    else new Function("module", "exports", "define", code).call(globalThis, module, module.exports, undefined);
    const library = extendsGlobal ? globalThis[name] : module.exports;
    if (!ready(library)) throw new Error("The file did not provide the library.");
    globalThis[name] = library;
    return library;
  } catch (cause) {
    throw new Error(failure, { cause });
  }
}

/**
 * The library at `url`, also set as globalThis[name]. It loads once; a failed load can be
 * tried again. `ready(value)` says whether a value really is the library. `extendsGlobal`
 * is for a plugin that adds itself to the global `name` instead of exporting (d3-sankey).
 */
export function loadUmdLibrary({ url, name, ready, failure, fetchImpl = globalThis.fetch, extendsGlobal = false }) {
  if (ready(globalThis[name])) return Promise.resolve(globalThis[name]);
  if (!pending.has(url)) pending.set(url, run({ url, name, ready, failure, fetchImpl, extendsGlobal }).finally(() => pending.delete(url)));
  return pending.get(url);
}
