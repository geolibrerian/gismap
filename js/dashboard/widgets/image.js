import { safeUrl } from "../widgets.js?v=0.4.0-styles";
import { escapeHtml } from "./common.js?v=0.131.0-discover-language";

export function mount() {
  return {
    update({ widget, body, setStatus }) {
      const url = safeUrl(widget.config.url);
      if (!url) { body.innerHTML = `<div class="dash-setup"><p>Add an https:// image address.</p></div>`; setStatus("setup"); return; }
      body.innerHTML = `<figure class="dash-image"><img src="${escapeHtml(url)}" alt="${escapeHtml(widget.config.alt || "")}" loading="lazy" referrerpolicy="no-referrer" />${widget.config.credit ? `<figcaption>${escapeHtml(widget.config.credit)}</figcaption>` : ""}</figure>`;
      const image = body.querySelector("img");
      image.addEventListener("error", () => setStatus("error", "The image couldn't be loaded from that address."), { once: true });
      image.addEventListener("load", () => setStatus("current", ""), { once: true });
    },
    destroy() {},
  };
}
