// The calculating side of Select by location in a service. A classic worker, because the
// vendored bundle attaches itself to the global scope; the app's own module loads beside it.
importScripts("./vendor/turf-7.4.0.min.js");

const loading = import("./spatial-select-session.js?v=0.105.0-select");
loading.catch(() => {}); // Reported in answer to the first message.
let session = null;

self.onmessage = async ({ data }) => {
  try {
    const { SelectSession } = await loading;
    session ||= new SelectSession(globalThis.turf);
    self.postMessage(session.handle(data));
  } catch (error) {
    self.postMessage({ type: "error", jobId: data.jobId, message: error.message });
  }
};
