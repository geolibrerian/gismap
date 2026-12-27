// A classic worker, because the vendored LAZ decoder attaches itself to the global scope.
importScripts("../js/vendor/laz-perf-0.0.7.js");
const work = import("./work.js");
work.catch(() => {}); // Reported in answer to the first message.
let perf = null;
const lazPerf = () => (perf ??= self.createLazPerf({ locateFile: () => new URL("../js/vendor/laz-perf-0.0.7.wasm", self.location.href).href }).catch((error) => { perf = null; throw new Error(`The LAZ decoder did not load (${error?.message || error}).`); }));
const running = new Map();
self.onmessage = async ({ data: { id, type, data } }) => {
  if (type === "cancel") { running.get(id)?.abort(); return; }
  const abort = new AbortController();
  running.set(id, abort);
  try {
    const { result, transfer } = await (await work).JOBS[type](data, lazPerf, abort.signal, (text, share) => self.postMessage({ id, tell: { text, share } }));
    self.postMessage({ id, result }, transfer);
  } catch (error) { self.postMessage({ id, error: { message: error?.message || String(error), aborted: abort.signal.aborted } }); } finally { running.delete(id); }
};
