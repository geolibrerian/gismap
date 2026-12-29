// What autosave keeps in this browser, in IndexedDB. Projects a person saves stay where
// they were (localStorage, project.js); nothing here ever changes them. Three kinds of record:
//   "session"  a map that is not a saved project. The newest SESSION_LIMIT are kept.
//   "draft"    a saved project with changes that were not saved. It holds the whole project as
//              it was left, beside the saved version. The newest DRAFT_LIMIT per project are kept.
//   "files"    the local files a saved project uses, so that its layers open again.
// The files themselves (a copy, a link the browser can open again, or both) are in a store of
// their own and shared between records.
export const SESSION_LIMIT = 5;
export const DRAFT_LIMIT = 3;
/** All copies together. Past this, the oldest records lose their copies first, never their links or names. */
export const COPY_LIMIT = 256 * 1024 * 1024;

const newId = () => globalThis.crypto?.randomUUID?.() ?? `autosave-${Date.now()}-${Math.random().toString(36).slice(2)}`;
export const newestFirst = (left, right) => String(right.savedAt).localeCompare(String(left.savedAt));

/**
 * What writing `record` does to the records there are. Pure, so the rules can be tested without a database.
 * Another tab may have written the same record since this one read it: then this one is kept beside it, under a new ID.
 */
export function planAutosave(existing, record, { sessions = SESSION_LIMIT, drafts = DRAFT_LIMIT, copyBytes = COPY_LIMIT } = {}) {
  const current = existing.find((item) => item.id === record.id);
  const forked = record.kind !== "files" && current && (current.revision || 0) !== (record.revision || 0);
  const written = { ...record, id: forked ? newId() : record.id, revision: (forked ? 0 : record.revision || 0) + 1 };
  const others = existing.filter((item) => item.id !== written.id).sort(newestFirst);

  const extra = (items, limit) => items.slice(Math.max(0, limit - 1));
  const remove = written.kind === "session" ? extra(others.filter((item) => item.kind === "session"), sessions)
    : written.kind === "draft" ? extra(others.filter((item) => item.kind === "draft" && item.projectId === written.projectId), drafts) : [];
  const kept = [written, ...others.filter((item) => !remove.includes(item))];

  let bytes = 0;
  const counted = new Set();
  const dropCopies = new Set();
  for (const file of kept.flatMap((item) => item.files || [])) {
    if (!file.copied || counted.has(file.key)) continue;
    counted.add(file.key);
    if (bytes + file.size > copyBytes) dropCopies.add(file.key);
    else bytes += file.size;
  }
  const changed = [];
  for (const item of kept) {
    if (!item.files?.some((file) => file.copied && dropCopies.has(file.key))) continue;
    item.files = item.files.map((file) => (dropCopies.has(file.key) ? { ...file, copied: false } : file));
    if (item !== written) changed.push(item);
  }
  return { record: written, remove: remove.map((item) => item.id), changed, dropCopies, fileKeys: new Set(kept.flatMap((item) => (item.files || []).map((file) => file.key))) };
}

export class AutosaveStore {
  constructor(indexedDB = globalThis.indexedDB) { this.indexedDB = indexedDB; this.db = null; }

  async open() {
    if (this.db) return this.db;
    if (!this.indexedDB) throw new Error("This browser does not let the app keep unsaved work.");
    this.db = await new Promise((resolve, reject) => {
      const request = this.indexedDB.open("gismap-autosave", 1);
      request.onupgradeneeded = () => {
        request.result.createObjectStore("records", { keyPath: "id" });
        request.result.createObjectStore("files", { keyPath: "key" });
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error || new Error("The autosave storage could not be opened."));
      request.onblocked = () => reject(new Error("The autosave storage is blocked by another tab."));
    });
    this.db.onversionchange = () => { this.db.close(); this.db = null; };
    this.db.onclose = () => { this.db = null; };
    return this.db;
  }

  /** Runs `work(records, files, done)` in one transaction, so a record and its files are written together or not at all. */
  async #transaction(mode, work) {
    const db = await this.open();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(["records", "files"], mode);
      let result;
      tx.oncomplete = () => resolve(result);
      tx.onerror = () => reject(tx.error || new Error("The autosave storage failed."));
      tx.onabort = () => reject(tx.error || new Error("The autosave was interrupted."));
      work(tx.objectStore("records"), tx.objectStore("files"), (value) => { result = value; });
    });
  }

  /** `payloads` maps a file's key to { blob, handle }. Files that are stored already are not written again. */
  write(record, payloads = new Map()) {
    return this.#transaction("readwrite", (records, files, done) => {
      records.getAll().onsuccess = ({ target }) => {
        const plan = planAutosave(target.result, record);
        for (const id of plan.remove) records.delete(id);
        for (const item of plan.changed) records.put(item);
        records.put(plan.record);
        files.getAllKeys().onsuccess = ({ target: keys }) => {
          const stored = new Set(keys.result);
          for (const key of stored) if (!plan.fileKeys.has(key)) files.delete(key);
          for (const [key, { blob = null, handle = null }] of payloads) {
            if (plan.fileKeys.has(key) && !stored.has(key)) files.put({ key, blob: plan.dropCopies.has(key) ? null : blob, handle });
          }
          for (const key of plan.dropCopies) {
            if (stored.has(key)) files.get(key).onsuccess = ({ target: file }) => { if (file.result) files.put({ ...file.result, blob: null }); };
          }
        };
        done(plan.record);
      };
    });
  }

  /** Removes the records `match` picks, and the files nothing else uses. */
  remove(match) {
    return this.#transaction("readwrite", (records, files, done) => {
      records.getAll().onsuccess = ({ target }) => {
        const removed = target.result.filter(match);
        const used = new Set(target.result.filter((item) => !removed.includes(item)).flatMap((item) => (item.files || []).map((file) => file.key)));
        for (const item of removed) records.delete(item.id);
        files.getAllKeys().onsuccess = ({ target: keys }) => { for (const key of keys.result) if (!used.has(key)) files.delete(key); };
        done(removed.length);
      };
    });
  }

  async list() {
    const records = await this.#transaction("readonly", (store, _files, done) => { store.getAll().onsuccess = ({ target }) => done(target.result); });
    return records.sort(newestFirst);
  }

  get(id) {
    return this.#transaction("readonly", (records, _files, done) => { records.get(id).onsuccess = ({ target }) => done(target.result ?? null); });
  }

  /** The stored files for these keys: Map of key → { blob, handle }. */
  payloads(keys) {
    return this.#transaction("readonly", (_records, files, done) => {
      const found = new Map();
      done(found);
      for (const key of new Set(keys)) files.get(key).onsuccess = ({ target }) => { if (target.result) found.set(key, target.result); };
    });
  }
}
