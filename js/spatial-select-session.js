// The calculating side of a streamed Select by location. It holds the overlay and one
// page of candidates, and answers each message with one reply. It runs in
// spatial-select-worker.js, or in the page where workers are unavailable.
import { boundsOf, boxesTouch, family, intersects } from "./spatial-predicate.js?v=0.105.0-select";

const NODE = 16;
const MAX_MESSAGE = 400;

/**
 * Overlay boxes in a packed tree: typed arrays only, so its memory is exact and no
 * coordinates are copied. Leaves refer to overlay features by position.
 */
export class BoxIndex {
  /** Bytes for `count` boxes, known before anything is allocated. */
  static bytesFor(count) {
    let boxes = count;
    for (let level = count; level > 1;) { level = Math.ceil(level / NODE); boxes += level; }
    return boxes * 4 * 8 + count * 4;
  }
  constructor(boxes) {
    const count = boxes.length;
    // Strips by x, then by y inside each strip, so neighbours share a parent.
    const strip = Math.max(NODE, Math.ceil(Math.sqrt(count / NODE)) * NODE);
    const middle = (box, axis) => box[axis] + box[axis + 2];
    const order = Array.from({ length: count }, (_, index) => index).sort((a, b) => middle(boxes[a], 0) - middle(boxes[b], 0));
    for (let start = 0; start < count; start += strip) {
      const part = order.slice(start, start + strip).sort((a, b) => middle(boxes[a], 1) - middle(boxes[b], 1));
      for (let index = 0; index < part.length; index++) order[start + index] = part[index];
    }
    this.items = Uint32Array.from(order);
    let level = new Float64Array(count * 4);
    order.forEach((item, index) => level.set(boxes[item], index * 4));
    this.levels = [level];
    while (level.length > 4) {
      const size = level.length / 4;
      const parent = new Float64Array(Math.ceil(size / NODE) * 4);
      for (let index = 0; index < parent.length / 4; index++) {
        const box = [Infinity, Infinity, -Infinity, -Infinity];
        for (let child = index * NODE; child < Math.min(size, (index + 1) * NODE); child++) {
          for (const axis of [0, 1]) {
            box[axis] = Math.min(box[axis], level[child * 4 + axis]);
            box[axis + 2] = Math.max(box[axis + 2], level[child * 4 + axis + 2]);
          }
        }
        parent.set(box, index * 4);
      }
      this.levels.push(level = parent);
    }
    this.bytes = this.levels.reduce((sum, item) => sum + item.byteLength, this.items.byteLength);
  }
  /** Whether `test(item)` holds for any item whose box touches `box`. */
  some(box, test) {
    const visit = (depth, index) => {
      const level = this.levels[depth];
      if (!(box[0] <= level[index * 4 + 2] && box[2] >= level[index * 4] && box[1] <= level[index * 4 + 3] && box[3] >= level[index * 4 + 1])) return false;
      if (!depth) return test(this.items[index]);
      const end = Math.min(this.levels[depth - 1].length / 4, (index + 1) * NODE);
      for (let child = index * NODE; child < end; child++) if (visit(depth - 1, child)) return true;
      return false;
    };
    return this.items.length > 0 && visit(this.levels.length - 1, 0);
  }
}

export class SelectSession {
  #turf; #jobId = null; #overlay = null; #index = null; #guard = null; #sequence = 0; #checked = 0; #matched = 0; #closed = false;
  constructor(turf) { this.#turf = turf; }

  /** One reply per message. After an error the session takes no more pages. */
  handle(message) {
    try {
      if (this.#closed) throw new Error("The analysis session has ended.");
      if (message.type !== "initialize" && message.jobId !== this.#jobId) throw new Error("The message belongs to another analysis job.");
      switch (message.type) {
        case "initialize": return this.#initialize(message);
        case "page": return this.#page(message);
        case "finish": return this.#finish(message);
        default: throw new Error("Unknown analysis message.");
      }
    } catch (error) {
      this.#close();
      return { type: "error", jobId: message?.jobId, message: String(error?.message || "The analysis failed.").slice(0, MAX_MESSAGE), ...(error?.limit ? { limit: error.limit } : {}), ...(error?.readWhole ? { readWhole: true } : {}) };
    }
  }

  #close() { this.#closed = true; this.#overlay = null; this.#index = null; }

  #initialize({ jobId, operation, overlay, guard, limits }) {
    if (this.#jobId) throw new Error("The analysis session was started twice.");
    if (operation !== "select") throw new Error(`"${operation}" cannot run on streamed features.`);
    if (overlay.length > limits.overlayRows) throw new Error("The overlay exceeds the feature limit.");
    if (BoxIndex.bytesFor(overlay.length) > limits.indexBytes) throw Object.assign(new Error("The overlay index exceeds the memory budget. Use a smaller overlay."), { limit: "geometry-memory" });
    this.#jobId = jobId;
    this.#guard = guard;
    this.#overlay = overlay.map((geometry) => ({ type: "Feature", properties: {}, geometry }));
    this.#index = new BoxIndex(this.#overlay.map((feature) => boundsOf(this.#turf, feature)));
    return { type: "ready", jobId, overlayFeatures: overlay.length, indexBytes: this.#index.bytes };
  }

  #page({ jobId, sequence, features }) {
    if (sequence !== this.#sequence) throw new Error("A candidate page arrived twice or out of order.");
    const matches = features.filter((feature) => this.#touches(feature));
    this.#sequence++;
    this.#checked += features.length;
    this.#matched += matches.length;
    return { type: "matches", jobId, sequence, features: matches, checked: this.#checked, matched: this.#matched };
  }

  #touches(feature) {
    if (!feature.geometry) return false;
    if (!family(feature.geometry)) throw new Error(`The source holds a ${String(feature.geometry.type).slice(0, 40)}, which Select by location does not support.`);
    const box = boundsOf(this.#turf, feature);
    if (box[0] === Infinity) return false; // No positions, so nothing to touch.
    if (!box.every(Number.isFinite)) throw new Error("The source returned invalid coordinates.");
    if (!boxesTouch(box, this.#guard)) throw Object.assign(new Error("The service ignored the search area and returned features outside it, so it cannot be searched by location."), { readWhole: true });
    return this.#index.some(box, (item) => intersects(this.#turf, feature, this.#overlay[item]));
  }

  #finish({ jobId, pages }) {
    if (pages !== this.#sequence) throw new Error("Some candidate pages were not checked.");
    const reply = { type: "finish", jobId, pages: this.#sequence, checked: this.#checked, matched: this.#matched };
    this.#close();
    return reply;
  }
}
