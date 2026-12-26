// How much this device is asked to hold. One table of budgets, chosen once per visit from
// what the device reports, or by the person in Tools > Memory & performance.
//
// The figures are starting points chosen to be cautious, not measured device limits. Browsers
// do not say how much memory a tab may use, and iPhones and iPads report nothing at all.
// They limit what is loaded and drawn; they are never written into a project, map link or export.
const MIB = 1024 * 1024;

/**
 * minimal: after a crash on a small device. low: phones. medium: tablets and small computers.
 * high: everything else, and wherever nothing is known (the limits before tiers existed).
 */
export const MEMORY_TIERS = Object.freeze(["minimal", "low", "medium", "high"]);

// overviewDetail: how closely lines and polygons are first drawn, in degrees (0.0005 is about 50 m,
// 0.002 about 200 m). Zooming in fetches sharper outlines for what is in view.
const LIMITS = {
  minimal: {
    totalBytes: 192 * MIB, featureBytes: 48 * MIB, previewFeatures: 5000, overviewDetail: 0.004, redrawMs: 3000, sharpenFeatures: 200, parkHidden: true,
    pixelRatio: 1.5, tileZoomLevels: 1, workers: 1, backgroundRequests: 2, terrain: false,
    points: 200_000, pointFileBytes: 60 * MIB, importBytes: 15 * MIB, downloadBytes: 15 * MIB,
    effectQuality: "eco", effectFeatures: 1000, sceneQuality: "low", duckdbImportBytes: 25 * MIB, duckdbMemory: "96MB",
  },
  low: {
    totalBytes: 320 * MIB, featureBytes: 96 * MIB, previewFeatures: 15000, overviewDetail: 0.002, redrawMs: 2000, sharpenFeatures: 500, parkHidden: true,
    pixelRatio: 2, tileZoomLevels: 2, workers: 2, backgroundRequests: 2, terrain: true,
    points: 500_000, pointFileBytes: 120 * MIB, importBytes: 30 * MIB, downloadBytes: 30 * MIB,
    effectQuality: "balanced", effectFeatures: 5000, sceneQuality: "low", duckdbImportBytes: 50 * MIB, duckdbMemory: "192MB",
  },
  medium: {
    totalBytes: 900 * MIB, featureBytes: 320 * MIB, previewFeatures: 30000, overviewDetail: 0.001, redrawMs: 1000, sharpenFeatures: 1500, parkHidden: true,
    pixelRatio: 2, tileZoomLevels: 3, workers: 3, backgroundRequests: 3, terrain: true,
    points: 1_500_000, pointFileBytes: 300 * MIB, importBytes: 80 * MIB, downloadBytes: 100 * MIB,
    effectQuality: "cinematic", effectFeatures: 20000, sceneQuality: "medium", duckdbImportBytes: 128 * MIB, duckdbMemory: "512MB",
  },
  high: {
    totalBytes: 3072 * MIB, featureBytes: 1536 * MIB, previewFeatures: 50000, overviewDetail: 0.0005, redrawMs: 500, sharpenFeatures: 4000, parkHidden: false,
    pixelRatio: Infinity, tileZoomLevels: 5, workers: 3, backgroundRequests: 8, terrain: true,
    points: 5_000_000, pointFileBytes: 1024 * MIB, importBytes: 100 * MIB, downloadBytes: 250 * MIB,
    effectQuality: "cinematic", effectFeatures: 20000, sceneQuality: "high", duckdbImportBytes: 200 * MIB, duckdbMemory: null,
  },
};
for (const [tier, limits] of Object.entries(LIMITS)) LIMITS[tier] = Object.freeze({ tier, ...limits });

export const limitsFor = (tier) => LIMITS[tier] || LIMITS.high;
/** What applies when no manager is supplied (tests, scripts): the limits before tiers existed. */
export const DEFAULT_LIMITS = LIMITS.high;

/** The choices offered to people, and the tier each one means. "auto" follows the device. */
export const MEMORY_MODES = Object.freeze({ auto: null, saver: "low", balanced: "medium", full: "high" });

export const lowerTier = (tier, steps = 1) => MEMORY_TIERS[Math.max(0, MEMORY_TIERS.indexOf(tier) - steps)];
export const lowestTier = (...tiers) => MEMORY_TIERS[Math.min(...tiers.map((tier) => MEMORY_TIERS.indexOf(tier)))];

/**
 * The tier for a device: { tier, device }. It uses the size of the screen, never the window or
 * its rotation, so turning a phone or resizing a window does not change the budgets.
 */
export function deviceTier({ navigator = globalThis.navigator, screen = globalThis.screen, matchMedia = globalThis.matchMedia } = {}) {
  const shortSide = Math.min(Number(screen?.width) || Infinity, Number(screen?.height) || Infinity);
  if (!navigator || shortSide === Infinity) return { tier: "high", device: "unknown" };
  const memory = Number(navigator.deviceMemory) || null;
  const touch = Number(navigator.maxTouchPoints) > 0;
  const coarse = Boolean(matchMedia?.call(globalThis, "(pointer: coarse)")?.matches);
  const handheld = touch && (coarse || /iPhone|iPad|iPod|Android/i.test(navigator.userAgent || "") || /iPad|iPhone/.test(navigator.platform || ""));
  if (handheld && shortSide < 600) return { tier: "low", device: "phone" };
  if (handheld) return { tier: memory && memory <= 3 ? "low" : "medium", device: "tablet" };
  if (memory && memory <= 2) return { tier: "low", device: "computer" };
  if (memory && memory <= 4) return { tier: "medium", device: "computer" };
  return { tier: "high", device: "computer" };
}
