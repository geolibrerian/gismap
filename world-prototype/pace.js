// How many pixels to draw while moving: fewer when frames come late, as many as there are at rest.
const LATE = 27, EARLY = 14, LEAST = 0.5, BATCH = 14, PATIENCE = 30_000;

export class Pace {
  scale = 1; #gaps = []; #before = 0; #useless = 0; #until = 0;
  /** Takes the time since the last frame, and gives the share of the full width and height to draw the next one at. */
  saw(gap, now) {
    this.#gaps.push(gap);
    if (this.#gaps.length < BATCH) return this.scale;
    const middle = this.#gaps.sort((a, b) => a - b)[BATCH >> 1]; this.#gaps = [];
    if (middle > LATE && now >= this.#until) {
      // A screen that shows 30 pictures a second, or a busy processor, is not helped by fewer pixels.
      this.#useless = this.#before && middle > this.#before * 0.92 ? this.#useless + 1 : 0; this.#before = middle;
      if (this.#useless >= 2) { this.scale = 1; this.#until = now + PATIENCE; this.#before = this.#useless = 0; } else this.scale = Math.max(LEAST, this.scale - 0.12);
    } else if (middle < EARLY) { this.scale = Math.min(1, this.scale + 0.06); this.#before = 0; }
    return this.scale;
  }
  /** The view holds still: sharp again. Whether that changes anything. */
  rest() { this.#gaps = []; this.#before = 0; const was = this.scale; this.scale = 1; return was < 1; }
}
