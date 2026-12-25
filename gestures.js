/**
 * 粒子日记同款 · 超流畅独立 Web Worker 隔空手势追踪控制器
 * 核心技术（完全复用粒子日记的零卡顿架构）：
 *   - 独立 Web Worker + 本地 MediaPipe Tasks Vision WASM，主线程 60fps 粒子渲染零阻塞！
 *   - requestVideoFrameCallback + 256px createImageBitmap 零拷贝 Transferable 帧管线
 *   - 1€ 自适应低通滤波（静止稳如泰山，快速挥手即时跟手）+ 3D 关节角度识别 + 双手仲裁防误触
 *
 * 手势逻辑（与粒子日记一致，贴合圣诞树交互）：
 *   1. 🖐️ 张手左右挥动 -> 丝滑左右移动/3D 视差控制当前图案（绝不切换图案、无打散黑洞）
 *   2. 🤏 轻捏点击 / 捏住推拉 -> 轻捏抓取打开照片；捏住拖拽移动并推拉缩放（松手优雅还原默认大小）
 *   3. ✊ 握拳聚拢 → 张手爆发 -> 吸引星光聚拢，松手释放璀璨烟花爆发
 *   4. ☝️ 单指瞄准 -> 高精度瞄准树上拍立得照片，随时轻捏直接打开
 *   5. ✌️ 静止比耶 -> 专属切换下一个 3D 圣诞图案（仅停稳保持 ~0.42s 才触发，与挥手彻底隔离）
 */
(function () {
  class HandGestureController {
    constructor(options) {
      this.video = options.video;
      this.overlay = options.overlay;
      this.octx = this.overlay.getContext("2d");

      this.onStatus = options.onStatus || (() => {});
      this.onTrackingState = options.onTrackingState || (() => {});
      this.onHandState = options.onHandState || (() => {});
      this.onShake = options.onShake || (() => {});

      this.active = false;
      this.stream = null;
      this.tracker = null;
      this.revision = 0;

      // 极简离线兜底（仅当 Worker / WASM 不可用时启用，纯左右挥动移动，绝不误切）
      this.fallbackTimer = null;
      this.motionCanvas = document.createElement("canvas");
      this.motionCanvas.width = 32;
      this.motionCanvas.height = 24;
      this.motionCtx = this.motionCanvas.getContext("2d", { willReadFrequently: true });
      this.prevFrameData = null;
      this.smoothMotion = null;
      this.motionWarmup = 0;

      this.lastShakeTime = 0;
      this.initShakeDetector();
    }

    initShakeDetector() {
      if (typeof window.DeviceMotionEvent === "undefined") return;
      window.addEventListener("devicemotion", (e) => {
        const acc = e.accelerationIncludingGravity;
        if (!acc) return;
        const mag = Math.hypot(acc.x || 0, acc.y || 0, acc.z || 0);
        const now = Date.now();
        if (mag > 26 && now - this.lastShakeTime > 2600) {
          this.lastShakeTime = now;
          this.onShake();
        }
      });
    }

    async start() {
      if (this.active) return true;
      const rev = ++this.revision;

      const isLocal = ["localhost", "127.0.0.1"].includes(location.hostname);
      if (!window.isSecureContext && !isLocal) {
        this.onStatus("需要 HTTPS 网址才能开启摄像头手势", true);
        return false;
      }

      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        this.onStatus("当前浏览器不支持摄像头手势", true);
        return false;
      }

      this.onTrackingState("loading");
      try {
        this.stream = await this.acquireCameraStream();
        if (rev !== this.revision) {
          this.stream.getTracks().forEach(t => t.stop());
          this.stream = null;
          return false;
        }
        const vTrack = this.stream.getVideoTracks()[0];
        if (vTrack) {
          vTrack.onended = () => {
            if (this.active && rev === this.revision) {
              this.stop();
              this.onStatus("摄像头连接已断开，请点击手势图标重新连接", true);
            }
          };
        }
        this.video.setAttribute("playsinline", "true");
        this.video.setAttribute("webkit-playsinline", "true");
        this.video.muted = true;
        this.video.autoplay = true;
        this.video.srcObject = this.stream;
        await this.video.play();
        await this.waitForVideoReady(3000);
      } catch (err) {
        this.onTrackingState("idle");
        this.onStatus(this.formatCameraError(err), true);
        return false;
      }

      if (rev !== this.revision) return false;

      if (typeof window.ParticleHandTracker === "function") {
        try {
          this.onStatus("✨ 正在加载手势识别模型（首次约需几秒）…", false);
          this.tracker = new window.ParticleHandTracker({
            video: this.video,
            canInteract: () => this.active,
            onHand: (hand) => this.handleTrackerHand(hand),
            onStatus: (status) => {
              if (rev !== this.revision) return;
              if (status === "ready") {
                this.onTrackingState("idle");
                this.onStatus("🖐️ 手势已就绪：挥手旋转 · 捏合看图 · 握拳切换", false);
              } else if (status === "error") {
                this.onStatus("已切换基础挥手模式（当前浏览器不支持完整手势模型）", false);
                this.startFallbackMotion();
              }
            }
          });
          this.active = true;
          await this.tracker.start();
          return true;
        } catch (_) {
          if (this.tracker) {
            this.tracker.stop();
            this.tracker = null;
          }
        }
      }

      // 兜底轻量帧差（仅当浏览器不支持 Web Worker / WASM）
      this.active = true;
      this.onStatus("已开启基础挥手模式", false);
      this.startFallbackMotion();
      return true;
    }

    async waitForVideoReady(maxMs = 3000) {
      const startAt = Date.now();
      while (Date.now() - startAt < maxMs) {
        if (this.video && this.video.readyState >= 2 && this.video.videoWidth > 0 && this.video.videoHeight > 0) {
          return true;
        }
        await new Promise(r => setTimeout(r, 80));
      }
      return false;
    }

    async acquireCameraStream() {
      const wait = (ms) => new Promise(r => setTimeout(r, ms));
      const attempts = [
        {
          video: {
            facingMode: "user",
            width: { ideal: 320 },
            height: { ideal: 240 },
            frameRate: { ideal: 30 }
          },
          audio: false
        },
        { video: { facingMode: "user" }, audio: false },
        { video: { width: { ideal: 640 }, height: { ideal: 480 } }, audio: false },
        { video: true, audio: false }
      ];

      let lastErr = null;
      for (let i = 0; i < attempts.length; i++) {
        try {
          return await navigator.mediaDevices.getUserMedia(attempts[i]);
        } catch (err) {
          lastErr = err;
          const name = err && err.name;
          if (name === "NotAllowedError" || name === "PermissionDeniedError" || name === "SecurityError") {
            throw err;
          }
          await wait(i === 0 ? 280 : 420);
        }
      }

      // 若系统存在虚拟摄像头/多摄像头冲突，依次尝试其他物理视频输入设备！
      if (navigator.mediaDevices && typeof navigator.mediaDevices.enumerateDevices === "function") {
        try {
          const devices = await navigator.mediaDevices.enumerateDevices();
          const cams = devices.filter(d => d.kind === "videoinput" && d.deviceId);
          // 优先尝试真实物理摄像头，避开常见虚拟摄像头
          cams.sort((a, b) => {
            const isVirt = (s) => /virtual|obs|snap|manycam|droid|iriun|wemeet|xiaomi/i.test(s || "");
            return (isVirt(a.label) ? 1 : 0) - (isVirt(b.label) ? 1 : 0);
          });
          for (const cam of cams) {
            try {
              return await navigator.mediaDevices.getUserMedia({
                video: { deviceId: { exact: cam.deviceId } },
                audio: false
              });
            } catch (err) {
              lastErr = err;
            }
          }
        } catch (_) {}
      }
      throw lastErr || new Error("无法连接摄像头");
    }

    formatCameraError(err) {
      const name = err && err.name ? String(err.name) : "";
      if (name === "NotAllowedError" || name === "PermissionDeniedError") {
        return "摄像头权限被拦截：请点击地址栏左侧图标允许摄像头后重试";
      }
      if (name === "NotFoundError" || name === "DevicesNotFoundError") {
        return "未检测到可用摄像头，请确认设备摄像头已开启";
      }
      if (name === "NotReadableError" || name === "TrackStartError" || name === "AbortError") {
        return "摄像头正被其他窗口/应用占用，关闭占用窗口后点击重试";
      }
      return "暂时连不上摄像头，请检查权限或是否有其他页面正在使用摄像头";
    }

    stop() {
      this.revision++;
      this.active = false;
      clearTimeout(this.fallbackTimer);
      this.fallbackTimer = null;

      if (this.tracker) {
        this.tracker.stop();
        this.tracker = null;
      }

      this.prevFrameData = null;
      this.smoothMotion = null;
      this.onTrackingState("idle");
      this.onHandState({ present: false, active: false, gesture: "idle", release: false, charge: 0, armed: false });

      if (this.stream) {
        this.stream.getTracks().forEach(t => t.stop());
        this.stream = null;
      }
      this.video.srcObject = null;
      this.octx.clearRect(0, 0, this.overlay.width, this.overlay.height);
    }

    handleTrackerHand(hand) {
      if (!this.active) return;
      this.onTrackingState(hand && hand.present ? "tracking" : "idle");
      this.drawPreviewDots(hand);
      this.onHandState(hand);
    }

    drawPreviewDots(hand) {
      const ctx = this.octx;
      const w = this.overlay.width;
      const h = this.overlay.height;
      ctx.clearRect(0, 0, w, h);
      if (!hand || !hand.present) return;

      let col = "#f5d487";
      if (hand.gesture === "pinch") col = "#ff8fb1";
      else if (hand.gesture === "fist") col = hand.armed ? "#ffcf6e" : "#7ad4ff";
      else if (hand.peace) col = "#4be8b4";
      else if (hand.gesture === "point") col = "#ffffff";

      ctx.fillStyle = col;
      if (Array.isArray(hand.previewDots) && hand.previewDots.length) {
        for (let i = 0; i < hand.previewDots.length; i++) {
          const pt = hand.previewDots[i];
          ctx.beginPath();
          ctx.arc(pt.x * w, pt.y * h, i === 2 ? 2.4 : 3.2, 0, Math.PI * 2);
          ctx.fill();
        }
      } else if (Number.isFinite(hand.x) && Number.isFinite(hand.y)) {
        ctx.beginPath();
        ctx.arc(hand.x * w, hand.y * h, 3.6, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    startFallbackMotion() {
      if (!this.active) return;
      this.motionWarmup = 8;
      this.prevFrameData = null;
      this.smoothMotion = null;
      const loop = () => {
        if (!this.active) return;
        this.processFallbackFrame();
        this.fallbackTimer = setTimeout(loop, 85);
      };
      loop();
    }

    processFallbackFrame() {
      if (this.video.readyState < 2) return;
      const mw = this.motionCanvas.width;
      const mh = this.motionCanvas.height;
      this.motionCtx.drawImage(this.video, 0, 0, mw, mh);
      const curr = this.motionCtx.getImageData(0, 0, mw, mh).data;

      if (this.motionWarmup > 0) {
        this.motionWarmup--;
        this.prevFrameData = new Uint8ClampedArray(curr);
        return;
      }

      if (this.prevFrameData) {
        let sumX = 0, sumY = 0, count = 0;
        for (let y = 2; y < mh - 2; y += 2) {
          for (let x = 2; x < mw - 2; x += 2) {
            const i = (y * mw + x) * 4;
            if (Math.abs(curr[i] - this.prevFrameData[i]) + Math.abs(curr[i + 1] - this.prevFrameData[i + 1]) > 74) {
              sumX += (mw - x);
              sumY += y;
              count++;
            }
          }
        }

        if (count > 10 && count < 120) {
          const nx = clamp((sumX / count) / mw, 0, 1);
          const ny = clamp((sumY / count) / mh, 0, 1);
          if (!this.smoothMotion) {
            this.smoothMotion = { x: nx, y: ny };
          } else {
            this.smoothMotion.x += (nx - this.smoothMotion.x) * 0.35;
            this.smoothMotion.y += (ny - this.smoothMotion.y) * 0.35;
          }
          const hand = {
            present: true, active: false, gesture: "idle", open: true, steering: true,
            x: this.smoothMotion.x, y: this.smoothMotion.y,
            release: false, charge: 0, armed: false
          };
          this.handleTrackerHand(hand);
        }
      }
      this.prevFrameData = new Uint8ClampedArray(curr);
    }
  }

  function clamp(v, min, max) { return Math.max(min, Math.min(max, v)); }

  window.HandGestureController = HandGestureController;
})();
