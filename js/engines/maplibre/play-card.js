// The small player on the map for a 3D data view that moves (js/view3d-play.js):
// play or pause, the step now shown, and a slider to any step. A MapLibre control.
import { playLabel } from "../../view3d-play.js?v=0.131.0-discover-language";

export class PlayCard {
  constructor({ title, labels, onToggle, onSeek }) { Object.assign(this, { title, labels, onToggle, onSeek }); }

  onAdd() {
    const card = this.element = document.createElement("section");
    card.className = "maplibregl-ctrl view3d-player";
    card.setAttribute("aria-label", `Movement of ${this.title}`);
    card.innerHTML = '<button type="button" class="view3d-player__play"></button><div class="view3d-player__body"><span class="view3d-player__title"></span><strong class="view3d-player__step"></strong><input type="range" min="0" step="0.01" aria-label="Step"></div>';
    this.button = card.querySelector("button");
    this.step = card.querySelector("strong");
    this.slider = card.querySelector("input");
    card.querySelector(".view3d-player__title").textContent = this.title;
    this.slider.max = this.labels.length - 1;
    this.button.addEventListener("click", () => this.onToggle());
    this.slider.addEventListener("input", () => this.onSeek(Number(this.slider.value)));
    return card;
  }

  onRemove() { this.element?.remove(); }

  show({ position, playing }) {
    if (!this.element) return;
    const label = playLabel(this.labels, position);
    if (this.step.textContent !== label) { this.step.textContent = label; this.slider.setAttribute("aria-valuetext", label); }
    if (Number(this.slider.value) !== position) this.slider.value = position;
    if (this.playing === playing) return;
    this.playing = playing;
    this.button.textContent = playing ? "❚❚" : "▶";
    this.button.setAttribute("aria-label", playing ? "Pause" : "Play");
  }

  hide(hidden) { if (this.element) this.element.hidden = hidden; }
}
