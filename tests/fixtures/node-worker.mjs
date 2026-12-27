import { Worker as NodeWorker } from "node:worker_threads";

// Evaluates the app's worker file as a browser evaluates a classic worker: as a script whose
// `this` is the global scope, with importScripts for the vendored bundles and import() for modules.
// Nothing is loaded on the worker's behalf, so a bundle it cannot really load fails here too.
const boot = (href) => `
  const { parentPort } = require("node:worker_threads");
  const vm = require("node:vm"), fs = require("node:fs"), { fileURLToPath } = require("node:url");
  globalThis.self = globalThis;
  globalThis.location = new URL(${JSON.stringify(href)});
  const run = (url) => new vm.Script(fs.readFileSync(new URL(url), "utf8"), { filename: fileURLToPath(new URL(url)), importModuleDynamically: vm.constants.USE_MAIN_CONTEXT_DEFAULT_LOADER }).runInThisContext();
  globalThis.importScripts = (...paths) => paths.forEach((path) => run(new URL(path, ${JSON.stringify(href)}).href));
  self.postMessage = (data) => parentPort.postMessage(data);
  for (const name of ["require", "module", "exports", "define"]) delete globalThis[name];
  run(${JSON.stringify(href)});
  parentPort.on("message", (data) => self.onmessage({ data }));`;

/**
 * A browser-like Worker on a Node thread, so messages are really cloned. `hooks.sent(message)` and
 * `hooks.received(message)` watch both directions; `received` may return a promise to hold an answer
 * back, or `false` to drop it. `live` counts workers not yet terminated.
 */
export function workerClass(hooks = {}) {
  return class BrowserWorker {
    static live = 0;
    static created = 0;
    #open = true;
    constructor(url, { type = "classic" } = {}) {
      if (type !== "classic") throw new Error("This shim runs classic workers only.");
      BrowserWorker.live++; BrowserWorker.created++;
      this.worker = new NodeWorker(boot(url.href), { eval: true });
      this.worker.on("message", async (data) => {
        if (await hooks.received?.(data, this) === false) return;
        this.onmessage?.({ data });
      });
      this.worker.on("error", (error) => this.onerror?.(error));
    }
    postMessage(data) { hooks.sent?.(data, this); this.worker.postMessage(data); }
    terminate() { if (this.#open) { this.#open = false; BrowserWorker.live--; } this.worker.terminate(); }
  };
}
