(() => {
  "use strict";

  const scriptBase = (document.currentScript && document.currentScript.src) || location.href;
  const workerUrl = new URL("./assets/hand-tracking/worker.js", scriptBase);
  const visionBundleUrl = new URL("./assets/hand-tracking/vision_bundle.mjs", scriptBase).href;
  const wasmLoaderUrl = new URL("./assets/hand-tracking/wasm/vision_wasm_internal.js", scriptBase).href;
  const wasmBinaryUrl = new URL("./assets/hand-tracking/wasm/vision_wasm_internal.wasm", scriptBase).href;
  const modelAssetUrl = new URL("./assets/hand-tracking/hand_landmarker.task", scriptBase).href;

  const ua = (typeof navigator !== "undefined" && navigator.userAgent) ? navigator.userAgent : "";
  const isIOS = /iP(hone|ad|od)/i.test(ua) ||
    (typeof navigator !== "undefined" && navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const isWeChat = /MicroMessenger/i.test(ua);
  const isMobile = isIOS || isWeChat || /Android|Mobile|QQ\/|Weibo|MiuiBrowser|HuaweiBrowser/i.test(ua);
  const safariVerMatch = ua.match(/Version\/(\d+)/);
  const isSafariLike = /Safari/i.test(ua) && !/Chrome|Chromium|Edg/i.test(ua);
  // MediaPipe vision_bundle 在 iOS / 微信 / 低版本 Safari 的 Worker 中会访问 document.createElement 导致崩溃，
  // 因此在这些环境下直接启用主线程 MediaPipe 引擎，其余环境优先 Worker 并在异常时无缝降级至主线程 MediaPipe！
  const preferWorkerEngine = typeof Worker !== "undefined" &&
    typeof OffscreenCanvas !== "undefined" &&
    typeof createImageBitmap === "function" &&
    !isIOS && !isWeChat && !(isSafariLike && (!safariVerMatch || Number(safariVerMatch[1]) < 17));

  let mainThreadDetectorPromise = null;
  let mainThreadLastTs = 0;

  function loadMainThreadDetector() {
    if (mainThreadDetectorPromise) return mainThreadDetectorPromise;
    mainThreadDetectorPromise = (async () => {
      const mod = await import(visionBundleUrl);
      const HandLandmarker = mod.HandLandmarker || (mod.default && mod.default.HandLandmarker);
      if (!HandLandmarker) throw new Error("HandLandmarker 模块加载失败");
      return await HandLandmarker.createFromOptions({
        wasmLoaderPath: wasmLoaderUrl,
        wasmBinaryPath: wasmBinaryUrl
      }, {
        baseOptions: {
          modelAssetPath: modelAssetUrl,
          delegate: "CPU"
        },
        runningMode: "VIDEO",
        numHands: isMobile ? 1 : 2,
        minHandDetectionConfidence: isMobile ? 0.44 : 0.50,
        minHandPresenceConfidence: isMobile ? 0.44 : 0.50,
        minTrackingConfidence: isMobile ? 0.44 : 0.48
      });
    })().catch((err) => {
      mainThreadDetectorPromise = null;
      throw err;
    });
    return mainThreadDetectorPromise;
  }

  const minimumFrameInterval = isMobile ? 48 : 18;
  const staleFrameMs = isMobile ? 1150 : 340;
  const watchdogMs = isMobile ? 950 : 320;
  const startupTimeoutMs = 60000;
  const firstFrameTimeoutMs = 15000;
  const steadyFrameTimeoutMs = 6500;
  const pinchGraceMs = isMobile ? 210 : 150;
  const pinchConfirmMs = 34;
  const pinchReleaseMs = 35;
  const pinchHoldMs = 340;
  const pointConfirmMs = 110;
  const pointGraceMs = 135;
  const pointMissingGraceMs = 120;
  const pointAfterPinchMs = 240;
  const waveLockoutMs = 150;
  const fistConfirmMs = 36;
  const fistArmMs = 110;
  const fistChargeMs = 420;
  const fistReleaseMs = 24;
  const clickTravelLimit = 0.036;
  const zoomDeadzone = 0.085;
  const frameLimit = isMobile ? 192 : 256;
  const idleMissingGraceMs = isMobile ? 220 : 140;
  const fingerBases = [5, 9, 13, 17];

  const clampUnit = value => Math.max(0, Math.min(1, value));
  const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
  function jointAlignment(base, middle, tip) {
    const length = distance(middle, base) * distance(tip, middle);
    if (length < 1e-10) return 0;
    return (
      (middle.x - base.x) * (tip.x - middle.x) +
      (middle.y - base.y) * (tip.y - middle.y) +
      (middle.z - base.z) * (tip.z - middle.z)
    ) / length;
  }

  function readPose(points, screenPinch, otherScreenTip, previous) {
    const palmSize = (distance(points[0], points[9]) + distance(points[5], points[17])) / 2;
    if (palmSize < 1e-5) return {};
    const span = (a, b) => distance(points[a], points[b]) / palmSize;
    let extended = 0, curled = 0, reach = 0;
    const fingers = {};
    const holdingFist = previous === "fist";
    const holdingPoint = previous === "point";
    for (const base of fingerBases) {
      const [mcp, pip, dip, tip] = points.slice(base, base + 4);
      const straight = jointAlignment(mcp, pip, tip);
      const distal = jointAlignment(pip, dip, tip);
      const tipReach = span(0, base + 3);
      const gain = tipReach - span(0, base + 1);
      const isExtended = straight > 0.58 && distal > 0.28 && gain > 0.10;
      const isCurled = (straight < (holdingFist ? 0.56 : 0.38) || distal < 0.24) && gain < 0.18;
      if (isExtended) extended++;
      if (isCurled) curled++;
      fingers[base] = { straight, distal, tipReach, gain, isExtended, isCurled };
      reach += tipReach;
    }
    const pinch = span(4, 8);
    const indexReach = span(0, 8);
    const otherTip = Math.min(span(4, 12), span(4, 16), span(4, 20));
    // 灵敏自然的双指捏合判定（兼顾侧视角指腹厚度，轻捏即响应，同时排除张手挥掌误触！）
    const projectedContact = screenPinch < 0.29 && otherScreenTip > 0.62 &&
      pinch < 0.78 && pinch + 0.16 < otherTip && indexReach > 1.18 &&
      jointAlignment(points[5], points[6], points[8]) < 0.75;
    const fingerContact = projectedContact ||
      (screenPinch < 0.37 && pinch < 0.65) ||
      (pinch < 0.36 && screenPinch < 0.58) ||
      (pinch < 0.47 && screenPinch < 0.50);
    const indexIsClosest = pinch + 0.05 < otherTip || (indexReach > 1.25 && pinch < otherTip + 0.025);
    const fistShape = extended === 0 && curled >= 3 &&
      (fingers[5].isCurled || fingers[5].straight < 0.48) &&
      reach / 4 < (holdingFist ? 1.52 : 1.42) && span(4, 5) < (holdingFist ? 1.05 : 0.96) &&
      span(4, 0) < (holdingFist ? 1.74 : 1.62);
    const pinchWithCurledFingers = fingerContact && indexReach > 1.08 && pinch + 0.10 < otherTip;
    const fist = fistShape && (holdingFist || !pinchWithCurledFingers);
    const touching = !fist && fingerContact && indexIsClosest && (indexReach > 1.06 || pinch + 0.13 < otherTip);
    // 单指瞄准（进入时要求其余三指全部明确收拢，彻底与张手挥掌隔离；进入后保持顺滑稳态！）
    const idx = fingers[5], mid = fingers[9], rng = fingers[13], pnk = fingers[17];
    const otherExtended = (mid.isExtended ? 1 : 0) + (rng.isExtended ? 1 : 0) + (pnk.isExtended ? 1 : 0);
    const otherCurled = (mid.isCurled || mid.straight < 0.46 ? 1 : 0) +
      (rng.isCurled || rng.straight < 0.48 ? 1 : 0) +
      (pnk.isCurled || pnk.straight < 0.50 ? 1 : 0);
    const otherMaxReach = Math.max(mid.tipReach, rng.tipReach, pnk.tipReach);
    const indexStraight = idx.straight > (holdingPoint ? 0.56 : 0.78) &&
      idx.distal > (holdingPoint ? 0.24 : 0.46) &&
      idx.gain > (holdingPoint ? 0.09 : 0.16) &&
      idx.tipReach > (holdingPoint ? 1.32 : 1.50);
    const othersTucked = otherExtended === 0 &&
      (holdingPoint
        ? (otherCurled >= 2 && (otherCurled === 3 || idx.tipReach - otherMaxReach > 0.28))
        : (otherCurled === 3 && idx.tipReach - otherMaxReach > 0.30));
    const thumbTucked = Math.min(span(4, 10), span(4, 6), span(4, 9)) < (holdingPoint ? 0.70 : 0.60);
    const thumbClearlyAway = (thumbTucked && pinch > (holdingPoint ? 0.56 : 0.72) && screenPinch > (holdingPoint ? 0.46 : 0.60)) ||
      (pinch > (holdingPoint ? 0.74 : 0.90) && screenPinch > (holdingPoint ? 0.62 : 0.76));
    // 已按用户要求移除单指指向手势，彻底保留最纯粹零误触的三态手势（张手挥动 / 两指捏合 / 握拳绽放）
    const point = false && !fist && !touching && indexStraight && othersTucked && thumbClearlyAway;
    // Use the visible distance for zoom, with a bounded correction for depth and perspective.
    const screenGap = Math.min(pinch * 1.58 + 0.04, screenPinch);
    const depthGap = Math.min(pinch, screenGap * 1.40 + 0.10);
    return {
      fist,
      touching,
      point,
      pinchGap: pinch,
      otherFingersOpen: otherExtended >= 2,
      apart: !touching && ((pinch > 0.43 && screenPinch > 0.39) || (pinch > 0.54 && screenPinch > 0.26)),
      wide: !touching && ((pinch > 0.74 && screenPinch > 0.49) || (pinch > 0.52 && screenPinch > 0.86) ||
        (pinch > 0.94 && screenPinch > 0.36)),
      open: extended >= 3 && curled === 0 && pinch > 0.50,
      aperture: screenGap * 0.74 + depthGap * 0.26
    };
  }

  function mirror(point) {
    return { x: clampUnit(1 - point.x), y: clampUnit(point.y) };
  }

  function readPalm(points, aspect) {
    const center = [0, 5, 9, 13, 17].reduce((sum, index) => ({
      x: sum.x + points[index].x / 5,
      y: sum.y + points[index].y / 5
    }), { x: 0, y: 0 });
    const width = Math.hypot(points[5].x - points[17].x, (points[5].y - points[17].y) / aspect);
    const height = Math.hypot(points[0].x - points[9].x, (points[0].y - points[9].y) / aspect);
    return {
      ...mirror(center),
      size: (width + height) / 2,
      // Using the larger palm axis keeps camera-distance zoom stable under mild wrist rotation.
      depthSize: Math.max(width * 1.12, height),
      angle: Math.atan2((points[17].y - points[5].y) / aspect, points[5].x - points[17].x)
    };
  }

  function filterWeight(cutoff, elapsed) {
    const rate = 2 * Math.PI * cutoff * elapsed;
    return rate / (1 + rate);
  }

  // 1€ uses slower filtering while the hand is still and a higher cutoff
  // while it moves, so a deliberate sweep stays responsive.
  // https://gery.casiez.net/1euro/
  class OneEuro {
    constructor(minCutoff, speedGain) {
      this.minCutoff = minCutoff;
      this.speedGain = speedGain;
      this.reset();
    }

    reset() {
      this.raw = null;
      this.velocity = 0;
    }

    sample(value, elapsed) {
      if (this.raw === null) {
        this.raw = this.value = value;
        return value;
      }
      const derivative = (value - this.raw) / elapsed;
      this.velocity += (derivative - this.velocity) * filterWeight(2, elapsed);
      const cutoff = this.minCutoff + this.speedGain * Math.abs(this.velocity);
      this.value += (value - this.value) * filterWeight(cutoff, elapsed);
      this.raw = value;
      return this.value;
    }
  }

  class ParticleHandTracker {
    constructor({ video, onHand, onStatus = () => {}, canInteract = () => true }) {
      this.video = video;
      this.onHand = onHand;
      this.onStatus = onStatus;
      this.session = null;
      this.canInteract = canInteract;
      this.epoch = 0;
      this.nextTrackId = 0;
      this.cooldownUntil = -Infinity;
      this.pinchCooldownUntil = -Infinity;
      this.pointCooldownUntil = -Infinity;
      this.peaceCooldownUntil = -Infinity;
      this.peaceHoldMs = 0;
      this.peaceLatched = false;
      this.lastPinchGap = null;
      this.tracks = [];
      this.primaryTrackId = null;
      this.focusX = new OneEuro(4.0, 7.5);
      this.focusY = new OneEuro(4.0, 7.5);
      this.pointX = new OneEuro(5.8, 13.0);
      this.pointY = new OneEuro(5.8, 13.0);
      this.palmScale = new OneEuro(2.6, 5.0);
      this.clearHand();
    }

    start() {
      if (this.session) return this.session.ready;

      this.onStatus("loading");
      if (!preferWorkerEngine) {
        return this.startMainThreadEngine();
      }
      return this.startWorkerEngine();
    }

    ensureCaptureCanvas(width, height) {
      if (!this.captureCanvas) {
        this.captureCanvas = document.createElement("canvas");
        this.captureCtx = this.captureCanvas.getContext("2d", { willReadFrequently: false });
      }
      if (this.captureCanvas.width !== width || this.captureCanvas.height !== height) {
        this.captureCanvas.width = width;
        this.captureCanvas.height = height;
      }
      return this.captureCanvas;
    }

    startWorkerEngine() {
      let worker;
      try {
        worker = new Worker(workerUrl);
      } catch (_) {
        return this.startMainThreadEngine();
      }

      const session = {
        mode: "worker",
        worker,
        detector: null,
        settled: false,
        frameId: null,
        inFlight: false,
        gotFirstFrame: false,
        lastFrame: -Infinity,
        lastMediaTime: -1,
        useCanvasBitmap: isMobile
      };
      this.session = session;
      session.ready = new Promise((resolve, reject) => {
        session.resolve = resolve;
        session.reject = reject;
      });
      session.timeout = setTimeout(() => {
        this.fallbackToMainThread(session, new Error("Worker 手势识别启动超时"));
      }, startupTimeoutMs);

      worker.addEventListener("message", ({ data }) => {
        if (this.session !== session) return;
        switch (data.type) {
          case "ready":
            clearTimeout(session.timeout);
            session.settled = true;
            session.resolve();
            this.onStatus("ready");
            this.scheduleFrame(session);
            break;
          case "landmarks":
            clearTimeout(session.timeout);
            session.inFlight = false;
            session.gotFirstFrame = true;
            if (session.captureEpoch === this.epoch && this.canInteract() &&
                performance.now() - data.timestamp < staleFrameMs) {
              this.updateHand(data);
              if (this.hand) {
                clearTimeout(this.watchdog);
                this.watchdog = setTimeout(() => this.clearHand(), watchdogMs);
              }
            }
            break;
          case "error":
            this.fallbackToMainThread(session, new Error(data.message));
            break;
        }
      });
      worker.addEventListener("error", (event) => {
        event.preventDefault();
        this.fallbackToMainThread(session, new Error(event.message || "Worker 手势识别无法运行"));
      });
      worker.addEventListener("messageerror", () => {
        this.fallbackToMainThread(session, new Error("Worker 无法读取帧"));
      });

      try {
        worker.postMessage({ type: "init", isMobile });
      } catch (err) {
        this.fallbackToMainThread(session, err);
      }
      return session.ready;
    }

    fallbackToMainThread(workerSession, err) {
      if (this.session !== workerSession) return;
      clearTimeout(workerSession.timeout);
      if (workerSession.frameId !== null) {
        if (this.video.cancelVideoFrameCallback) this.video.cancelVideoFrameCallback(workerSession.frameId);
        else cancelAnimationFrame(workerSession.frameId);
      }
      try { workerSession.worker && workerSession.worker.terminate(); } catch (_) {}
      this.session = null;
      this.clearHand();

      const fallbackPromise = this.startMainThreadEngine();
      if (!workerSession.settled) {
        fallbackPromise.then(
          () => workerSession.resolve(),
          (e) => workerSession.reject(e || err)
        );
      }
    }

    startMainThreadEngine() {
      const session = {
        mode: "main",
        worker: null,
        detector: null,
        settled: false,
        frameId: null,
        inFlight: false,
        gotFirstFrame: false,
        lastFrame: -Infinity,
        lastMediaTime: -1,
        errorStreak: 0
      };
      this.session = session;
      session.ready = new Promise((resolve, reject) => {
        session.resolve = resolve;
        session.reject = reject;
      });
      session.timeout = setTimeout(() => {
        this.fail(session, new Error("手势识别模型加载超时，请检查网络后重试"));
      }, startupTimeoutMs);

      loadMainThreadDetector().then((detector) => {
        if (this.session !== session) return;
        clearTimeout(session.timeout);
        session.detector = detector;
        session.settled = true;
        session.resolve();
        this.onStatus("ready");
        this.scheduleFrame(session);
      }).catch((error) => {
        this.fail(session, error || new Error("主线程手势引擎启动失败"));
      });
      return session.ready;
    }

    stop() {
      if (!this.session) return;
      this.close(new DOMException("已停止手势识别", "AbortError"));
      this.onStatus("stopped");
    }

    close(error) {
      const session = this.session;
      this.session = null;
      clearTimeout(session.timeout);
      if (session.frameId !== null) {
        if (this.video.cancelVideoFrameCallback) this.video.cancelVideoFrameCallback(session.frameId);
        else cancelAnimationFrame(session.frameId);
      }
      if (session.worker) {
        try { session.worker.terminate(); } catch (_) {}
      }
      if (!session.settled) session.reject(error);
      this.clearHand();
    }

    fail(session, error) {
      if (this.session !== session) return;
      this.close(error);
      this.onStatus("error", error);
    }

    scheduleFrame(session) {
      if (this.session !== session) return;
      const handleFrame = (now, frame) => {
        session.frameId = null;
        this.scheduleFrame(session);
        const mediaTime = frame?.mediaTime ?? this.video.currentTime;
        const vw = this.video.videoWidth || 0;
        const vh = this.video.videoHeight || 0;
        if (!this.canInteract() || document.hidden || session.inFlight || this.video.readyState < 2 ||
            vw < 16 || vh < 16 ||
            (mediaTime > 0 && mediaTime === session.lastMediaTime) ||
            now - session.lastFrame < minimumFrameInterval - 1) return;

        session.lastFrame = now;
        session.lastMediaTime = mediaTime;
        if (session.mode === "main") {
          this.processMainThreadFrame(session, now);
        } else {
          this.sendFrame(session, now);
        }
      };
      // iOS Safari / 微信 WebView 上使用标准 requestAnimationFrame 比 requestVideoFrameCallback 更稳定
      session.frameId = (!isIOS && !isWeChat && this.video.requestVideoFrameCallback)
        ? this.video.requestVideoFrameCallback(handleFrame)
        : requestAnimationFrame(handleFrame);
    }

    processMainThreadFrame(session, now) {
      if (!session.detector) return;
      session.inFlight = true;
      session.captureEpoch = this.epoch;
      try {
        const vw = this.video.videoWidth;
        const vh = this.video.videoHeight;
        if (!vw || !vh) {
          session.inFlight = false;
          return;
        }
        const scale = Math.min(1, frameLimit / Math.max(vw, vh));
        const cw = Math.max(32, Math.round(vw * scale));
        const ch = Math.max(32, Math.round(vh * scale));
        const canvas = this.ensureCaptureCanvas(cw, ch);
        this.captureCtx.drawImage(this.video, 0, 0, cw, ch);
        const ts = Math.max(mainThreadLastTs + 1, Math.round(now));
        mainThreadLastTs = ts;
        const res = session.detector.detectForVideo(canvas, ts);
        session.inFlight = false;
        session.gotFirstFrame = true;
        session.errorStreak = 0;
        if (this.session !== session || session.captureEpoch !== this.epoch || !this.canInteract()) return;
        const hands = (res && res.landmarks ? res.landmarks : []).map((points, index) => ({
          landmarks: points,
          worldLandmarks: res.worldLandmarks ? res.worldLandmarks[index] : null,
          label: res.handedness?.[index]?.[0]?.score > 0.76 ? res.handedness[index][0].categoryName : ""
        }));
        this.updateHand({
          hands,
          aspect: cw / ch,
          timestamp: performance.now()
        });
        if (this.hand) {
          clearTimeout(this.watchdog);
          this.watchdog = setTimeout(() => this.clearHand(), watchdogMs);
        }
      } catch (error) {
        session.inFlight = false;
        session.errorStreak = (session.errorStreak || 0) + 1;
        if (session.errorStreak >= 5) {
          this.fail(session, error);
        }
      }
    }

    async sendFrame(session, now) {
      session.inFlight = true;
      session.captureEpoch = this.epoch;
      let bitmap;
      try {
        const width = this.video.videoWidth;
        const height = this.video.videoHeight;
        if (!width || !height) {
          session.inFlight = false;
          return;
        }
        const scale = Math.min(1, frameLimit / Math.max(width, height));
        const cw = Math.max(32, Math.round(width * scale));
        const ch = Math.max(32, Math.round(height * scale));
        if (session.useCanvasBitmap) {
          const canvas = this.ensureCaptureCanvas(cw, ch);
          this.captureCtx.drawImage(this.video, 0, 0, cw, ch);
          bitmap = await createImageBitmap(canvas);
        } else {
          try {
            bitmap = await createImageBitmap(this.video, {
              resizeWidth: cw,
              resizeHeight: ch,
              resizeQuality: "low"
            });
          } catch (_) {
            session.useCanvasBitmap = true;
            const canvas = this.ensureCaptureCanvas(cw, ch);
            this.captureCtx.drawImage(this.video, 0, 0, cw, ch);
            bitmap = await createImageBitmap(canvas);
          }
        }
        if (this.session !== session) {
          bitmap.close();
          return;
        }
        if (session.captureEpoch !== this.epoch || !this.canInteract()) {
          bitmap.close();
          session.inFlight = false;
          return;
        }
        session.worker.postMessage({ bitmap, timestamp: now }, [bitmap]);
        const waitMs = session.gotFirstFrame ? steadyFrameTimeoutMs : firstFrameTimeoutMs;
        session.timeout = setTimeout(() => {
          this.fallbackToMainThread(session, new Error("手势帧处理超时"));
        }, waitMs);
      } catch (error) {
        bitmap?.close();
        this.fallbackToMainThread(session, error);
      }
    }

    prepareCandidates(items, aspect) {
      const raw = (items || []).filter(({ landmarks }) =>
        landmarks?.length === 21 && landmarks.every(({ x, y, z }) =>
          Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z)
        )
      ).map(item => {
        const palm = readPalm(item.landmarks, aspect);
        return { ...item, palm, tip: mirror(item.landmarks[8]) };
      }).filter(({ palm }) => palm.size >= 0.033);
      const candidates = [];
      for (const item of raw) {
        const duplicate = candidates.some(existing =>
          Math.hypot(existing.palm.x - item.palm.x, (existing.palm.y - item.palm.y) / aspect) <
            Math.min(existing.palm.size, item.palm.size) * 0.25 &&
          Math.hypot(existing.landmarks[0].x - item.landmarks[0].x, existing.landmarks[0].y - item.landmarks[0].y) < 0.035 &&
          Math.hypot(existing.landmarks[9].x - item.landmarks[9].x, existing.landmarks[9].y - item.landmarks[9].y) < 0.035
        );
        if (!duplicate) candidates.push(item);
      }
      return candidates;
    }

    trackMatchCost(track, item, aspect, timestamp) {
      const isPrimary = track.id === this.primaryTrackId;
      const dt = Math.min(0.11, Math.max(0.008, (timestamp - track.lastSeen) / 1000));
      const fastAction = isPrimary && (this.action === "pinch" || this.action === "point");
      const reach = fastAction
        ? Math.min(0.28, Math.max(0.08, track.palm.size * 0.96) + dt * 1.15)
        : Math.min(0.20, Math.max(0.06, track.palm.size * 0.72) + dt * 0.72);
      const d = Math.hypot(item.palm.x - track.palm.x, (item.palm.y - track.palm.y) / aspect);
      const sizeChange = item.palm.size / track.palm.size;
      if (d > reach || sizeChange < (fastAction ? 0.44 : 0.56) || sizeChange > (fastAction ? 2.18 : 1.78)) {
        return Infinity;
      }
      const labelChanged = track.label && item.label && track.label !== item.label;
      if (labelChanged && ((isPrimary && this.action === "fist") || d > reach * 0.63 ||
          sizeChange < 0.70 || sizeChange > 1.46)) {
        return Infinity;
      }
      return d + Math.abs(Math.log(sizeChange)) * 0.055 + (labelChanged ? 0.045 : 0);
    }

    syncTracks(candidates, aspect, timestamp) {
      this.tracks = this.tracks.filter(track => timestamp - track.lastSeen <= staleFrameMs);
      const costs = candidates.map(item =>
        this.tracks.map(track => this.trackMatchCost(track, item, aspect, timestamp))
      );
      const matched = new Array(candidates.length).fill(-1);
      if (candidates.length === 1) {
        let bestIdx = -1;
        let bestCost = Infinity;
        for (let t = 0; t < this.tracks.length; t++) {
          if (costs[0][t] < bestCost) {
            bestCost = costs[0][t];
            bestIdx = t;
          }
        }
        matched[0] = bestIdx;
      } else if (candidates.length === 2) {
        let bestCount = -1;
        let bestHasPrimary = -1;
        let bestCost = Infinity;
        let bestPair = [-1, -1];
        const trackCount = this.tracks.length;
        for (let t0 = -1; t0 < trackCount; t0++) {
          const c0 = t0 === -1 ? 0 : costs[0][t0];
          if (!Number.isFinite(c0)) continue;
          for (let t1 = -1; t1 < trackCount; t1++) {
            if (t1 !== -1 && t1 === t0) continue;
            const c1 = t1 === -1 ? 0 : costs[1][t1];
            if (!Number.isFinite(c1)) continue;
            const count = (t0 !== -1 ? 1 : 0) + (t1 !== -1 ? 1 : 0);
            const hasPrimary = (t0 !== -1 && this.tracks[t0].id === this.primaryTrackId) ||
              (t1 !== -1 && this.tracks[t1].id === this.primaryTrackId) ? 1 : 0;
            const total = c0 + c1;
            if (count > bestCount ||
                (count === bestCount && hasPrimary > bestHasPrimary) ||
                (count === bestCount && hasPrimary === bestHasPrimary && total < bestCost)) {
              bestCount = count;
              bestHasPrimary = hasPrimary;
              bestCost = total;
              bestPair = [t0, t1];
            }
          }
        }
        matched[0] = bestPair[0];
        matched[1] = bestPair[1];
      } else if (candidates.length > 2) {
        const usedTracks = new Set();
        for (let c = 0; c < candidates.length; c++) {
          let bestIdx = -1;
          let bestCost = Infinity;
          for (let t = 0; t < this.tracks.length; t++) {
            if (!usedTracks.has(t) && costs[c][t] < bestCost) {
              bestCost = costs[c][t];
              bestIdx = t;
            }
          }
          if (bestIdx !== -1) {
            matched[c] = bestIdx;
            usedTracks.add(bestIdx);
          }
        }
      }

      const entries = [];
      for (let c = 0; c < candidates.length; c++) {
        const item = candidates[c];
        let track = matched[c] !== -1 ? this.tracks[matched[c]] : null;
        let dtStep = 33;
        if (track) {
          dtStep = Math.max(8, Math.min(150, timestamp - track.lastSeen));
          const dtSec = dtStep / 1000;
          const instPalmVx = (item.palm.x - track.palm.x) / dtSec;
          const instPalmVy = ((item.palm.y - track.palm.y) / aspect) / dtSec;
          const instTipVx = (item.tip.x - track.tip.x) / dtSec;
          const instTipVy = ((item.tip.y - track.tip.y) / aspect) / dtSec;
          // Signed-velocity low-pass rejects back-and-forth webcam jitter on a stationary phone hand
          // while staying responsive to deliberate directional movement.
          const velAlpha = Math.min(0.65, dtSec / (0.065 + dtSec));
          track.vx += (instPalmVx - track.vx) * velAlpha;
          track.vy += (instPalmVy - track.vy) * velAlpha;
          track.tipVx += (instTipVx - track.tipVx) * velAlpha;
          track.tipVy += (instTipVy - track.tipVy) * velAlpha;
          const palmSpeed = Math.hypot(track.vx, track.vy);
          const speed = Math.max(palmSpeed, Math.hypot(track.tipVx, track.tipVy) * 0.85);
          track.palmSpeed = track.palmSpeed === undefined
            ? palmSpeed
            : (track.palmSpeed + (palmSpeed - track.palmSpeed) * (palmSpeed > track.palmSpeed ? 0.55 : 0.28));
          const alpha = speed > track.motion ? 0.50 : 0.24;
          track.motion += (speed - track.motion) * alpha;
          if (speed < 0.11) {
            track.stillMs = Math.min(6000, track.stillMs + dtStep);
          } else if (speed > 0.18) {
            track.stillMs = Math.max(0, track.stillMs - dtStep * 4);
            track.lastMovedAt = timestamp;
          } else {
            track.stillMs = Math.max(0, track.stillMs - dtStep);
          }
          track.labelChanged = Boolean(track.label && item.label && track.label !== item.label);
          track.palm = item.palm;
          track.tip = item.tip;
          track.label = item.label || track.label;
          track.lastSeen = timestamp;
        } else {
          track = {
            id: ++this.nextTrackId,
            palm: item.palm,
            tip: item.tip,
            label: item.label || "",
            firstSeen: timestamp,
            lastSeen: timestamp,
            vx: 0,
            vy: 0,
            tipVx: 0,
            tipVy: 0,
            palmSpeed: 0,
            motion: 0,
            stillMs: 0,
            lastMovedAt: timestamp,
            lastSeparatedAt: -Infinity,
            lastNonFistAt: -Infinity,
            lastOpenWaveAt: -Infinity,
            lastPinchGap: null,
            pinchDelta: 0,
            openMs: 0,
            pointMs: 0,
            touchMs: 0,
            fistMs: 0,
            challengerMs: 0,
            labelChanged: false
          };
          this.tracks.push(track);
        }

        const isPrimary = track.id === this.primaryTrackId;
        const screen = item.landmarks;
        const world = item.worldLandmarks;
        const measured = world?.length === 21 && world.every(({ x, y, z }) =>
          Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z)
        ) ? world : screen.map(({ x, y, z }) => ({ x, y: y / aspect, z }));
        const screenGap = tip => Math.hypot(screen[4].x - screen[tip].x, (screen[4].y - screen[tip].y) / aspect) / item.palm.size;
        const pose = readPose(
          measured,
          screenGap(8),
          Math.min(screenGap(12), screenGap(16), screenGap(20)),
          isPrimary ? this.action : "idle"
        );
        track.pinchDelta = Number.isFinite(track.lastPinchGap) && Number.isFinite(pose.pinchGap)
          ? pose.pinchGap - track.lastPinchGap : 0;
        if (Number.isFinite(pose.pinchGap)) track.lastPinchGap = pose.pinchGap;
        if (!pose.touching && (!isPrimary || this.action === "idle" || this.action === "point")) {
          track.lastSeparatedAt = timestamp;
        }
        if (!pose.fist) track.lastNonFistAt = timestamp;
        // 仅在真正快速张手挥掌（手掌整体平移速度 > 0.36）时才记入挥掌锁，轻调手位后立刻捏合秒响应！
        if (pose.open && (track.palmSpeed || 0) > 0.36) track.lastOpenWaveAt = timestamp;
        track.openMs = pose.open ? Math.min(4000, track.openMs + dtStep) : 0;
        track.pointMs = pose.point ? Math.min(4000, track.pointMs + dtStep) : 0;
        track.touchMs = pose.touching ? Math.min(4000, track.touchMs + dtStep) : 0;
        track.fistMs = pose.fist ? Math.min(4000, track.fistMs + dtStep) : 0;

        entries.push({ item, track, palm: item.palm, pose, isPrimary, dtStep });
      }
      return entries;
    }

    isEdgeParked(entry) {
      const edge = Math.min(entry.palm.x, 1 - entry.palm.x, 1 - entry.palm.y);
      return edge < 0.22 && entry.track.stillMs > 350 && !entry.pose.open && !entry.pose.point;
    }

    hasFreshPinch(entry, timestamp) {
      return Boolean(entry.pose.touching && (
        timestamp - entry.track.lastSeparatedAt < 2500 ||
        entry.track.stillMs < 650 ||
        entry.track.motion > 0.11
      ));
    }

    hasFreshFist(entry, timestamp) {
      return Boolean(entry.pose.fist && (
        (timestamp - entry.track.lastNonFistAt < 1400 && entry.track.stillMs < 900) ||
        (timestamp - entry.track.firstSeen < 700 && !this.isEdgeParked(entry))
      ));
    }

    initialHandScore(entry, timestamp) {
      const { palm, pose, track } = entry;
      let score = 0;
      if (pose.point) score += 100;
      else if (this.hasFreshPinch(entry, timestamp)) score += 92;
      else if (pose.open) score += 60;
      else if (this.hasFreshFist(entry, timestamp)) score += 45;
      else if (pose.touching) score += 15;
      score += Math.min(45, track.motion * 80);
      if (track.stillMs > 400) score -= Math.min(35, (track.stillMs - 400) * 0.03);
      const centerDist = Math.hypot(palm.x - 0.5, palm.y - 0.45);
      score += Math.max(0, 18 - centerDist * 28);
      if (palm.y > 0.72) score -= 14;
      score += Math.min(10, palm.size * 28);
      return score;
    }

    arbitrateHand(entries, timestamp) {
      if (!entries.length) return { selected: null, switched: false, holdGrace: false };
      if (this.primaryTrackId === null) {
        const best = entries.slice().sort((a, b) =>
          this.initialHandScore(b, timestamp) - this.initialHandScore(a, timestamp)
        )[0];
        return { selected: best, switched: false, holdGrace: false };
      }

      const primaryEntry = entries.find(entry => entry.isPrimary);
      const others = entries.filter(entry => !entry.isPrimary);

      if (!primaryEntry) {
        const bestOther = others.slice().sort((a, b) =>
          this.initialHandScore(b, timestamp) - this.initialHandScore(a, timestamp)
        )[0];
        if (bestOther.pose.point || this.hasFreshPinch(bestOther, timestamp)) {
          return { selected: bestOther, switched: true, holdGrace: false };
        }
        const inPinchGrace = Boolean(this.pinch && timestamp - this.lastSeen <= pinchGraceMs);
        const inPointGrace = this.action === "point" && timestamp - this.lastSeen <= pointMissingGraceMs;
        const inFistGrace = this.action === "fist" && timestamp - this.lastSeen <= 100;
        const otherIsStaticPassive = bestOther.track.stillMs > 350 &&
          bestOther.track.motion < 0.11 && !bestOther.pose.open;
        const inIdleBlurGrace = this.action === "idle" &&
          timestamp - this.lastSeen <= idleMissingGraceMs && otherIsStaticPassive;
        if (inPinchGrace || inPointGrace || inFistGrace || inIdleBlurGrace) {
          return { selected: null, switched: false, holdGrace: true };
        }
        return { selected: bestOther, switched: true, holdGrace: false };
      }

      if (!others.length) {
        primaryEntry.track.challengerMs = 0;
        return { selected: primaryEntry, switched: false, holdGrace: false };
      }

      const challenger = others.slice().sort((a, b) =>
        this.initialHandScore(b, timestamp) - this.initialHandScore(a, timestamp)
      )[0];

      const primaryPointing = this.action === "point";
      const primaryPinching = this.action === "pinch" && Boolean(this.pinch);
      const primaryPinchStale = primaryPinching && this.pinch.manipulating &&
        primaryEntry.track.stillMs > 750 && primaryEntry.track.motion < 0.085 && !this.hand?.zooming;
      const primaryPinchStill = primaryPinching &&
        primaryEntry.track.stillMs > 300 && primaryEntry.track.motion < 0.085 && !this.hand?.zooming;
      const primaryFisting = this.action === "fist";
      const primaryFistStale = primaryFisting &&
        primaryEntry.track.stillMs > 650 && primaryEntry.track.motion < 0.085 && this.heldMs > 800;
      const primaryFistStill = primaryFisting &&
        primaryEntry.track.stillMs > 250 && primaryEntry.track.motion < 0.095;

      // Never let a passive second hand steal control from an active point or live moving pinch.
      if (primaryPointing || (primaryPinching && !primaryPinchStill)) {
        challenger.track.challengerMs = 0;
        return { selected: primaryEntry, switched: false, holdGrace: false };
      }

      // 1. Deliberate point takes over immediately from an idle or motionless phone-grip pinch/fist.
      if (challenger.pose.point &&
          (this.action === "idle" || primaryPinchStill || primaryFistStill)) {
        return { selected: challenger, switched: true, holdGrace: false };
      }

      // 2. Fresh pinch takes over immediately from an idle, stale static pinch, or motionless fist.
      if (this.hasFreshPinch(challenger, timestamp) &&
          (this.action === "idle" || primaryPinchStale || primaryFistStill)) {
        return { selected: challenger, switched: true, holdGrace: false };
      }

      // 3. Fresh fist takes over promptly when the primary hand is idle/stationary or stuck in a stale/phone-grip pose.
      const primaryPhoneFist = primaryFistStale || (
        primaryFistStill &&
        timestamp - challenger.track.lastNonFistAt < 900 &&
        primaryEntry.track.stillMs > challenger.track.stillMs + 250
      );
      if (this.hasFreshFist(challenger, timestamp) &&
          (this.action === "idle" || primaryPinchStale || primaryPhoneFist) &&
          !primaryEntry.pose.point && !this.hasFreshPinch(primaryEntry, timestamp) &&
          (primaryEntry.track.stillMs > 260 || (!primaryEntry.pose.open && primaryEntry.track.motion < 0.14))) {
        return { selected: challenger, switched: true, holdGrace: false };
      }

      // 4. Active waving or an openly raised palm smoothly takes over from an idle or motionless phone-grip hand.
      if (this.action === "idle" || primaryPinchStale || primaryFistStale || primaryFistStill) {
        const primaryStillEnough = primaryEntry.track.stillMs > 160 ||
          (primaryEntry.track.motion < 0.08 && !primaryEntry.pose.open);
        const wavingOverFist = primaryFisting && !primaryFistStale;
        const minMotion = wavingOverFist ? 0.22 : 0.16;
        const motionTakeover = primaryStillEnough &&
          challenger.track.stillMs < 140 &&
          challenger.track.motion > Math.max(minMotion, primaryEntry.track.motion * 2.1 + 0.08) &&
          (!wavingOverFist || challenger.pose.open);
        const openOverStatic = !wavingOverFist &&
          challenger.pose.open && challenger.track.openMs >= 90 &&
          !primaryEntry.pose.open && primaryEntry.track.stillMs > 300 && primaryEntry.track.motion < 0.11;
        if (motionTakeover || openOverStatic) {
          challenger.track.challengerMs += challenger.dtStep;
          const threshold = motionTakeover && challenger.pose.open ? 55 : 90;
          if (challenger.track.challengerMs >= threshold) {
            return { selected: challenger, switched: true, holdGrace: false };
          }
        } else {
          challenger.track.challengerMs = Math.max(0, challenger.track.challengerMs - challenger.dtStep * 2);
        }
      } else {
        challenger.track.challengerMs = 0;
      }

      return { selected: primaryEntry, switched: false, holdGrace: false };
    }

    switchPrimary(entry, timestamp) {
      const { track } = entry;
      this.pinch = null;
      this.action = "idle";
      this.candidate = null;
      this.candidateSince = timestamp;
      this.candidateFrames = 0;
      this.heldMs = 0;
      this.uncertainSince = null;
      this.cooldownUntil = -Infinity;
      this.pinchCooldownUntil = -Infinity;
      this.pointCooldownUntil = -Infinity;
      this.lastSeparatedAt = track.lastSeparatedAt;
      this.lastPinchGap = track.lastPinchGap;
      this.primaryTrackId = track.id;
      this.primary = { palm: track.palm, label: track.label };
      this.focusX.reset();
      this.focusY.reset();
      this.pointX.reset();
      this.pointY.reset();
      this.palmScale.reset();
      for (const item of this.tracks) item.challengerMs = 0;
    }

    updateHand({ hands, landmarks, worldLandmarks, aspect = 1, timestamp }) {
      if (!this.canInteract() || !Number.isFinite(timestamp)) {
        this.clearHand();
        return;
      }
      if (timestamp <= this.lastSeen) return;
      if (timestamp - this.lastSeen >= staleFrameMs && this.hand) this.clearHand();
      const rawHands = hands || (landmarks ? [{ landmarks, worldLandmarks }] : []);
      const candidates = this.prepareCandidates(rawHands, aspect);
      const entries = this.syncTracks(candidates, aspect, timestamp);
      const { selected, switched, holdGrace } = this.arbitrateHand(entries, timestamp);
      if (!selected) {
        if (this.pinch && timestamp - this.lastSeen <= pinchGraceMs) {
          this.pinch.canClick = false;
          this.pinch.separation = null;
          return;
        }
        if (this.action === "point" && timestamp - this.lastSeen <= pointMissingGraceMs) {
          return;
        }
        if (holdGrace) return;
        this.clearHand();
        return;
      }
      const dt = Math.min(isMobile ? 160 : 100, Math.max(8, timestamp - this.lastSeen));
      this.lastSeen = timestamp;
      if (switched) {
        this.switchPrimary(selected, timestamp);
      } else {
        if (selected.track.labelChanged) {
          this.lastSeparatedAt = -Infinity;
          selected.track.lastSeparatedAt = -Infinity;
          if (this.pinch) this.pinch.canClick = false;
        }
        this.primaryTrackId = selected.track.id;
        this.primary = { palm: selected.palm, label: selected.track.label };
      }
      const { palm, pose, track } = selected;
      const screen = selected.item.landmarks;
      const pinchDelta = track.pinchDelta;
      if (Number.isFinite(pose.pinchGap)) this.lastPinchGap = pose.pinchGap;
      if (this.pinch) {
        this.updatePinch(pose, palm, aspect, timestamp, dt);
        return;
      }
      if ((this.action === "idle" || this.action === "point") && !pose.touching) {
        this.lastSeparatedAt = timestamp;
        track.lastSeparatedAt = timestamp;
      }
      const closingFastToPinch = pose.pinchGap < 0.78 && pinchDelta < -0.06;
      const allowPoint = pose.point && !closingFastToPinch;
      const candidate = pose.fist ? "fist" :
        (this.action === "idle" && pose.touching ? "pinch" :
          (allowPoint ? "point" : (pose.open ? "open" : "idle")));
      if (candidate !== this.candidate) {
        this.candidate = candidate;
        this.candidateSince = timestamp;
        this.candidateFrames = 0;
      }
      this.candidateFrames++;
      const dwell = timestamp - Math.max(this.candidateSince, this.cooldownUntil);
      const previous = this.action;
      let release = false;
      if (previous === "fist") {
        if (candidate === "fist") {
          if (this.uncertainSince === null) this.heldMs += dt;
          this.uncertainSince = null;
        } else {
          this.uncertainSince ??= timestamp;
          const uncertainMs = timestamp - this.uncertainSince;
          if (candidate === "open" && dwell >= fistReleaseMs && this.candidateFrames >= 2) {
            release = this.heldMs >= fistArmMs && uncertainMs <= (isMobile ? 520 : 380);
            this.action = "idle";
            this.cooldownUntil = timestamp + (release ? 150 : 60);
            this.pointCooldownUntil = timestamp + (release ? 220 : 90);
          } else if (uncertainMs >= 140) {
            this.action = "idle";
            this.cooldownUntil = timestamp + 60;
          }
        }
      } else if (previous === "point") {
        if (pose.touching && timestamp >= this.pinchCooldownUntil && track.motion < 0.56) {
          // 从单指瞄准顺势合拢捏合：保持超低延迟秒抓已锁定照片！
          this.action = "idle";
          this.uncertainSince = null;
          this.startPinch(pose, palm, screen, aspect, timestamp, dt);
          return;
        }
        if (candidate === "point") {
          this.uncertainSince = null;
        } else if (pose.fist) {
          this.action = "idle";
          this.uncertainSince = null;
          this.cooldownUntil = timestamp + 30;
        } else if (pose.open && this.candidate === "open" && this.candidateFrames >= 2) {
          this.action = "idle";
          this.uncertainSince = null;
          this.cooldownUntil = timestamp + 35;
        } else {
          this.uncertainSince ??= timestamp;
          if (timestamp - this.uncertainSince >= pointGraceMs) {
            this.action = "idle";
            this.uncertainSince = null;
          }
        }
      } else if (candidate === "pinch" && timestamp >= this.pinchCooldownUntil &&
          timestamp >= this.cooldownUntil &&
          timestamp - track.lastOpenWaveAt >= waveLockoutMs &&
          (track.palmSpeed || 0) < 0.62 &&
          dwell >= pinchConfirmMs && this.candidateFrames >= 2) {
        // 用 palmSpeed（手掌平移速度）而非指尖速度判别，彻底修复快速捏合时因指尖动作快而被误拦截的问题！
        this.startPinch(pose, palm, screen, aspect, timestamp, dt);
        return;
      } else if (candidate === "point" && timestamp >= this.pointCooldownUntil &&
          timestamp - track.lastOpenWaveAt >= waveLockoutMs &&
          track.motion < 0.40 &&
          dwell >= pointConfirmMs && this.candidateFrames >= 4) {
        this.action = "point";
        this.uncertainSince = null;
      } else if (candidate === "fist" && dwell >= fistConfirmMs && this.candidateFrames >= 2) {
        this.action = "fist";
        this.heldMs = 0;
        this.uncertainSince = null;
      }
      const frozen = previous === "fist" && candidate !== "fist" && this.hand;
      if (previous !== this.action && this.action !== "idle") {
        this.focusX.reset();
        this.focusY.reset();
        this.pointX.reset();
        this.pointY.reset();
      }
      const isPoint = this.action === "point";
      const target = isPoint ? mirror(screen[8]) : palm;
      const filterX = isPoint ? this.pointX : this.focusX;
      const filterY = isPoint ? this.pointY : this.focusY;
      const x = frozen ? this.hand.x : filterX.sample(target.x, dt / 1000);
      const y = frozen ? this.hand.y : filterY.sample(target.y, dt / 1000);
      const staticNonOpen = !pose.open && track.stillMs > 650 && track.motion < 0.095;
      const previewDots = [4, 8, 9, 12].map(i => mirror(screen[i]));
      const hand = {
        present: true, active: this.action !== "idle", gesture: this.action,
        open: Boolean(pose.open), steering: !staticNonOpen,
        pinchApproaching: Boolean(!pose.open && pose.pinchGap < 0.56),
        pinchGap: Number.isFinite(pose.pinchGap) ? pose.pinchGap : 1.0,
        motion: track.motion,
        x, y, release,
        previewDots,
        charge: this.action === "fist" || release ? clampUnit(this.heldMs / fistChargeMs) : 0,
        armed: this.action === "fist" && this.heldMs >= fistArmMs
      };
      this.hand = hand;
      this.onHand(hand);
    }

    startPinch(pose, palm, screen, aspect, timestamp, dt) {
      const focus = mirror({ x: (screen[4].x + screen[8].x) * 0.5, y: (screen[4].y + screen[8].y) * 0.5 });
      const startedAt = this.candidate === "pinch" ? this.candidateSince : timestamp;
      this.action = "pinch";
      this.pinch = {
        startedAt,
        x: palm.x, y: palm.y,
        offsetX: focus.x - palm.x, offsetY: focus.y - palm.y,
        minAperture: Number.isFinite(pose.aperture) ? pose.aperture : 0.15,
        anchorSize: null,
        canClick: startedAt - this.lastSeparatedAt < 2500,
        manipulating: false, separation: null, fistSince: null
      };
      this.focusX.reset();
      this.focusY.reset();
      this.pointX.reset();
      this.pointY.reset();
      this.palmScale.reset();
      this.updatePinch(pose, palm, aspect, timestamp, dt);
    }

    updatePinch(pose, palm, aspect, timestamp, dt) {
      const grip = this.pinch;
      const age = timestamp - grip.startedAt;
      const travel = Math.hypot(palm.x - grip.x, (palm.y - grip.y) / aspect);
      const filteredDepth = this.palmScale.sample(palm.depthSize, dt / 1000);
      if (pose.fist || !Number.isFinite(pose.aperture)) {
        grip.canClick = false;
        grip.separation = null;
        grip.fistSince ??= timestamp;
        if (timestamp - grip.fistSince >= pinchGraceMs) this.endPinch(timestamp, false);
        return;
      }
      grip.fistSince = null;
      if (!grip.manipulating && pose.aperture < grip.minAperture) {
        grip.minAperture = pose.aperture;
      }
      // Opening the fingers always means release/click, never zoom, so zoom cannot self-cancel.
      const opening = grip.manipulating
        ? (pose.apart && pose.aperture > 0.40)
        : (pose.apart && pose.aperture - grip.minAperture > 0.09);
      if (opening) {
        if (!grip.manipulating && grip.canClick) {
          // Fire quick pinch-taps immediately on the first clear opening frame.
          const duration = timestamp - grip.startedAt;
          this.endPinch(timestamp, duration <= pinchHoldMs);
          this.lastSeparatedAt = timestamp;
          const activeTrack = this.tracks.find(t => t.id === this.primaryTrackId);
          if (activeTrack) activeTrack.lastSeparatedAt = timestamp;
          return;
        }
        grip.separation ??= timestamp;
        if (timestamp - grip.separation >= pinchReleaseMs) {
          this.endPinch(timestamp, false);
          this.lastSeparatedAt = timestamp;
          const activeTrack = this.tracks.find(t => t.id === this.primaryTrackId);
          if (activeTrack) activeTrack.lastSeparatedAt = timestamp;
        }
        return;
      }
      grip.separation = null;
      const wasManipulating = grip.manipulating;
      if (travel > clickTravelLimit || age >= pinchHoldMs) {
        grip.canClick = false;
        grip.manipulating = true;
      }
      if (!wasManipulating && grip.manipulating) {
        // Lock camera-depth baseline at manipulation start so dragging begins at 1.0x without shrinking.
        grip.anchorSize = filteredDepth;
      }
      let pinchScale = 1;
      let zooming = false;
      if (grip.manipulating && grip.anchorSize > 1e-4) {
        const delta = Math.log(Math.max(0.2, filteredDepth / grip.anchorSize));
        if (Math.abs(delta) > zoomDeadzone) {
          const effective = Math.sign(delta) * (Math.abs(delta) - zoomDeadzone);
          pinchScale = Math.max(0.45, Math.min(1.55, Math.exp(effective * 1.65)));
          zooming = true;
        }
      }
      // Anchor movement at the palm so finger articulation does not jitter the cursor.
      const hand = {
        present: true, active: true, gesture: "pinch", manipulating: grip.manipulating,
        zooming, pinchScale,
        x: this.focusX.sample(clampUnit(palm.x + grip.offsetX), dt / 1000),
        y: this.focusY.sample(clampUnit(palm.y + grip.offsetY), dt / 1000)
      };
      this.hand = hand;
      this.onHand(hand);
    }

    endPinch(timestamp, pinchClick) {
      const { x, y } = this.hand;
      this.pinch = null;
      this.action = "idle";
      this.candidate = null;
      this.pinchCooldownUntil = timestamp + 35;
      this.pointCooldownUntil = timestamp + pointAfterPinchMs;
      this.hand = { present: true, active: false, gesture: "idle", x, y, pinchClick };
      this.onHand(this.hand);
    }

    clearHand() {
      const previous = this.hand;
      if (this.watchdog !== undefined) clearTimeout(this.watchdog);
      this.epoch++;
      this.hand = this.primary = null;
      this.primaryTrackId = null;
      this.tracks = [];
      this.pinch = null;
      this.lastSeparatedAt = -Infinity;
      this.action = "idle";
      this.candidate = null;
      this.lastSeen = -Infinity;
      this.lastPinchGap = null;
      this.peaceHoldMs = 0;
      this.peaceLatched = false;
      this.heldMs = this.candidateFrames = 0;
      this.uncertainSince = null;
      this.focusX.reset();
      this.focusY.reset();
      this.pointX.reset();
      this.pointY.reset();
      this.palmScale.reset();
      if (previous) this.onHand({ present: false, active: false, gesture: "idle", release: false, charge: 0, armed: false });
    }
  }

  window.ParticleHandTracker = ParticleHandTracker;
})();
