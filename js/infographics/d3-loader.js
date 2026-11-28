// The vendored D3 bundle (7.9.0) and d3-sankey (0.12.3), loaded only when an
// infographic needs them. Both are UMD scripts: in the page they attach to
// globalThis.d3; Node tests load the same files with loadD3ForNode.

export const D3_URL = new URL("../vendor/d3-7.9.0.min.js", import.meta.url).href;
export const D3_SANKEY_URL = new URL("../vendor/d3-sankey-0.12.3.min.js", import.meta.url).href;

const pending = new Map();

function loadScript(url, ready, failure, documentRef) {
  if (ready()) return Promise.resolve(ready());
  if (!pending.has(url)) pending.set(url, new Promise((resolve, reject) => {
    // The ArcGIS loader defines an AMD `define`, which would keep the bundle off globalThis.
    const amd = globalThis.define?.amd;
    if (amd) delete globalThis.define.amd;
    const restore = () => { if (amd) globalThis.define.amd = amd; };
    const script = documentRef.createElement("script");
    script.src = url;
    script.onload = () => { restore(); const value = ready(); if (value) resolve(value); else { pending.delete(url); reject(new Error(failure)); } };
    script.onerror = () => { restore(); pending.delete(url); reject(new Error(failure)); };
    documentRef.head.append(script);
  }));
  return pending.get(url);
}

/** D3 with d3.sankey, in the page. */
export async function loadD3(documentRef = globalThis.document) {
  await loadScript(D3_URL, () => (globalThis.d3?.geoPath && globalThis.d3?.chordDirected ? globalThis.d3 : null), "D3 could not load.", documentRef);
  // d3-sankey's UMD build adds itself to the global d3 it finds.
  return loadScript(D3_SANKEY_URL, () => (globalThis.d3?.sankey ? globalThis.d3 : null), "The Sankey layout could not load.", documentRef);
}

/** The same vendored files in Node, for tests. Returns a d3 object with sankey attached. */
export async function loadD3ForNode() {
  const { createRequire } = await import("node:module");
  const { readFileSync } = await import("node:fs");
  const { runInNewContext } = await import("node:vm");
  const { fileURLToPath } = await import("node:url");
  const d3 = { ...createRequire(import.meta.url)(fileURLToPath(D3_URL)) };
  // Run d3-sankey as a browser script would: no CommonJS, a global d3 to extend.
  const context = { d3 };
  context.self = context;
  runInNewContext(readFileSync(fileURLToPath(D3_SANKEY_URL), "utf8"), context);
  if (typeof d3.sankey !== "function") throw new Error("d3-sankey did not attach to d3.");
  return d3;
}
