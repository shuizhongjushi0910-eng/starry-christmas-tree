"use strict";

let detector = null;
let initPromise = null;
let lastTimestamp = 0;

async function initialize(options = {}) {
  if (initPromise) return initPromise;
  initPromise = (async () => {
    try {
      const { HandLandmarker } = await import("./vision_bundle.mjs");
      const isMobile = Boolean(options && options.isMobile);
      detector = await HandLandmarker.createFromOptions({
        wasmLoaderPath: new URL("./wasm/vision_wasm_internal.js", self.location).href,
        wasmBinaryPath: new URL("./wasm/vision_wasm_internal.wasm", self.location).href
      }, {
        baseOptions: {
          modelAssetPath: new URL("./hand_landmarker.task", self.location).href,
          delegate: "CPU"
        },
        runningMode: "VIDEO",
        numHands: isMobile ? 1 : 2,
        minHandDetectionConfidence: isMobile ? 0.44 : 0.50,
        minHandPresenceConfidence: isMobile ? 0.44 : 0.50,
        minTrackingConfidence: isMobile ? 0.44 : 0.48
      });
      self.postMessage({ type: "ready" });
    } catch (error) {
      self.postMessage({ type: "error", message: (error && error.message) || String(error) });
    }
  })();
  return initPromise;
}

self.onmessage = ({ data }) => {
  if (!data) return;
  if (data.type === "init") {
    initialize(data);
    return;
  }
  const { bitmap, timestamp } = data;
  try {
    if (!detector || !bitmap) {
      self.postMessage({ type: "landmarks", hands: [], aspect: 1, timestamp });
      return;
    }
    const ts = Math.max(lastTimestamp + 1, Math.round(Number(timestamp) || 0));
    lastTimestamp = ts;
    const { landmarks, worldLandmarks, handedness } = detector.detectForVideo(bitmap, ts);
    self.postMessage({
      type: "landmarks",
      hands: (landmarks || []).map((points, index) => ({
        landmarks: points,
        worldLandmarks: worldLandmarks ? worldLandmarks[index] : null,
        label: handedness?.[index]?.[0]?.score > 0.76 ? handedness[index][0].categoryName : ""
      })),
      aspect: bitmap.width && bitmap.height ? (bitmap.width / bitmap.height) : 1,
      timestamp
    });
  } catch (error) {
    self.postMessage({ type: "error", message: (error && error.message) || String(error) });
  } finally {
    try { if (bitmap && typeof bitmap.close === "function") bitmap.close(); } catch (_) {}
  }
};
