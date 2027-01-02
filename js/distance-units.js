import { formatLocale } from "./i18n/index.js?v=0.131.0-discover-language";

// Analysis distances are kept in kilometers. A form and the messages it leads to may use another unit.
export const DISTANCE_UNITS = Object.freeze([
  { id: "km", label: "Kilometers", km: 1 },
  { id: "m", label: "Meters", km: 0.001 },
  { id: "mi", label: "Miles", km: 1.609344 },
  { id: "ft", label: "Feet", km: 0.0003048 },
]);

const kmPer = (id) => {
  const unit = DISTANCE_UNITS.find((item) => item.id === id);
  if (!unit) throw new RangeError(`Unknown distance unit "${id}". Use one of: ${DISTANCE_UNITS.map((item) => item.id).join(", ")}.`);
  return unit.km;
};

export const toKilometers = (value, unit) => value * kmPer(unit);

/** Kilometers in another unit, to six significant digits; whole-number digits are never rounded away. */
export function fromKilometers(km, unit, round = Math.round) {
  const factor = kmPer(unit);
  if (factor === 1 || !km) return km;
  const value = km / factor;
  const scale = 10 ** Math.max(0, 5 - Math.floor(Math.log10(Math.abs(value))));
  // toPrecision drops the floating-point tail that would push a floor or ceiling one step too far.
  return round(Number((value * scale).toPrecision(12))) / scale;
}

/** An option's limits in a unit, rounded inward so that both limits are themselves allowed. */
export const distanceLimits = ({ min, max }, unit) => ({ min: fromKilometers(min, unit, Math.ceil), max: fromKilometers(max, unit, Math.floor) });

/** A distance to start from: the option's default as a round number, such as 0.6 mi for 1 km. */
export const startingDistance = (km, unit) => (unit === "km" ? km : Number(fromKilometers(km, unit).toPrecision(1)));

const written = (value) => value.toLocaleString(formatLocale() || "en-US", { maximumFractionDigits: 12 });

export const formatDistance = (km, unit = "km") => `${written(fromKilometers(km, unit))} ${unit}`;

export function formatDistanceLimits(option, unit = "km") {
  const { min, max } = distanceLimits(option, unit);
  return { min: written(min), max: written(max), unit };
}
