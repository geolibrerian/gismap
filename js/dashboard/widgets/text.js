// Markdown goes through markdown.js, which escapes all HTML and allows only http(s) links.
import { renderMarkdown } from "../../markdown.js?v=0.18.2";

export function mount() {
  return {
    update({ widget, body }) {
      body.innerHTML = `<div class="dash-text">${renderMarkdown(widget.config.markdown || "")}</div>`;
      body.querySelectorAll("a").forEach((link) => { link.target = "_blank"; link.rel = "noopener noreferrer"; });
    },
    destroy() {},
  };
}
