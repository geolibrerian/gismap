// Marker pictures that move (MARKER_SYMBOLS `motion`). Each SVG animates itself
// with CSS, so the picture galleries play it as is; a map image cannot, so its
// loop is drawn here as a few still frames that a MapLibre style image steps through.

/** One frame of a self-animating SVG: every CSS animation paused `seconds` into its loop. */
export function frozenFrame(svg, seconds) {
  const freeze = `*{animation-play-state:paused!important;animation-delay:calc(var(--d,0s) - ${Number(seconds.toFixed(3))}s)!important}`;
  return svg.replace("</style>", `${freeze}</style>`);
}

/** The loop's frames, first to last, as image data `pixels` wide and high. */
export async function markerFrames(svg, { seconds, frames }, pixels) {
  return Promise.all(Array.from({ length: frames }, async (_, index) => {
    const picture = new Image();
    picture.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(frozenFrame(svg, (index / frames) * seconds))}`;
    await picture.decode();
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = pixels;
    const context = canvas.getContext("2d");
    context.drawImage(picture, 0, 0, pixels, pixels);
    return context.getImageData(0, 0, pixels, pixels).data;
  }));
}

/**
 * A MapLibre style image that plays `frames`. MapLibre calls render() only while
 * the picture is on screen, and each call books the next redraw, so a hidden
 * layer, another basemap or a background tab stops the clock by itself.
 */
export function movingMarkerImage({ frames, seconds, pixels, repaint, still = () => false, now = () => performance.now() }) {
  const step = (seconds * 1000) / frames.length;
  let shown = 0;
  let timer = null;
  return {
    width: pixels,
    height: pixels,
    data: frames[0],
    render() {
      if (still()) return false;
      const time = now();
      timer ??= setTimeout(() => { timer = null; repaint(); }, step - (time % step) + 1);
      const next = Math.floor(time / step) % frames.length;
      if (next === shown) return false;
      shown = next;
      this.data = frames[next];
      return true;
    },
    onRemove() {
      clearTimeout(timer);
      timer = null;
    },
  };
}
