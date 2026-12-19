// The signup form on /gismap-si/. It sends an email address to GISMap SI, which
// keeps the list; nothing is stored in this browser or on gismap.online.
import { siEndpoints } from "./si-connection.js";

const FAILED = "We couldn’t sign you up just now, and your address was not saved. Please try again later.";

/** Send one signup. Resolves once GISMap SI has accepted it; otherwise throws an Error to show. */
export async function sendBetaInterest({ email, website = "" }, { apiBase, fetch = globalThis.fetch }) {
  let response;
  try {
    response = await fetch(`${apiBase}/beta-interest`, {
      method: "POST", credentials: "omit", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email, website }),
    });
  } catch { throw new Error(FAILED); }
  if (response.ok) return;
  if (response.status === 422) throw new Error("Check the email address and try again.");
  if (response.status === 429) throw new Error("Too many signups from your network. Wait a few minutes and try again.");
  throw new Error(FAILED);
}

function attach(form) {
  const input = form.elements.email;
  const button = form.querySelector("button");
  const status = form.querySelector("[role=status]");
  const say = (text, state) => { status.textContent = text; status.dataset.state = state; };
  button.disabled = false;
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const email = input.value.trim();
    input.value = email;
    if (!input.checkValidity()) {
      input.setAttribute("aria-invalid", "true");
      say("Enter an email address, like you@example.com.", "error");
      input.focus();
      return;
    }
    input.removeAttribute("aria-invalid");
    button.disabled = true;
    say("Sending…", "busy");
    try {
      await sendBetaInterest({ email, website: form.elements.website.value }, siEndpoints());
      form.reset();
      say("Thanks. You’re on the list, and we’ll email you about the beta.", "done");
    } catch (error) {
      say(error.message, "error");
    } finally {
      button.disabled = false;
    }
  });
}

const form = globalThis.document?.querySelector("#si-beta-form");
if (form) attach(form);
