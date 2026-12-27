// Builds the field away from the page, so the picture keeps moving.
import { buildField, checkField, groundAt, surfaceSplats } from "./field.js";

let field = null;
self.onmessage = ({ data }) => {
  try {
    const started = performance.now();
    field = buildField({ ...data.ground, half: data.half });
    const built = performance.now();
    const splats = surfaceSplats(field), drawn = performance.now();
    const check = checkField(field, splats, data.held, data.ground.points);
    // Ground heights on a grid, for walking and for reading a place under the pointer.
    const step = field.cell, wide = Math.floor((field.half * 2) / step) + 1;
    const heights = new Float32Array(wide * wide).fill(NaN), sources = new Uint8Array(wide * wide);
    for (let row = 0; row < wide; row++) for (let column = 0; column < wide; column++) {
      const found = groundAt(field, column * step - field.half, row * step - field.half);
      if (found) { heights[row * wide + column] = found.z; sources[row * wide + column] = found.level; }
    }
    const measured = splats.levels.reduce((sum, level) => sum + (level ? 0 : 1), 0);
    self.postMessage({
      splats, check, grid: { step, wide, half: field.half, heights, sources }, cell: field.cell, spacing: field.spacing, measured,
      times: { field: built - started, splats: drawn - built, check: performance.now() - drawn },
    }, [splats.positions.buffer, splats.normals.buffer, splats.colors.buffer, splats.radii.buffer, splats.levels.buffer, heights.buffer, sources.buffer]);
  } catch (error) { self.postMessage({ error: error?.message || String(error) }); }
};
