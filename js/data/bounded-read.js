// Reads a response only up to a byte limit, so a surprise in size becomes a message
// rather than a tab that runs out of memory.
import { limitError } from "./memory-budget.js?v=0.105.0-select";

export const megabytes = (bytes) => `${Math.round(bytes / (1024 * 1024)).toLocaleString("en-US")} MB`;

/** Hands each chunk to `take` and stops the download as soon as the total passes `maxBytes`. */
export async function readChunks(response, { maxBytes = Infinity, signal, tooLarge, take }) {
  const refuse = () => limitError("response-size", tooLarge);
  // Content-Length counts compressed bytes, so it can rule a file out but never vouch for one.
  if (Number(response.headers?.get?.("content-length")) > maxBytes) { await response.body?.cancel?.().catch(() => {}); throw refuse(); }
  const reader = response.body.getReader();
  let bytes = 0;
  try {
    while (true) {
      signal?.throwIfAborted();
      const { done, value } = await reader.read();
      if (done) return bytes;
      bytes += value.byteLength;
      if (bytes > maxBytes) throw refuse();
      take(value);
    }
  } finally { await reader.cancel().catch(() => {}); reader.releaseLock(); }
}

/** `onBytes(size)` reports how much arrived. */
export async function readJson(response, options) {
  if (!response.body?.getReader) return response.json();
  const decoder = new TextDecoder();
  let text = "";
  const bytes = await readChunks(response, { ...options, take: (chunk) => { text += decoder.decode(chunk, { stream: true }); } });
  const json = JSON.parse(text + decoder.decode());
  options.onBytes?.(bytes);
  return json;
}

export async function readBuffer(response, options) {
  if (!response.body?.getReader) return response.arrayBuffer();
  const chunks = [];
  const bytes = await readChunks(response, { ...options, take: (chunk) => chunks.push(chunk) });
  const whole = new Uint8Array(bytes);
  let offset = 0;
  // Each piece is let go once copied, so the file is not held twice for long.
  while (chunks.length) { const chunk = chunks.shift(); whole.set(chunk, offset); offset += chunk.byteLength; }
  return whole.buffer;
}
