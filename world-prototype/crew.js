// The page's side of the workers: hands out jobs, nearest and most useful first.
const cancelled = () => new DOMException("Cancelled", "AbortError");

export class Crew {
  #hands = []; #next = 0; #waiting = [];
  constructor({ workers = Math.max(2, Math.min(6, (navigator.hardwareConcurrency || 4) - 2)), each = 6 } = {}) {
    this.each = each;
    this.#hands = Array.from({ length: workers }, () => this.#hire());
  }
  #hire() {
    const worker = new Worker(new URL("./worker.js", import.meta.url)), jobs = new Map(), hand = { worker, jobs };
    worker.onmessage = ({ data }) => {
      const job = jobs.get(data.id);
      if (!job) return;
      if (data.tell) { job.tell?.(data.tell.text, data.tell.share); return; }
      jobs.delete(data.id);
      if (data.error) job.reject(data.error.aborted ? cancelled() : new Error(data.error.message)); else job.resolve(data.result);
      this.#deal();
    };
    worker.onerror = (event) => { event.preventDefault?.(); jobs.forEach(({ reject }) => reject(new Error(`A background worker stopped (${event.message || "it did not load"}).`))); jobs.clear(); };
    return hand;
  }
  get busy() { return this.#waiting.length + this.#hands.reduce((sum, { jobs }) => sum + jobs.size, 0); }

  /** Does a job. `rank()` is read when a worker is free: the lowest goes first, and null gives the job up. `near` keeps related jobs on one worker, whose memory then serves them all. */
  run(type, data, { rank = () => 0, near = null, signal, tell } = {}) {
    return new Promise((resolve, reject) => {
      if (signal?.aborted) { reject(cancelled()); return; }
      this.#waiting.push({ type, data, rank, near, signal, tell, resolve, reject });
      this.#deal();
    });
  }
  /** Tells every worker something. */
  all(type, data) { return Promise.all(this.#hands.map((hand) => new Promise((resolve, reject) => this.#give(hand, { type, data, resolve, reject })))); }

  #give(hand, job) {
    const id = ++this.#next;
    hand.jobs.set(id, job);
    job.signal?.addEventListener("abort", () => { if (hand.jobs.has(id)) hand.worker.postMessage({ id, type: "cancel" }); }, { once: true });
    hand.worker.postMessage({ id, type: job.type, data: job.data });
  }
  #deal() {
    if (!this.#waiting.length) return;
    this.#waiting = this.#waiting.filter((job) => { job.order = job.signal?.aborted ? null : job.rank(); if (job.order === null) job.reject(cancelled()); return job.order !== null; }).sort((a, b) => a.order - b.order);
    for (let i = 0; i < this.#waiting.length;) {
      const job = this.#waiting[i], own = job.near === null ? null : this.#hands[Math.abs(job.near) % this.#hands.length];
      const least = this.#hands.reduce((best, hand) => (hand.jobs.size < best.jobs.size ? hand : best));
      const hand = own && own.jobs.size < this.each ? own : least.jobs.size < this.each ? least : null;
      if (!hand) return;
      this.#waiting.splice(i, 1); this.#give(hand, job);
    }
  }
}
