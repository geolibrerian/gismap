// Select by location against a large service: the service narrows its features to the
// overlay's area, a worker tests each page exactly, and matches are written before the
// next page is asked for. Neither the layer nor the candidates are held as a whole.
import { formatLocale, t } from "./i18n/index.js?v=0.131.0-discover-language";
import { DecodedLedger, estimateDecodedBytes, limitError } from "./data/memory-budget.js?v=0.105.0-select";
import { candidateEnvelope, checkOverlayBounds, envelopeGuard, geometryBounds, wholeInstead } from "./data/select-plan.js?v=0.131.0-discover-language";
import { DATA_LIMITS, openSource } from "./data/source-provider.js?v=0.131.0-discover-language";
import { RESPONSE_TOO_LARGE } from "./engines/maplibre/arcgis-service.js?v=0.105.0-select";
import { family } from "./spatial-predicate.js?v=0.105.0-select";
import { BoxIndex, SelectSession } from "./spatial-select-session.js?v=0.105.0-select";

/** A page can exist in the page, in the message being sent, and in the worker or its reply. */
const PAGE_COPIES = 3;
/** Turf flattens a feature and indexes its segments while it tests it. */
const SCRATCH = 4;
const OVERLAY_COPIES = 2;
const MIB = 1024 * 1024;
/** One small page at a time: each is checked and written before the next is asked for. */
const PAGES = Object.freeze({ rows: 1000, firstRows: 50, target: MIB, ahead: 1 });
/** An answer over this is asked for again in smaller pages, so a page's copies fit the job's budget. */
const PAGE_BYTES = 2 * MIB;

export const PROGRESS_LABELS = Object.freeze({ overlay: "Preparing overlay", candidates: "Finding candidates", checking: "Checking candidates", writing: "Writing result", adding: "Adding layer" });

const count = (value) => value.toLocaleString(formatLocale() || "en-US");
const overlayTooLarge = () => wholeInstead(limitError("geometry-memory", t("spatial:read.overlaySize", { defaultValue: "The overlay's geometry exceeds the memory budget for searching a service. Use a smaller or simpler overlay, such as dissolved buffers." })));
const tooManyOverlays = () => wholeInstead(limitError("overlay-count", t("spatial:read.overlayCount", { defaultValue: "The overlay holds more than {{limit}} features. Narrow its filter, or dissolve it first.", limit: count(DATA_LIMITS.overlayRows) })));

/** Overlay geometry only: attributes play no part in the selection. */
class OverlayGeometry {
  geometries = []; seen = 0; copyBytes = 0; largest = 0;
  add(geometry) {
    if (++this.seen > DATA_LIMITS.overlayRows) throw tooManyOverlays();
    if (geometry == null) return;
    if (!family(geometry) || !Array.isArray(geometry.coordinates)) throw new Error(`The overlay holds a ${String(geometry.type).slice(0, 40)}, which Select by location does not support.`);
    const room = (DATA_LIMITS.overlayDecodedBytes - BoxIndex.bytesFor(this.geometries.length + 1)) / OVERLAY_COPIES - this.copyBytes;
    const bytes = estimateDecodedBytes(geometry.coordinates, { limit: room }) + 128;
    if (bytes > room) throw overlayTooLarge();
    this.copyBytes += bytes;
    this.largest = Math.max(this.largest, bytes);
    this.geometries.push({ type: geometry.type, coordinates: geometry.coordinates });
  }
  get bytes() { return this.copyBytes * OVERLAY_COPIES + BoxIndex.bytesFor(this.geometries.length); }
}

/** Direct GeoJSON or drawings, checked and copied at once so later edits cannot change the job. */
export function captureOverlay(features) {
  if (features.length > DATA_LIMITS.overlayRows) throw tooManyOverlays();
  const overlay = new OverlayGeometry();
  for (const feature of features) overlay.add(feature?.geometry);
  overlay.geometries = structuredClone(overlay.geometries);
  return overlay;
}

async function readOverlay(mapController, snapshot, ledger, signal) {
  const overlay = new OverlayGeometry();
  const source = await openSource(mapController, snapshot, { signal, pageBytes: PAGE_BYTES });
  const pages = source.readPages({
    ...PAGES, maxFeatures: DATA_LIMITS.overlayRows, idsOnly: true,
    onCount: (total) => { if (total > DATA_LIMITS.overlayRows) throw tooManyOverlays(); },
    onRetain: (bytes) => ledger.set("overlay-ids", bytes, "The overlay's feature IDs exceed the memory budget. Narrow its filter."),
  });
  for await (const page of pages) for (const feature of page.features) overlay.add(feature.geometry);
  ledger.release("overlay-ids");
  overlay.sourceRevision = source.sourceRevision;
  return overlay;
}

/** The worker, or the same session on the page's own thread where there are no workers. */
async function openPort(loadTurf) {
  if (typeof globalThis.Worker === "function") return new Worker(new URL("./spatial-select-worker.js?v=0.105.0-select", import.meta.url));
  const session = new SelectSession(await loadTurf());
  const port = { onmessage: null, terminated: false, terminate() { port.terminated = true; },
    // A task per message keeps the page, and Cancel, responsive.
    postMessage(message) { setTimeout(() => { if (!port.terminated) port.onmessage?.({ data: session.handle(message) }); }, 0); } };
  return port;
}

/** One request and one reply at a time. Any failure, cancellation or surprise ends the worker. */
class SelectClient {
  #port; #jobId; #signal; #pending = null; #failure = null;
  constructor(port, jobId, signal) {
    this.#port = port; this.#jobId = jobId; this.#signal = signal;
    port.onmessage = ({ data }) => this.#receive(data);
    port.onerror = (event) => this.#fail(new Error(event?.message || "The analysis worker failed."));
    port.onmessageerror = () => this.#fail(new Error("The analysis worker sent an unreadable answer."));
    this.abort = () => this.#fail(signal.reason || new DOMException("Analysis cancelled", "AbortError"));
    signal?.addEventListener("abort", this.abort, { once: true });
  }
  request(message, expected) {
    if (this.#failure) return Promise.reject(this.#failure);
    if (this.#pending) return Promise.reject(new Error("A candidate page is already being checked."));
    return new Promise((resolve, reject) => {
      this.#pending = { resolve, reject, expected, sequence: message.sequence };
      try { this.#port.postMessage({ ...message, jobId: this.#jobId }); } catch (error) { this.#fail(error); }
    });
  }
  #receive(data) {
    if (data?.jobId !== this.#jobId || this.#failure) return; // An answer to another job, or a late one.
    if (data.type === "error") { const error = data.limit ? limitError(data.limit, data.message) : new Error(data.message); this.#fail(data.readWhole ? wholeInstead(error) : error); return; }
    const pending = this.#pending;
    if (!pending || data.type !== pending.expected || data.sequence !== pending.sequence) { this.#fail(new Error("The analysis worker answered out of order.")); return; }
    this.#pending = null;
    pending.resolve(data);
  }
  #fail(error) {
    if (this.#failure) return;
    this.#failure = error;
    this.#port.terminate();
    const pending = this.#pending;
    this.#pending = null;
    pending?.reject(error);
  }
  close() {
    this.#signal?.removeEventListener("abort", this.abort);
    this.#fail(new Error("The analysis session has ended."));
  }
}

const IDS_TOO_LARGE = "The candidates' IDs exceed the memory budget. Narrow the input filter, or split the overlay into smaller areas.";

/** The page's cost with its copies and scratch space, or an error naming what is too large. */
function chargePage(ledger, features) {
  const room = ledger.available("page");
  let bytes = 0;
  let largest = 0;
  for (const feature of features) {
    const limit = room / (PAGE_COPIES + SCRATCH);
    const size = estimateDecodedBytes(feature, { limit });
    if (size > limit) throw limitError("geometry-memory", ledger.held("ids") > size * (PAGE_COPIES + SCRATCH) ? IDS_TOO_LARGE : `Feature ${String(feature.id).slice(0, 80)} is too large to check in memory. Exclude it with the input filter, then try again.`);
    bytes += size;
    largest = Math.max(largest, size);
  }
  const cost = bytes * PAGE_COPIES + largest * SCRATCH;
  // An ordinary page that no longer fits is the fault of the IDs kept beside it, so say that.
  ledger.set("page", cost, ledger.held("ids") > cost ? IDS_TOO_LARGE : "A page of candidate features exceeds the geometry memory budget. Narrow the input filter to leave out its most detailed features.");
}

/**
 * Writes every feature of `input` that touches `overlay` to `writer`, and returns what was checked.
 * `input` is a captured remote source; `overlay` is a captured source or the result of captureOverlay.
 * Resolves only when every candidate the service counted has been read and tested.
 */
export async function streamSelect({ mapController, input, overlay: overlaySource, writer, signal, loadTurf, onProgress = () => {} }) {
  const jobId = crypto.randomUUID();
  const ledger = new DecodedLedger(DATA_LIMITS.jobDecodedBytes);
  let client = null;
  try {
    signal?.throwIfAborted();
    onProgress({ phase: "overlay" });
    const overlay = overlaySource instanceof OverlayGeometry ? overlaySource : await readOverlay(mapController, overlaySource, ledger, signal);
    if (overlay.seen && !overlay.geometries.length) throw new Error(t("spatial:read.overlayEmpty", { defaultValue: "The overlay for Select by location needs features with geometry." }));
    const bounds = geometryBounds(overlay.geometries);
    // Nothing can touch an empty overlay, so the service is not asked.
    if (!bounds) return { candidateCount: 0, pages: 0, warnings: [], sourceRevision: null, overlayRevision: overlay.sourceRevision ?? null, estimatedPeakBytes: ledger.peak };
    checkOverlayBounds(bounds);
    try {
      ledger.set("overlay", overlay.bytes, "The overlay's geometry exceeds the memory budget. Use a smaller overlay.");
      ledger.set("overlay-scratch", overlay.largest * SCRATCH, "An overlay feature is too detailed to check in memory. Simplify the overlay first.");
    } catch (error) { throw wholeInstead(error); }

    onProgress({ phase: "candidates" });
    const source = await openSource(mapController, input, { signal, pageBytes: PAGE_BYTES, spatialFilter: (reference) => candidateEnvelope(bounds, reference) });
    const guard = envelopeGuard(source.geometry);
    let candidates = 0;
    const pages = source.readPages({
      ...PAGES, maxFeatures: DATA_LIMITS.candidateRows,
      onCount: (total) => {
        candidates = total;
        if (total > DATA_LIMITS.candidateRows) throw limitError("candidate-count", t("spatial:read.candidates", { defaultValue: "{{total}} features lie in the area around the overlay, more than the {{limit}} this analysis can check. Narrow the input filter, or split the overlay into smaller areas.", total: count(total), limit: count(DATA_LIMITS.candidateRows) }));
        onProgress({ phase: "checking", checked: 0, total, matches: 0 });
      },
      onRetain: (bytes) => ledger.set("ids", bytes, IDS_TOO_LARGE),
    });
    let sequence = 0;
    for await (const page of pages) {
      signal?.throwIfAborted();
      chargePage(ledger, page.features);
      if (!client) {
        const port = await openPort(loadTurf);
        client = new SelectClient(port, jobId, signal);
        signal?.throwIfAborted();
        await client.request({ type: "initialize", operation: "select", overlay: overlay.geometries, guard, limits: { overlayRows: DATA_LIMITS.overlayRows, indexBytes: BoxIndex.bytesFor(overlay.geometries.length) } }, "ready");
        overlay.geometries = null; // The worker has its copy; its bytes stay charged.
      }
      const answer = client.request({ type: "page", sequence, features: page.features }, "matches");
      page.features = null; // Sent: only the worker's copy is needed while it checks.
      const { features, checked, matched } = await answer;
      if (features.length) await writer.write(features);
      signal?.throwIfAborted();
      ledger.release("page");
      sequence++;
      onProgress({ phase: "checking", checked, total: page.total, matches: matched });
    }
    if (client) {
      const done = await client.request({ type: "finish", pages: sequence }, "finish");
      if (done.pages !== sequence || done.checked !== candidates || done.matched !== writer.count) throw new Error("Some candidates were not checked. Retry the operation.");
    }
    return { candidateCount: candidates, pages: sequence, warnings: source.warnings, sourceRevision: source.sourceRevision, overlayRevision: overlay.sourceRevision ?? null, objectIdField: source.field, estimatedPeakBytes: ledger.peak };
  } catch (error) {
    if (error?.code === RESPONSE_TOO_LARGE) throw limitError("response-size", `One feature is larger than the ${PAGE_BYTES / MIB} MiB this analysis can read at a time. Leave it out with a filter, then try again.`);
    throw error;
  } finally {
    client?.close();
    ledger.clear();
  }
}
