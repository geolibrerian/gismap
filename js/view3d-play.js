// Movement for a 3D data view (js/view3d.js): heights and colors play through
// several number fields in order, such as tide levels from low water to high,
// or one column per year. Pure: the engine keeps the clock and draws each pose.
// Every step is a value from the data and is held for a moment; between two
// steps the shapes glide, and those in-between heights are estimates.

import { t } from "./i18n/index.js?v=0.131.0-discover-language";

export const PLAY_REPEATS = Object.freeze({ bounce: "Back and forth", loop: "Start again", once: "Play once" });
export const PLAY_SECONDS = Object.freeze({ min: 0.5, max: 30, usual: 2 });
const MAX_STEPS = 60;

/** { fields, repeat, seconds } checked, or null when there are not two fields to move between. */
export function normalizePlay(input) {
  if (!Array.isArray(input?.fields)) return null;
  const fields = [...new Set(input.fields.filter((name) => typeof name === "string" && name.trim()).map((name) => name.trim().slice(0, 160)))].slice(0, MAX_STEPS);
  if (fields.length < 2) return null;
  const seconds = Number(input.seconds);
  return {
    fields,
    repeat: Object.hasOwn(PLAY_REPEATS, input.repeat || "") ? input.repeat : "bounce",
    seconds: seconds > 0 && Number.isFinite(seconds) ? Math.min(PLAY_SECONDS.max, Math.max(PLAY_SECONDS.min, seconds)) : PLAY_SECONDS.usual,
  };
}

/** How long one run lasts, in steps. Starting again needs a step's time for the last value to be seen. */
export const playLength = ({ fields, repeat }) => (fields.length - 1) * (repeat === "bounce" ? 2 : 1) + (repeat === "loop" ? 1 : 0);

/**
 * Where the shapes are at `time` (in steps from the start): 1.5 is halfway from
 * the second field to the third. Half of each step's time rests on real values.
 * `glide: false` jumps from value to value, for people who asked for less motion.
 */
export function playPosition(play, time, { glide = true } = {}) {
  const last = play.fields.length - 1;
  const at = Math.min(last, Math.max(0, play.repeat === "bounce" && time > last ? 2 * last - time : time));
  const step = Math.min(last, Math.floor(at)), part = at - step;
  if (!glide) return part < 0.5 ? step : step + 1;
  const moved = Math.min(1, Math.max(0, (part - 0.25) / 0.5));
  return step + moved * moved * (3 - 2 * moved);
}

/** What is shown at a position, in words: "MHW", or "MLW → MSL" on the way. */
export function playLabel(labels, position) {
  const step = Math.floor(position + 1e-6), part = position - step;
  return part < 0.01 ? labels[step] : part > 0.99 ? labels[step + 1] : `${labels[step]} → ${labels[step + 1]}`;
}

// Tidal datums from low water to high. Mean sea level stands in the middle; mean tide level does when there is none.
const TIDE = ["MLLW", "MLW", "MSL", "MHW", "MHHW"];

/** Sequences these number fields already form: [{ label, fields, repeat }], tide levels first. */
export function playSequences(fields = []) {
  const found = [], named = (wanted) => fields.find((field) => field.name.toUpperCase() === wanted)?.name;
  const tide = TIDE.map((level) => named(level) || (level === "MSL" ? named("MTL") : null)).filter(Boolean);
  if (tide.length > 2) found.push({ label: t("style:view3d.tide", { defaultValue: "Tide: {{from}} to {{to}}", from: tide[0], to: tide.at(-1) }), fields: tide, repeat: "bounce" });
  // Columns that differ only in a number: POP1990, POP2000, POP2010.
  const series = new Map();
  for (const { name } of fields) {
    const [, stem, number] = name.match(/^(.*?)[ _-]?(\d+)$/) || [];
    if (number) series.set(stem, [...(series.get(stem) || []), { name, number: Number(number) }]);
  }
  for (const [stem, steps] of series) {
    if (steps.length < 3) continue;
    steps.sort((a, b) => a.number - b.number);
    found.push({ label: `${stem ? `${stem} ` : ""}${t("style:view3d.series", { defaultValue: "{{from}} to {{to}}", from: steps[0].number, to: steps.at(-1).number })}`, fields: steps.map((step) => step.name), repeat: "loop" });
  }
  return found;
}
