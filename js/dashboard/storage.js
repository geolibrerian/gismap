// The local dashboard library in IndexedDB (spec §13.1). Dashboards stay in
// this browser; clearing site data removes them, which the studio says.
const DB_NAME = "gismap-online-dashboards";
const STORE = "dashboards";
const VERSION = 1;

function request(value) {
  return new Promise((resolve, reject) => {
    value.onsuccess = () => resolve(value.result);
    value.onerror = () => reject(value.error);
  });
}

export class DashboardLibrary {
  #db = null;

  constructor({ indexedDB = globalThis.indexedDB } = {}) { this.indexedDB = indexedDB; }

  get available() { return Boolean(this.indexedDB); }

  async #open() {
    if (this.#db) return this.#db;
    if (!this.indexedDB) throw new Error("This browser can't store dashboards (IndexedDB is unavailable, as in some private windows). Use Export to keep a copy.");
    const open = this.indexedDB.open(DB_NAME, VERSION);
    open.onupgradeneeded = () => {
      const db = open.result;
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE, { keyPath: "id" }).createIndex("updatedAt", "updatedAt");
    };
    this.#db = await request(open);
    return this.#db;
  }

  async #store(mode) { return (await this.#open()).transaction(STORE, mode).objectStore(STORE); }

  /** Summaries, most recently changed first. */
  async list() {
    const all = await request((await this.#store("readonly")).getAll());
    return all.map(({ id, title, updatedAt, widgets }) => ({ id, title, updatedAt, widgets: widgets?.length || 0 })).sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)));
  }

  async get(id) { return (await request((await this.#store("readonly")).get(id))) || null; }
  async put(dashboard) { await request((await this.#store("readwrite")).put(structuredClone(dashboard))); return dashboard.id; }
  async remove(id) { await request((await this.#store("readwrite")).delete(id)); }
}
