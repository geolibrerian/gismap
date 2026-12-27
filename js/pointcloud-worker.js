// Reads and decodes point clouds off the main thread. A classic worker, because the vendored LAZ
// decoder attaches itself to the global scope; the app's own modules load beside it.
importScripts("./vendor/laz-perf-0.0.7.js");

const reader = import("./pointcloud-read.js?v=0.108.0-captures");
reader.catch(() => {}); // Reported in answer to the first message.
let lazPerf = null;
const loadLazPerf = () => (lazPerf ??= self.createLazPerf({ locateFile: () => new URL("./vendor/laz-perf-0.0.7.wasm", self.location.href).href }).catch((error) => { lazPerf = null; throw new Error(`The LAZ decoder did not load (${error?.message || error}).`); }));
const running = new Map();

self.onmessage = async ({ data }) => {
  const { id, type } = data;
  if (type === "cancel") { running.get(id)?.abort(); return; }
  const abort = new AbortController();
  running.set(id, abort);
  try {
    const { readNode, readWholeCloud } = await reader;
    const result = type === "file" ? await readWholeCloud(data.source, data.options, loadLazPerf) : await readNode(data.node, loadLazPerf, { signal: abort.signal });
    self.postMessage({ id, result }, [result.positions.buffer, result.colors.buffer, result.details.buffer, result.classCounts.buffer]);
  } catch (error) {
    self.postMessage({ id, error: { message: error?.message || String(error), aborted: abort.signal.aborted } });
  } finally {
    running.delete(id);
  }
};
