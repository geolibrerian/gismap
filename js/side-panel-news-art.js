// Illustrations for the stories in side-panel-news.js. Each is a small map drawn
// as inline SVG. Colors come from the active skin's tokens (css/fieldwork.css,
// .side-news__art), and the moving pieces are the app's own marker pictures.
import { appUrl } from "./app-root.js";

const WIDTH = 360;
const HEIGHT = 168;
const round = (value) => Math.round(value * 10) / 10;
const frame = (content, className = "") => `<svg class="${className}" viewBox="0 0 ${WIDTH} ${HEIGHT}" preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false">${content}</svg>`;
const marker = (name, x, y, size) => `<image href="${appUrl(`assets/symbols/${name}.svg`)}" x="${round(x - size / 2)}" y="${round(y - size / 2)}" width="${size}" height="${size}"/>`;

/** A closed, slightly uneven ring, like a contour line. */
function ring(cx, cy, radius, phase) {
  const points = Array.from({ length: 40 }, (_, index) => {
    const angle = (index / 40) * Math.PI * 2;
    const reach = radius * (1 + 0.13 * Math.sin(angle * 2 + phase) + 0.07 * Math.sin(angle * 3 - phase));
    return `${round(cx + Math.cos(angle) * reach * 1.45)} ${round(cy + Math.sin(angle) * reach)}`;
  });
  return `<path d="M${points.join("L")}Z"/>`;
}
const contours = (cx, cy, count, step, phase) => Array.from({ length: count }, (_, index) => ring(cx, cy, step * (index + 1), phase + index * 0.12)).join("");

/** Oakland at night: Lake Merritt, streets, and the Christmas tree marker at several sizes. */
function trees() {
  const spots = [[30, 38, 30], [74, 26, 22], [112, 52, 34], [58, 74, 26], [22, 106, 36], [78, 122, 42], [126, 96, 22], [132, 144, 30], [250, 30, 28], [292, 50, 38], [336, 30, 26], [262, 82, 24], [318, 98, 44], [272, 132, 34], [226, 148, 24], [346, 146, 28], [188, 18, 20]];
  return frame(`<rect class="night-land" width="${WIDTH}" height="${HEIGHT}"/>
    <g class="night-street"><path d="M-10 62 150 8M-10 100 170 38M-10 140 130 90M40 178 150 118M34-10 100 178M88-10 150 170M230-10 262 60 300 178M286-10 330 178M214 62 370 12M250 112 370 72M210 160 370 122"/></g>
    <path class="night-water" d="M172 34c18-10 34-2 38 16 3 14 16 18 22 32 8 18-4 30-20 28-14-2-18 8-22 22-4 16-22 14-24-2-2-18-14-22-14-40 0-22 6-46 20-56Z"/>
    ${spots.sort((a, b) => a[1] - b[1]).map(([x, y, size]) => marker("christmastree", x, y, size)).join("")}`);
}

/** Roads, a river and a field, with markers from the Animated set. */
function vehicles() {
  const roads = "M-10 120C60 108 96 66 160 70s96 54 210 34M116-10c-8 50 20 60 14 100s-30 50-30 90M262-10c-10 40 22 70 14 116s-10 40-8 72";
  return frame(`<rect class="land" width="${WIDTH}" height="${HEIGHT}"/>
    <g class="contour">${contours(318, 30, 5, 13, 1)}</g>
    <path class="field" d="M14 14h78l-8 58-76 14Z"/><path class="furrow" d="M28 14 20 82M42 14 34 80M56 14 48 78M70 14 62 75"/>
    <path class="river" d="M150 178c10-30 50-26 58-58s-14-40 4-70 14-40 10-60"/>
    <path class="road-edge" d="${roads}"/><path class="road" d="${roads}"/>
    ${marker("plowing", 52, 44, 42)}${marker("firetruck", 172, 66, 50)}${marker("ambulance", 82, 104, 42)}${marker("bus", 238, 100, 44)}${marker("helicopter", 312, 40, 54)}${marker("policecar", 322, 118, 40)}${marker("mower", 34, 146, 34)}`);
}

/** Hexagon columns over a faint grid, tall in two places. */
function columns() {
  const rise = (x, y, cx, cy, spread) => Math.exp(-((x - cx) ** 2 + ((y - cy) * 1.9) ** 2) / spread);
  const prisms = [];
  for (let row = 0; row < 11; row += 1) {
    for (let column = -1; column < 15; column += 1) {
      const x = 8 + column * 26 + (row % 2) * 13;
      const y = 44 + row * 13;
      const share = Math.min(1, rise(x, y, 118, 104, 2600) + 0.62 * rise(x, y, 268, 122, 1800) + 0.05 * (1 + Math.sin(column * 2.3 + row * 1.7)));
      const top = y - share * 74;
      const at = (angle, level) => `${round(x + Math.cos(angle) * 12)} ${round(level + Math.sin(angle) * 7)}`;
      const [frontRight, front, left] = [Math.PI / 6, Math.PI / 2, (5 * Math.PI) / 6];
      const cap = Array.from({ length: 6 }, (_, index) => at(-Math.PI / 6 + (index * Math.PI) / 3, top)).join("L");
      if (share < 0.09) { prisms.push(`<path class="hex-floor" d="M${cap}Z"/>`); continue; }
      prisms.push(`<g style="--share:${Math.round(share * 100)}%"><path class="hex-left" d="M${at(left, top)}L${at(front, top)}L${at(front, y)}L${at(left, y)}Z"/><path class="hex-right" d="M${at(front, top)}L${at(frontRight, top)}L${at(frontRight, y)}L${at(front, y)}Z"/><path class="hex-top" d="M${cap}Z"/></g>`);
    }
  }
  return frame(`<rect class="land" width="${WIDTH}" height="${HEIGHT}"/>${prisms.join("")}`);
}

/** A request on the left, the map it makes on the right. */
function ai() {
  const quakes = [[214, 52, 7], [238, 74, 13], [262, 60, 5], [284, 96, 19], [318, 82, 8], [226, 116, 9], [304, 134, 6], [334, 120, 11], [250, 136, 5]];
  return frame(`<rect class="land" width="${WIDTH}" height="${HEIGHT}"/>
    <g class="contour">${contours(284, 96, 7, 14, 2)}</g>
    <path class="river" d="M196-10c-14 40 18 60 2 104s-6 50-10 84"/>
    ${quakes.map(([x, y, size]) => `<circle class="quake-ring" cx="${x}" cy="${y}" r="${size * 1.7}"/><circle class="quake" cx="${x}" cy="${y}" r="${size}"/>`).join("")}
    <path class="bubble" d="M26 34h136a10 10 0 0 1 10 10v44a10 10 0 0 1-10 10H54l-16 14V98H26a10 10 0 0 1-10-10V44a10 10 0 0 1 10-10Z"/>
    <text class="bubble-text" x="30" y="61">Map this week’s<tspan x="30" dy="18">earthquakes</tspan></text>
    <path class="spark" d="m148 116 4 11 11 4-11 4-4 11-4-11-11-4 11-4Z"/>`);
}

/** A trail with seven stops, up through the contour lines to a flag. */
function course() {
  const stops = [[34, 140], [84, 122], [128, 136], [172, 108], [150, 74], [206, 60], [262, 74]];
  return frame(`<rect class="land" width="${WIDTH}" height="${HEIGHT}"/>
    <g class="contour">${contours(296, 48, 9, 14, 0.6)}${contours(92, 58, 3, 11, 2.4)}</g>
    <path class="trail" d="M34 140C52 140 62 122 84 122s26 16 44 14 44-6 44-28-26-18-22-34 34-16 56-14 36 16 56 14 20-26 38-34"/>
    ${stops.map(([x, y], index) => `<circle class="stop" cx="${x}" cy="${y}" r="11"/><text class="stop-text" x="${x}" y="${y + 4}">${index + 1}</text>`).join("")}
    <path class="pole" d="M300 42V8"/><path class="flag" d="M301 8l26 8-26 9Z"/>`);
}

/** Four small app windows, each in a new skin's own colors with a drawing of what it is about. */
function skins() {
  const drawings = {
    erg: '<path class="second" d="M44 60C70 34 92 34 112 50s34 14 52 2V70H44Z"/><path class="accent" d="M44 70V58c24-6 40 10 62 6s36-14 58-6v12Z"/><circle class="accent" cx="138" cy="27" r="8"/>',
    fjord: '<path class="second" d="m44 58 26-34 18 22 16-20 24 30 14-14 22 18V70H44Z"/><path class="paper" d="m70 24-9 12 9-3 7 3Zm34 2-7 9 7-2 8 3Z"/><path class="accent" d="M94 62h22l-5 8H99Z"/>',
    arboretum: '<path class="second" d="M58 48h4v22h-4zm42-4h4v26h-4zm43 6h4v20h-4z"/><circle class="accent" cx="60" cy="40" r="13"/><circle class="accent" cx="102" cy="34" r="16"/><circle class="accent" cx="145" cy="42" r="12"/>',
    soundings: '<path class="wave" d="M44 34c20-10 40 10 60 0s40-10 60 0M44 48c20-10 40 10 60 0s40-10 60 0"/><path class="wave wave--deep" d="M44 62c20-10 40 10 60 0s40-10 60 0"/>',
  };
  const window = ([id, drawing], index) => `<g class="skin-window skin-card--${id}" transform="translate(${9 + (index % 2) * 175} ${7 + Math.floor(index / 2) * 79})">
    <rect class="paper" width="167" height="74" rx="6"/><svg width="167" height="74"><rect class="surface" x="44" y="15" width="119" height="55"/>${drawing}</svg>
    <rect class="accent" x="6" y="5" width="22" height="5" rx="2.5"/><path class="lines" d="M7 23h29M7 32h22M7 41h26"/><rect class="accent" x="7" y="56" width="29" height="10" rx="3"/><rect class="edge" x=".5" y=".5" width="166" height="73" rx="6"/></g>`;
  return frame(`<rect class="land" width="${WIDTH}" height="${HEIGHT}"/>${Object.entries(drawings).map(window).join("")}`);
}

/** A map kept in the browser, on top of two earlier ones, with the line that says it was saved. */
function saving() {
  const card = (x, y, content = "") => `<g transform="translate(${x} ${y})"><rect class="card" width="188" height="112" rx="7"/><path class="card-line" d="M12 13h52"/>${content}</g>`;
  const map = `<svg x="8" y="24" width="172" height="80" viewBox="0 0 172 80"><rect class="land" width="172" height="80"/>
    <g class="contour">${contours(122, 34, 5, 12, 1.4)}</g><path class="river" d="M52-10c-12 26 18 38 4 60s-6 26-10 44"/>
    <path class="trail" d="M14 62C40 40 70 66 92 46s26-18 40-14"/></svg>${marker("conifer", 24, 80, 28)}${marker("lookout", 142, 52, 30)}`;
  return frame(`<rect class="land" width="${WIDTH}" height="${HEIGHT}"/><g class="contour">${contours(40, 150, 6, 15, 0.4)}</g>
    <g opacity=".5">${card(134, 12)}</g><g opacity=".78">${card(110, 23)}</g>${card(86, 34, map)}
    <g transform="translate(-6)"><rect class="card" x="104" y="130" width="164" height="28" rx="14"/><circle class="saved" cx="121" cy="144" r="7"/><path class="saved-tick" d="m117.5 144 2.5 2.7 4.5-5"/><text class="saved-text" x="135" y="148.5" data-i18n="workspace:project.kept">Local autosaved</text></g>`);
}

/** One map across the whole window, softened where the header and side panel lie over it. */
function glass() {
  const map = `<rect class="land" width="${WIDTH}" height="${HEIGHT}"/><path class="field" d="M20 96h74l-8 60-78 8Z"/>
    <g class="contour">${contours(262, 86, 8, 13, 1.8)}</g>
    <path class="river" d="M96-10c-16 44 34 60 14 104s-20 40-14 84"/>
    <path class="road-edge" d="M-10 62C60 44 110 74 180 58s110-44 190-22"/><path class="road" d="M-10 62C60 44 110 74 180 58s110-44 190-22"/>
    <circle class="quake" cx="52" cy="112" r="17"/><circle class="quake" cx="118" cy="34" r="11"/><circle class="quake" cx="206" cy="104" r="12"/><circle class="quake" cx="284" cy="72" r="19"/><circle class="quake" cx="322" cy="130" r="9"/>`;
  return frame(`<defs><filter id="news-glass-blur" x="-10%" y="-10%" width="120%" height="120%"><feGaussianBlur stdDeviation="4"/></filter><clipPath id="news-glass-panels"><path d="M0 0H${WIDTH}V24H132V${HEIGHT}H0Z"/></clipPath></defs>
    ${map}<g clip-path="url(#news-glass-panels)"><g filter="url(#news-glass-blur)">${map}</g><rect class="pane" width="${WIDTH}" height="${HEIGHT}"/></g>
    <path class="pane-edge" d="M${WIDTH} 24H132V${HEIGHT}M0 24H132"/>
    <rect class="pane-accent" x="12" y="9" width="34" height="6" rx="3"/><path class="pane-line" d="M286 12h22M322 12h22M14 44h52M14 66h92M14 80h74M14 94h84"/><rect class="pane-accent" x="13" y="116" width="58" height="18" rx="5"/>`);
}

/** One map, greeted from a place for each interface language. */
function languages() {
  const greeting = (x, y, width, text) => `<g transform="translate(${x} ${y})"><path class="bubble" d="M10 0H${width - 10}a10 10 0 0 1 10 10v18a10 10 0 0 1-10 10H34l-10 13-4-13H10a10 10 0 0 1-10-10V10A10 10 0 0 1 10 0Z"/><text class="bubble-text" x="${width / 2}" y="24" text-anchor="middle">${text}</text><circle class="quake-ring" cx="23" cy="62" r="11"/><circle class="quake" cx="23" cy="62" r="6.5"/></g>`;
  return frame(`<rect class="land" width="${WIDTH}" height="${HEIGHT}"/>
    <g class="contour">${contours(286, 118, 7, 14, 1.1)}${contours(56, 40, 4, 13, 2.6)}</g>
    <path class="river" d="M134-10c-18 42 30 62 12 106s-14 42-8 82"/>
    ${greeting(36, 22, 70, "Hello")}${greeting(232, 18, 70, "Hola")}${greeting(138, 82, 62, "Olá")}${greeting(222, 88, 84, "Bonjour")}`);
}

export const STORY_ART = Object.freeze({ languages, saving, glass, skins, trees, vehicles, columns, ai, course });
