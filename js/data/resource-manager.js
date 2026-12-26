// The one place that knows what the app is holding. Owners (the map engine, DuckDB, saved
// working files) report estimated bytes and offer to free some; this adds them up against the
// device's budget, asks for memory back when it runs high, and remembers a crash long enough
// to start lighter next time. It never holds data itself.
//
// Browsers do not report a tab's real memory. Only Chromium gives a figure for the JavaScript
// heap, and it leaves out graphics and worker memory. Everything here is an estimate.
import { DEFAULT_LIMITS, MEMORY_MODES, deviceTier, limitsFor, lowerTier, lowestTier } from "./memory-profile.js?v=0.104.0-memory";
import { RequestGate } from "./request-gate.js?v=0.104.0-memory";

const MODE_KEY = "gismap.memory.mode";
const SESSION_KEY = "gismap.memory.session";
const BEAT_MS = 10_000;
/** A page last seen this recently, on screen, that never said goodbye was closed by the browser. */
const CRASH_WINDOW_MS = 3 * 60_000;
const ELEVATED = 0.7;
const HIGH = 0.9;
const CHECK_AFTER_MS = 400;
const AUTO_TRIM_EVERY_MS = 30_000;

const read = (storage, key) => { try { return storage?.getItem(key) ?? null; } catch { return null; } };
const write = (storage, key, value) => { try { if (value === null) storage?.removeItem(key); else storage?.setItem(key, value); } catch { /* Private browsing: the choice lasts for this visit. */ } };
const parse = (text) => { try { return JSON.parse(text) || {}; } catch { return {}; } };

export class ResourceManager {
  #owners = new Map();
  #mode = "auto";
  #cap = null;
  #timer = null;
  #beat = null;
  #lastAutoTrim = -Infinity;
  #level = "healthy";
  #limits = DEFAULT_LIMITS;

  constructor({ events = null, storage = globalThis.localStorage, session = globalThis.sessionStorage, environment, now = () => Date.now(), performanceRef = globalThis.performance } = {}) {
    Object.assign(this, { events, storage, session, now, performance: performanceRef });
    this.detected = deviceTier(environment);
    const mode = read(storage, MODE_KEY);
    if (mode in MEMORY_MODES) this.#mode = mode;
    /** What ended the last visit in this tab: "crash" or null. */
    this.recoveredFrom = null;
    const last = parse(read(session, SESSION_KEY));
    if (last.cap) this.#cap = last.cap;
    if (last.visible && now() - last.beat < CRASH_WINDOW_MS && now() >= last.beat) {
      this.recoveredFrom = "crash";
      this.#cap = lowerTier(last.tier);
    }
    this.gate = new RequestGate();
    this.#resolve();
  }

  /** The budgets in force. Read them when needed: they change with the mode. */
  get limits() { return this.#limits; }
  get mode() { return this.#mode; }
  get level() { return this.#level; }

  #resolve() {
    const chosen = MEMORY_MODES[this.#mode] || this.detected.tier;
    this.#limits = limitsFor(this.#cap ? lowestTier(chosen, this.#cap) : chosen);
    this.gate.setLimit(this.#limits.backgroundRequests);
  }

  /** A choice made by a person also ends a step down taken after a crash. */
  setMode(mode) {
    if (!(mode in MEMORY_MODES)) throw new Error(`Choose a memory mode: ${Object.keys(MEMORY_MODES).join(", ")}.`);
    this.#mode = mode;
    this.#cap = null;
    write(this.storage, MODE_KEY, mode === "auto" ? null : mode);
    this.#changed();
  }

  /** One tier lighter for the rest of this tab's life, after the graphics context was lost. */
  stepDown() {
    this.#cap = lowerTier(this.#limits.tier);
    this.#changed();
  }

  #changed() {
    this.#resolve();
    this.#remember();
    this.events?.publish("memory:limits", { limits: this.#limits, mode: this.#mode });
    this.check();
  }

  /**
   * `report()` returns rows: { id, label, kind, bytes, detail?, layer?: { uid, visible } }.
   * `trim(level)` frees what can be rebuilt and returns plain names of what it freed. Level is
   * "background" (the page was hidden) or "high". It must never discard a person's work.
   */
  register(id, owner) {
    this.#owners.set(id, owner);
    return { remove: () => this.#owners.delete(id) };
  }

  snapshot() {
    const rows = [];
    for (const [owner, { report }] of this.#owners) {
      try { for (const row of report?.() || []) rows.push({ owner, detail: "", ...row, bytes: Math.max(0, Math.round(Number(row.bytes) || 0)) }); }
      catch (error) { console.warn(`Memory use of ${owner} could not be read.`, error); }
    }
    rows.sort((a, b) => b.bytes - a.bytes);
    const usedBytes = rows.reduce((sum, row) => sum + row.bytes, 0);
    const used = usedBytes / this.#limits.totalBytes;
    const memory = this.performance?.memory;
    const heap = memory?.jsHeapSizeLimit ? { usedBytes: memory.usedJSHeapSize, limitBytes: memory.jsHeapSizeLimit } : null;
    const worst = Math.max(used, heap ? heap.usedBytes / heap.limitBytes : 0);
    return {
      level: worst >= HIGH ? "high" : worst >= ELEVATED ? "elevated" : "healthy",
      usedBytes, budgetBytes: this.#limits.totalBytes, used, heap, rows,
      mode: this.#mode, tier: this.#limits.tier, device: this.detected.device, steppedDown: Boolean(this.#cap), recoveredFrom: this.recoveredFrom,
      requests: { active: this.gate.active, waiting: this.gate.waiting, limit: this.gate.limit },
    };
  }

  /** Frees what can be rebuilt. Returns { freed, before, after }; the byte counts are estimates. */
  trim(level = "high") {
    const before = this.snapshot().usedBytes;
    const freed = [];
    for (const [owner, { trim }] of this.#owners) {
      try { freed.push(...(trim?.(level) || [])); } catch (error) { console.warn(`${owner} could not free memory.`, error); }
    }
    const after = this.snapshot();
    this.#level = after.level;
    this.events?.publish("memory:changed", after);
    return { freed, before, after: after.usedBytes };
  }

  /** Looks at the totals soon, once, however many changes arrive meanwhile. */
  schedule() { this.#timer ??= setTimeout(() => { this.#timer = null; this.check(); }, CHECK_AFTER_MS); }

  /** Compares use with the budget; when it runs high, frees caches first and reports what is left. */
  check() {
    let state = this.snapshot();
    let trimmed = false;
    if (state.level === "high" && this.now() - this.#lastAutoTrim >= AUTO_TRIM_EVERY_MS) {
      this.#lastAutoTrim = this.now();
      this.trim("high");
      trimmed = true;
      state = this.snapshot();
    }
    const previous = this.#level;
    this.#level = state.level;
    if (state.level === "high" && (previous !== "high" || trimmed)) this.events?.publish("memory:pressure", state);
    this.events?.publish("memory:changed", state);
    return state;
  }

  #remember() {
    if (!this.#beat) return;
    write(this.session, SESSION_KEY, JSON.stringify({ visible: true, beat: this.now(), tier: this.#limits.tier, cap: this.#cap }));
  }

  /** Follows layer changes and whether the page is on screen. Call once, in a browser. */
  start({ documentRef = globalThis.document, windowRef = globalThis.window } = {}) {
    for (const topic of ["layer:added", "layer:removed", "layer:changed", "layer:progress", "layers:reset", "view:stationary", "memory:usage"]) this.events?.subscribe(topic, () => this.schedule());
    const shown = () => {
      if (this.#beat) return;
      this.#beat = setInterval(() => this.#remember(), BEAT_MS);
      this.#remember();
    };
    const hidden = () => {
      if (!this.#beat) return;
      clearInterval(this.#beat);
      this.#beat = null;
      write(this.session, SESSION_KEY, this.#cap ? JSON.stringify({ visible: false, cap: this.#cap }) : null);
    };
    documentRef.addEventListener("visibilitychange", () => {
      if (documentRef.visibilityState !== "hidden") return shown();
      hidden();
      // Phones close the heaviest background tabs first.
      if (this.#limits.parkHidden) this.trim("background");
    });
    windowRef.addEventListener("pagehide", hidden);
    windowRef.addEventListener("pageshow", () => { if (documentRef.visibilityState !== "hidden") shown(); });
    if (documentRef.visibilityState !== "hidden") shown();
  }
}
