/**
 * Shares a few request slots between the app's bulk downloads: layer previews, analysis pages
 * and exports. Identify, search and table pages do not pass through it, so they never wait
 * behind a large layer. A slot is held for one request, never for a whole job.
 */
export class RequestGate {
  #waiting = [];
  #active = 0;
  constructor(limit = 4) { this.limit = limit; }
  get active() { return this.#active; }
  get waiting() { return this.#waiting.length; }

  /** A lower limit lets running requests finish; a higher one starts waiting requests at once. */
  setLimit(limit) { this.limit = Math.max(1, Math.floor(limit) || 1); this.#next(); }

  async run(task, signal) {
    signal?.throwIfAborted();
    await new Promise((resolve, reject) => {
      const entry = { start: () => { signal?.removeEventListener("abort", entry.abort); this.#active++; resolve(); } };
      entry.abort = () => {
        this.#waiting = this.#waiting.filter((item) => item !== entry);
        reject(signal.reason);
      };
      signal?.addEventListener("abort", entry.abort, { once: true });
      this.#waiting.push(entry);
      this.#next();
    });
    try { return await task(); } finally { this.#active--; this.#next(); }
  }

  #next() { while (this.#active < this.limit && this.#waiting.length) this.#waiting.shift().start(); }
}
