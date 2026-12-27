// The workers that decode point clouds: a few shared ones for streamed nodes, and one of its own
// for each whole file, so the memory a large file took is given back when it is done.
const WORKER = new URL("../../pointcloud-worker.js?v=0.108.0-captures", import.meta.url);
const IDLE_MS = 30000;
const abortError = () => new DOMException("Cancelled", "AbortError");

class Decoder {
  #jobs = new Map();
  #next = 0;
  constructor() {
    this.worker = new Worker(WORKER);
    this.worker.onmessage = ({ data }) => {
      const job = this.#jobs.get(data.id);
      if (!job) return;
      this.#jobs.delete(data.id);
      if (data.error) job.reject(data.error.aborted ? abortError() : new Error(data.error.message)); else job.resolve(data.result);
    };
    // The worker itself failed: every job it held ends, and it is not used again.
    this.worker.onerror = (event) => { this.failed = true; this.close(new Error(`The point cloud reader stopped (${event.message || "it did not load"}).`)); };
  }
  get load() { return this.#jobs.size; }
  run(message, signal) {
    return new Promise((resolve, reject) => {
      if (signal?.aborted) { reject(abortError()); return; }
      const id = ++this.#next;
      this.#jobs.set(id, { resolve, reject });
      signal?.addEventListener("abort", () => { if (this.#jobs.has(id)) this.worker.postMessage({ id, type: "cancel" }); }, { once: true });
      this.worker.postMessage({ ...message, id });
    });
  }
  close(error = abortError()) {
    this.worker.terminate();
    this.#jobs.forEach(({ reject }) => reject(error));
    this.#jobs.clear();
  }
}

let pool = [];
let idleTimer = 0;

/** Decodes one node on the least busy of at most `workers` shared workers. */
export async function decodeNode(node, { workers = 2, signal } = {}) {
  clearTimeout(idleTimer);
  pool = pool.filter((decoder) => !decoder.failed);
  let decoder = pool.reduce((best, item) => (!best || item.load < best.load ? item : best), null);
  if ((!decoder || decoder.load) && pool.length < workers) pool.push(decoder = new Decoder());
  try { return await decoder.run({ type: "node", node }, signal); } finally {
    if (pool.every((item) => !item.load)) { clearTimeout(idleTimer); idleTimer = setTimeout(() => { if (pool.every((item) => !item.load)) { pool.forEach((item) => item.close()); pool = []; } }, IDLE_MS); }
  }
}

/** Reads and decodes a whole file. */
export async function decodeWhole(source, options) {
  const decoder = new Decoder();
  try { return await decoder.run({ type: "file", source, options }); } finally { decoder.close(); }
}
