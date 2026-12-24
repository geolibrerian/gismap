// The vendored D3 bundle (7.9.0) and d3-sankey (0.12.3), loaded only when an
// infographic needs them. Both are UMD scripts: in the page they attach to
// globalThis.d3; Node tests load the same files with loadD3ForNode.
import { loadUmdLibrary } from "../umd-loader.js?v=0.102.2-umd-loader";

export const D3_URL = new URL("../vendor/d3-7.9.0.min.js", import.meta.url).href;
export const D3_SANKEY_URL = new URL("../vendor/d3-sankey-0.12.3.min.js", import.meta.url).href;

/** D3 with d3.sankey, in the page. */
export async function loadD3() {
  await loadUmdLibrary({ url: D3_URL, name: "d3", ready: (value) => Boolean(value?.geoPath && value?.chordDirected), failure: "D3 could not load." });
  // d3-sankey's UMD build adds itself to the global d3 it finds.
  return loadUmdLibrary({ url: D3_SANKEY_URL, name: "d3", ready: (value) => Boolean(value?.sankey), failure: "The Sankey layout could not load.", extendsGlobal: true });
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
