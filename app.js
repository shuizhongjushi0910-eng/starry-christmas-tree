/**
 * 极简纯图标优先交互控制器（手机端优先 · 零冗余文字）
 * - 纯净 18,000/11,000 粒子 WebGL 圣诞树，点底部 ✦ 图标静默丝滑循环 5 种圣诞元素雕塑
 * - 严格只渲染用户自己挂上去的拍立得（相册多选 / 现场自拍），零假图零误触
 * - 极简图形化圣诞卡片设计器（色块、图标直选）
 * - 经典圣诞八音盒默认伴奏 + 本地歌曲导入
 */
(function () {
  const STORAGE_KEYS = {
    PHOTOS: "noel_polaroids_v5",
    CONFIG: "noel_card_config_v7",
    TRACK: "noel_tree_track_v4",
    GESTURE_SPEED: "noel_gesture_speed_v1",
    OWNER_TOKEN: "noel_owner_token_v1",
    ADMIN_PASS: "noel_admin_pass_v1",
    GH_TOKEN: "noel_gh_token_v1",
    READ_LETTERS: "noel_read_letters_v1"
  };
  const FALLBACK_ADMIN_PASS = "997473";
  const URL_PARAMS = new URLSearchParams(location.search);
  const IS_SOLO_MODE = URL_PARAMS.get("mode") !== "shared";
  const TREE_ID = (URL_PARAMS.get("tree") || "main").replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 32) || "main";

  const EMBLEM_SVG = {
    "pine": `<svg viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">
      <path d="M32 7l1.4 3.8 3.8 1.4-3.8 1.4L32 17.4l-1.4-3.8-3.8-1.4 3.8-1.4L32 7Z" fill="currentColor" stroke="none"/>
      <path d="M32 21 21 35h22L32 21Z"/>
      <path d="M32 30 17 47h30L32 30Z"/>
      <path d="M32 47v10M26 57h12"/>
    </svg>`,
    "star": `<svg viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round">
      <path d="M32 8v48M8 32h48M16 16l32 32M48 16L16 48"/>
      <polygon points="32 22 36 28 42 32 36 36 32 42 28 36 22 32 28 28" fill="currentColor" fill-opacity="0.22"/>
      <circle cx="32" cy="32" r="2.4" fill="currentColor"/>
    </svg>`,
    "snowflake": `<svg viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round">
      <path d="M32 10v44M13 21l38 22M51 21L13 43"/>
      <path d="M27 15l5 5 5-5M27 49l5-5 5 5M18 19l2 7-7 2M46 45l-2-7 7-2M46 19l-2 7 7 2M18 45l2-7-7-2"/>
    </svg>`,
    "none": ""
  };

  const SHAPE_ORDER = [
    "tree",
    "santa",
    "reindeer",
    "tree-aurora",
    "santa-sleigh",
    "snowflake",
    "santa-chimney",
    "tree-rose",
    "santa-heart",
    "apple",
    "snowman"
  ];
  const EMBLEM_ORDER = ["pine", "star", "snowflake", "none"];

  function deepClone(obj) {
    return JSON.parse(JSON.stringify(obj));
  }

  function mergeConfig(base, over) {
    const out = deepClone(base);
    if (!over || typeof over !== "object") return out;
    if (over.siteTitle) out.siteTitle = over.siteTitle;
    if (over.defaultTrackId) out.defaultTrackId = over.defaultTrackId;
    if (typeof over.customBgmUrl === "string") out.customBgmUrl = over.customBgmUrl;
    if (over.customBgmTitle) out.customBgmTitle = over.customBgmTitle;
    if (over.card) out.card = { ...out.card, ...over.card };
    if (Array.isArray(over.starterPhotos)) out.starterPhotos = over.starterPhotos;
    return out;
  }

  function loadInitialConfig() {
    let cfg = deepClone(window.CHRISTMAS_CONFIG);
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.CONFIG);
      if (saved) cfg = mergeConfig(cfg, JSON.parse(saved));
    } catch (_) {}

    try {
      if (location.hash.startsWith("#gift=")) {
        const b64 = decodeURIComponent(location.hash.slice(6));
        const raw = decodeURIComponent(escape(atob(b64)));
        cfg = mergeConfig(cfg, JSON.parse(raw));
      }
    } catch (_) {}

    return cfg;
  }

  let config = loadInitialConfig();
  let userPhotos = [];
  let cloudPhotos = [];
  let cloudEnabled = false;
  let ownerToken = "";
  let adminPass = "";
  let isAdmin = false;
  let ghToken = "";
  let passBoxOpen = false;
  let readLetterIds = new Set();
  let mailboxLetters = [];
  let giftLetter = null;
  let activeLetterIndex = 0;
  let editorMode = "edit"; // "edit" | "gift" | "broadcast"
  let editingDraft = null;
  let clearAllConfirmUntil = 0;
  let activePhotoIndex = 0;
  let pendingUploadList = [];
  let selfieStream = null;
  let selfieFacingMode = "user";
  let beautyEnabled = true;
  let resumeGestureAfterUpload = false;
  let resumeGestureOnVisible = false;
  let resumeSelfieOnVisible = false;
  let cameraToastTimer = null;
  let lockedAirPhoto = null;
  let audioAutoStarted = false;

  try {
    ownerToken = localStorage.getItem(STORAGE_KEYS.OWNER_TOKEN) || "";
    if (!ownerToken) {
      ownerToken = `u_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
      localStorage.setItem(STORAGE_KEYS.OWNER_TOKEN, ownerToken);
    }
  } catch (_) {
    ownerToken = `u_${Date.now().toString(36)}`;
  }

  try {
    const savedPass = localStorage.getItem(STORAGE_KEYS.ADMIN_PASS) || "";
    if (savedPass === FALLBACK_ADMIN_PASS) {
      adminPass = savedPass;
      isAdmin = true;
    }
  } catch (_) {}

  try {
    ghToken = (localStorage.getItem(STORAGE_KEYS.GH_TOKEN) || "").trim();
  } catch (_) {}

  try {
    const rawRead = JSON.parse(localStorage.getItem(STORAGE_KEYS.READ_LETTERS) || "[]");
    if (Array.isArray(rawRead)) readLetterIds = new Set(rawRead.map(String));
  } catch (_) {}

  const sleepMs = (ms) => new Promise(r => setTimeout(r, ms));

  function showCameraToast(msg) {
    const el = $("cameraToast");
    if (!el || !msg) return;
    el.textContent = msg;
    el.classList.remove("hidden");
    clearTimeout(cameraToastTimer);
    cameraToastTimer = setTimeout(() => {
      el.classList.add("hidden");
    }, 4400);
  }

  try {
    userPhotos = JSON.parse(localStorage.getItem(STORAGE_KEYS.PHOTOS) || "[]");
  } catch (_) {
    userPhotos = [];
  }

  let savedTrackId = config.defaultTrackId;
  try {
    const t = localStorage.getItem(STORAGE_KEYS.TRACK);
    if (t && t !== "custom-local" && t !== "config-bgm") savedTrackId = t;
  } catch (_) {}

  let gestureSpeed = 1.0;
  try {
    const rawSp = parseFloat(localStorage.getItem(STORAGE_KEYS.GESTURE_SPEED));
    if (Number.isFinite(rawSp) && rawSp >= 0.4 && rawSp <= 2.2) {
      gestureSpeed = Math.round(rawSp * 10) / 10;
    }
  } catch (_) {}

  const $ = (id) => document.getElementById(id);
  const glCanvas = $("glCanvas");
  const overlayCanvas = $("overlayCanvas");
  const airCursor = $("airCursor");
  const musicBtn = $("musicBtn");
  const musicPopover = $("musicPopover");
  const togglePlayBtn = $("togglePlayBtn");
  const gestureBtn = $("gestureBtn");
  const gestureHud = $("gestureHud");
  const settingsBtn = $("settingsBtn");
  const settingsPopover = $("settingsPopover");
  const photoCountDot = $("photoCountDot");

  const audio = new window.ChristmasAudio({
    defaultTrackId: savedTrackId,
    customBgmUrl: config.customBgmUrl,
    customBgmTitle: config.customBgmTitle,
    onTracksUpdated: () => syncMusicUI()
  });

  function syncPhoto3dBar() {
    const isPhoto3d = scene.mode === "photo";
    const multi = getAllPhotos().length > 1;
    $("photo3dBar").classList.toggle("hidden", !isPhoto3d);
    $("prev3dPhotoBtn").classList.toggle("hidden", !(isPhoto3d && multi));
    $("next3dPhotoBtn").classList.toggle("hidden", !(isPhoto3d && multi));
  }

  function step3dParticlePhoto(delta) {
    const all = getAllPhotos();
    if (!all.length) return;
    const curId = scene.activeParticlePhoto ? scene.activeParticlePhoto.id : null;
    const curIdx = curId ? all.findIndex(p => p.id === curId) : activePhotoIndex;
    const nextIdx = (((curIdx < 0 ? 0 : curIdx) + delta) % all.length + all.length) % all.length;
    activePhotoIndex = nextIdx;
    scene.morphToPhoto(all[nextIdx]);
    audio.playSparkle();
  }

  const scene = new window.WebGLChristmasScene(glCanvas, overlayCanvas, {
    onPhotoClick: (photo) => openPhotoModalById(photo.id),
    onModeChange: () => syncPhoto3dBar(),
    onTapSpark: () => {
      tryStartAudioOnce();
      audio.playSkyChime();
    },
    onBurst: () => {
      tryStartAudioOnce();
      audio.playSparkle();
    },
    onDoubleTap: () => {
      tryStartAudioOnce();
      cycleNextShape();
      audio.playSparkle();
    }
  });

  // 粒子日记同款 · 独立 Web Worker + 1€ 滤波超流畅隔空手势（全流程零冲突闭环：选图→打开→翻张/翻面→再捏关闭）
  let prevPalmX = null;
  let prevPalmY = null;
  let pinchToggleLatched = false;
  let pinchReleasedSince = 0;
  let lastPinchToggleAt = 0;
  let fistPageLatched = false;
  let fistReleasedSince = 0;
  let lastFistPageAt = 0;
  let photoModalOpenedAt = 0;
  let lastFocusedPhoto = null;
  let lastFocusedAt = 0;
  let lastFocusedSource = null; // "point" | "wave"
  let modalSwipeSamples = [];
  let lastModalSwipeAt = 0;
  let lastModalSwipeDir = 0;
  let modalHandPausedSince = 0;
  let lastOpenWaveAt = 0;

  function setModalSwipeNudge(px) {
    const stage = document.querySelector("#photoModal .polaroid-stage");
    if (!stage) return;
    if (Math.abs(px) < 0.5) {
      stage.style.removeProperty("--swipe-x");
    } else {
      stage.style.setProperty("--swipe-x", `${px.toFixed(1)}px`);
    }
  }

  function resetModalSwipe() {
    modalSwipeSamples = [];
    modalHandPausedSince = 0;
    setModalSwipeNudge(0);
  }

  function setGesturePoseHighlight(poseKey) {
    document.querySelectorAll("#gestureIconsRow span").forEach(el => {
      el.classList.toggle("active", Boolean(poseKey) && el.dataset.g === poseKey);
    });
  }

  function updateAirPhotoPointer(sx, sy, visible, keepHover = false) {
    const anyModalOpen = !$("photoModal").classList.contains("hidden") ||
      !$("uploadModal").classList.contains("hidden") ||
      !$("cardModal").classList.contains("hidden");
    const all = getAllPhotos();
    const hasTreePhotos = all.length > 0 && scene.mode.startsWith("tree");

    if (!visible || anyModalOpen || !hasTreePhotos) {
      airCursor.classList.add("hidden");
      if (!keepHover) {
        scene.setHoveredPhoto(null);
        lockedAirPhoto = null;
      }
      return;
    }

    airCursor.classList.remove("hidden");
    airCursor.style.transform = `translate3d(${sx.toFixed(1)}px, ${sy.toFixed(1)}px, 0)`;

    const near = scene.findBestFocusPhoto(sx, sy, "point", lastFocusedPhoto ? lastFocusedPhoto.id : null);
    lockedAirPhoto = near;
    if (near) {
      lastFocusedPhoto = near;
      lastFocusedAt = Date.now();
      lastFocusedSource = "point";
    }
    scene.setHoveredPhoto(near ? near.id : null, { boost: 1.66, showLabel: true });
    airCursor.classList.toggle("locked", Boolean(near));
  }

  const gestureCtrl = new window.HandGestureController({
    video: $("cameraVideo"),
    overlay: $("handOverlayCanvas"),
    onStatus: (msg, isWarning) => {
      if (isWarning) {
        scene.setCameraActive(false);
        gestureHud.classList.add("hidden");
        gestureBtn.classList.remove("active");
        airCursor.classList.add("hidden");
        if (msg) showCameraToast(msg);
      } else if (msg) {
        showCameraToast(msg);
      }
    },
    onTrackingState: (state) => {
      const dot = $("cameraLiveDot");
      if (!dot) return;
      dot.classList.toggle("tracking", state === "tracking");
      dot.classList.toggle("loading", state === "loading");
    },
    onHandState: (hand) => {
      const anyModalOpen = !$("uploadModal").classList.contains("hidden") ||
        !$("cardModal").classList.contains("hidden");

      if (!hand || !hand.present || anyModalOpen) {
        prevPalmX = null;
        prevPalmY = null;
        pinchToggleLatched = false;
        pinchReleasedSince = 0;
        fistPageLatched = false;
        fistReleasedSince = 0;
        resetModalSwipe();
        lastModalSwipeDir = 0;
        lastOpenWaveAt = 0;
        lastFocusedPhoto = null;
        lastFocusedSource = null;
        setGesturePoseHighlight(null);
        scene.clearHandFloat();
        updateAirPhotoPointer(0, 0, false);
        return;
      }

      const now = Date.now();
      const isPinching = Boolean(hand.active && hand.gesture === "pinch");
      const isFisting = Boolean(hand.active && hand.gesture === "fist");
      if (!isPinching) {
        if (!pinchReleasedSince) pinchReleasedSince = now;
        // 持续松开两指 >=160ms 且距上次开合 >=480ms 才解除锁存，彻底防止单次捏合误双击！
        if (pinchToggleLatched && (now - pinchReleasedSince) >= 160 && (now - lastPinchToggleAt) >= 480) {
          pinchToggleLatched = false;
        }
      } else {
        pinchReleasedSince = 0;
      }
      if (!isFisting) {
        if (!fistReleasedSince) fistReleasedSince = now;
        // 松开握拳 >=130ms 且距上次翻页 >=340ms 立刻解除锁存，支持利落连翻且绝不误连跳！
        if (fistPageLatched && (now - fistReleasedSince) >= 130 && (now - lastFistPageAt) >= 340) {
          fistPageLatched = false;
        }
      } else {
        fistReleasedSince = 0;
      }

      const sx = hand.x * window.innerWidth;
      const sy = hand.y * window.innerHeight;
      const rawNx = (hand.x - 0.5) / 0.34;
      const rawNy = (0.5 - hand.y) / 0.34;
      const nx = Math.max(-1, Math.min(1, rawNx));
      const ny = Math.max(-1, Math.min(1, rawNy));
      const vx = prevPalmX === null ? 0 : (rawNx - prevPalmX);
      const vy = prevPalmY === null ? 0 : (rawNy - prevPalmY);
      prevPalmX = rawNx;
      prevPalmY = rawNy;

      const photoModalOpen = !$("photoModal").classList.contains("hidden");
      const allPhotos = getAllPhotos();
      const hasTreePhotos = allPhotos.length > 0 && scene.mode.startsWith("tree");

      // 1. 握拳 ✊（看照片时：一握拳即刻精准秒翻下一页，无需长按等待！看树时：照片先隐去，张开手丝滑切下一个 3D 形态！）
      if (hand.release) {
        setGesturePoseHighlight("fist");
        resetModalSwipe();
        prevPalmX = null;
        prevPalmY = null;
        lastOpenWaveAt = 0;
        lastFocusedPhoto = null;
        lastFocusedSource = null;
        if (!photoModalOpen) {
          scene.releaseHandFist(sx, sy, hand.charge || 0.7);
          cycleShapeBy(1);
          audio.playSparkle();
        }
        updateAirPhotoPointer(0, 0, false);
        return;
      }
      if (isFisting) {
        setGesturePoseHighlight("fist");
        resetModalSwipe();
        prevPalmX = null;
        prevPalmY = null;
        lastOpenWaveAt = 0;
        lastFocusedPhoto = null;
        lastFocusedSource = null;
        if (photoModalOpen) {
          if (!fistPageLatched && (now - lastFistPageAt) >= 340 && (now - photoModalOpenedAt) >= 240) {
            fistPageLatched = true;
            lastFistPageAt = now;
            lastModalSwipeAt = now;
            if (allPhotos.length > 1) {
              stepActivePhoto(1);
              const arrowBtn = $("nextPhotoBtn");
              if (arrowBtn) {
                arrowBtn.classList.remove("gesture-flash");
                void arrowBtn.offsetWidth;
                arrowBtn.classList.add("gesture-flash");
                setTimeout(() => arrowBtn.classList.remove("gesture-flash"), 340);
              }
            } else {
              $("polaroid3dCard").classList.toggle("flipped");
              audio.playSkyChime();
            }
          }
        } else {
          scene.applyHandFist(sx, sy, hand.charge || 0);
        }
        updateAirPhotoPointer(0, 0, false);
        return;
      }

      // 2. 两指捏合 🤏（完美开关闭环！在树上轻捏 = 打开金光锁定照片；看图时再捏一次 = 丝滑关闭退回圣诞树！）
      if (isPinching) {
        setGesturePoseHighlight("pinch");
        resetModalSwipe();
        prevPalmX = null;
        prevPalmY = null;
        lastOpenWaveAt = 0;
        if (photoModalOpen) {
          if (!pinchToggleLatched && (now - lastPinchToggleAt) >= 480 && (now - photoModalOpenedAt) >= 420) {
            pinchToggleLatched = true;
            lastPinchToggleAt = now;
            closePhotoModal(true);
          }
          updateAirPhotoPointer(0, 0, false);
          return;
        }
        if (hasTreePhotos) {
          if (!pinchToggleLatched && (now - lastPinchToggleAt) >= 500) {
            pinchToggleLatched = true;
            lastPinchToggleAt = now;
            const target = (lastFocusedPhoto && (now - lastFocusedAt) <= 850)
              ? lastFocusedPhoto
              : (scene.findBestFocusPhoto(sx, sy, "wave") || scene.getFrontmostPhoto() || allPhotos[0]);
            if (target) openPhotoModalById(target.id);
          }
          updateAirPhotoPointer(sx, sy, false);
        } else if (hand.manipulating) {
          updateAirPhotoPointer(0, 0, false);
          scene.applyHandPinchDrag(nx, ny, hand.pinchScale, Boolean(hand.zooming));
        }
        return;
      }

      // 3. 看照片时的极速隔空左右挥手翻页 🖐️（放松自然挥手即可触发、带回手防反弹，往左挥下一张 / 往右挥上一张！）
      if (photoModalOpen) {
        const clearlyPinchingClose = Number.isFinite(hand.pinchGap) && hand.pinchGap < 0.42;
        setGesturePoseHighlight(!clearlyPinchingClose ? "float" : null);
        updateAirPhotoPointer(0, 0, false);
        const readyForSwipe = allPhotos.length > 1 &&
          !clearlyPinchingClose &&
          (now - photoModalOpenedAt) >= 340 &&
          (now - lastPinchToggleAt) >= 380 &&
          (now - lastFistPageAt) >= 420;
        if (!readyForSwipe) {
          resetModalSwipe();
          return;
        }

        // 若手短暂停稳 >=160ms，立刻解除反方向防回弹锁，方便随时双向翻页
        if (Math.abs(vx) < 0.018) {
          if (!modalHandPausedSince) modalHandPausedSince = now;
          if ((now - modalHandPausedSince) >= 160) lastModalSwipeDir = 0;
        } else {
          modalHandPausedSince = 0;
        }

        modalSwipeSamples.push({ t: now, x: hand.x });
        while (modalSwipeSamples.length > 1 && (now - modalSwipeSamples[0].t) > 360) {
          modalSwipeSamples.shift();
        }

        const oldest = modalSwipeSamples[0];
        const dx = hand.x - oldest.x;
        const dtSec = Math.max(0.04, (now - oldest.t) / 1000);
        const speed = Math.abs(dx) / dtSec;
        const dir = dx < 0 ? 1 : -1; // 往左挥 -> 下一张(+1)，往右挥 -> 上一张(-1)

        // 跟手微幅平移预反馈，手感如真实隔空翻动玻璃相册！
        const nudge = Math.max(-16, Math.min(16, dx * 76));
        setModalSwipeNudge(Math.abs(dx) > 0.025 ? nudge : 0);

        const isOppositeRebound = lastModalSwipeDir !== 0 && dir !== lastModalSwipeDir;
        const needCooldown = isOppositeRebound ? 720 : 380;
        const hitSwipe = (Math.abs(dx) >= 0.095 && speed >= 0.32) || Math.abs(dx) >= 0.135;

        if (hitSwipe && (now - lastModalSwipeAt) >= needCooldown) {
          lastModalSwipeAt = now;
          lastModalSwipeDir = dir;
          resetModalSwipe();
          stepActivePhoto(dir);
          const arrowBtn = $(dir > 0 ? "nextPhotoBtn" : "prevPhotoBtn");
          if (arrowBtn) {
            arrowBtn.classList.remove("gesture-flash");
            void arrowBtn.offsetWidth;
            arrowBtn.classList.add("gesture-flash");
            setTimeout(() => arrowBtn.classList.remove("gesture-flash"), 340);
          }
        }
        return;
      }

      resetModalSwipe();
      lastModalSwipeDir = 0;
      const inOpenWaveGrace = !hand.pinchApproaching && (now - lastOpenWaveAt) <= 95;
      const canWaveSpin = Boolean(hand.open || inOpenWaveGrace);
      if (hand.open) lastOpenWaveAt = now;

      if (canWaveSpin && hand.steering !== false) {
        setGesturePoseHighlight("float");
        scene.applyHandFloat(nx, ny, vx, vy);
      } else {
        setGesturePoseHighlight(null);
        prevPalmX = null;
        prevPalmY = null;
      }

      if (hasTreePhotos) {
        if (canWaveSpin) {
          const focus = scene.findBestFocusPhoto(sx, sy, "wave", lastFocusedPhoto ? lastFocusedPhoto.id : null);
          if (focus) {
            lastFocusedPhoto = focus;
            lastFocusedAt = now;
            lastFocusedSource = "wave";
            scene.setHoveredPhoto(focus.id, { boost: 1.44, showLabel: allPhotos.length > 1 });
          } else {
            scene.setHoveredPhoto(null);
          }
        }
        updateAirPhotoPointer(sx, sy, false, true);
      } else {
        updateAirPhotoPointer(sx, sy, false);
      }
    },
    onShake: () => scene.triggerBlizzard()
  });

  function tryStartAudioOnce() {
    if (audioAutoStarted) return;
    audioAutoStarted = true;
    audio.startMusic();
    syncMusicUI();
  }

  // 支持向前/向后切换圣诞图案与 3D 照片（左滑/右滑 & 底部星星按钮共用）
  function cycleShapeBy(delta = 1) {
    const btn = $("cycleShapeBtn");
    if (btn) {
      btn.classList.add("pulse");
      setTimeout(() => btn.classList.remove("pulse"), 280);
    }
    const all = getAllPhotos();
    if (scene.mode === "photo") {
      const curId = scene.activeParticlePhoto ? scene.activeParticlePhoto.id : null;
      const idx = all.findIndex(p => p.id === curId);
      if (delta > 0 && idx >= 0 && idx + 1 < all.length) {
        step3dParticlePhoto(1);
        return;
      }
      if (delta < 0 && idx > 0) {
        step3dParticlePhoto(-1);
        return;
      }
      scene.setMode(delta > 0 ? SHAPE_ORDER[0] : SHAPE_ORDER[SHAPE_ORDER.length - 1]);
      return;
    }
    const curShapeIdx = SHAPE_ORDER.indexOf(scene.mode);
    if (delta > 0 && curShapeIdx === SHAPE_ORDER.length - 1 && all.length > 0) {
      activePhotoIndex = 0;
      scene.morphToPhoto(all[0]);
      audio.playSparkle();
      return;
    }
    const nextIdx = ((curShapeIdx + delta) % SHAPE_ORDER.length + SHAPE_ORDER.length) % SHAPE_ORDER.length;
    scene.setMode(SHAPE_ORDER[nextIdx]);
  }

  function cycleNextShape() {
    cycleShapeBy(1);
  }

  // ============ 拍立得照片管理（共享云端打卡 + 单人离线双模式） ============
  function buildApiHeaders(includeJson = false) {
    const h = {};
    if (includeJson) h["Content-Type"] = "application/json";
    if (ownerToken) h["X-Owner-Token"] = ownerToken;
    if (isAdmin && adminPass) h["X-Admin-Pass"] = adminPass;
    return h;
  }

  function getAllPhotos() {
    if (!IS_SOLO_MODE && cloudEnabled) {
      const merged = [...cloudPhotos];
      const seen = new Set(merged.map(p => p.id));
      (config.starterPhotos || []).forEach(p => {
        if (p && !seen.has(p.id)) merged.unshift(p);
      });
      return merged;
    }
    return [...(config.starterPhotos || []), ...userPhotos];
  }

  function syncAdminUI() {
    const collapsedRow = $("lockCollapsedRow");
    const passBox = $("adminPassBox");
    const adminBar = $("mailboxAdminBar");
    const tokenBtn = $("toggleGhTokenBtn");
    const tokenBox = $("ghTokenBox");

    if (collapsedRow) collapsedRow.classList.toggle("hidden", isAdmin || passBoxOpen);
    if (passBox) passBox.classList.toggle("hidden", isAdmin || !passBoxOpen);
    if (adminBar) adminBar.classList.toggle("hidden", !isAdmin);
    if (tokenBox && !isAdmin) tokenBox.classList.add("hidden");
    if (tokenBtn) tokenBtn.classList.toggle("token-ready", Boolean(ghToken));

    if ($("quickBroadcastBtn")) $("quickBroadcastBtn").classList.toggle("hidden", !isAdmin);
    if (typeof syncMailboxControls === "function") syncMailboxControls();

    if (!$("photoModal").classList.contains("hidden")) {
      renderActivePhotoModal();
    }
  }

  async function syncSharedTree(silent = true) {
    if (IS_SOLO_MODE) {
      cloudEnabled = false;
      syncAdminUI();
      return false;
    }
    try {
      const resp = await fetch(`/api/tree?tree=${encodeURIComponent(TREE_ID)}`, {
        headers: buildApiHeaders(false),
        cache: "no-store"
      });
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const data = await resp.json();
      if (!data || !data.cloud) {
        cloudEnabled = false;
        syncAdminUI();
        return false;
      }

      const prevIds = new Set(cloudPhotos.map(p => p.id));
      cloudEnabled = true;
      cloudPhotos = Array.isArray(data.photos) ? data.photos : [];
      if (data.card && typeof data.card === "object") {
        config.card = { ...config.card, ...data.card };
        renderCardPreview();
      }
      if (data.siteTitle) {
        config.siteTitle = data.siteTitle;
        $("siteTitleText").textContent = data.siteTitle;
      }

      const newlyArrived = cloudPhotos.filter(p => !prevIds.has(p.id)).map(p => p.id);
      refreshScenePhotos();
      syncAdminUI();

      if (silent && prevIds.size > 0 && newlyArrived.length > 0 && scene.mode.startsWith("tree")) {
        scene.animateNewestPhotos(newlyArrived);
        showCameraToast(`✨ 有朋友刚往圣诞树挂上了 ${newlyArrived.length} 张新照片！`);
      }
      return true;
    } catch (_) {
      if (!cloudEnabled) syncAdminUI();
      return false;
    }
  }

  function refreshScenePhotos() {
    const all = getAllPhotos();
    scene.setPhotos(all);
    if (all.length > 0) {
      photoCountDot.textContent = String(all.length);
      photoCountDot.classList.remove("hidden");
    } else {
      photoCountDot.classList.add("hidden");
    }
    syncPhoto3dBar();
    syncAdminUI();
  }

  function saveUserPhotos() {
    try {
      localStorage.setItem(STORAGE_KEYS.PHOTOS, JSON.stringify(userPhotos));
    } catch (_) {}
  }

  // ============ 音乐选择 ============
  function syncMusicUI() {
    musicBtn.classList.toggle("active", audio.isPlaying);
    togglePlayBtn.textContent = audio.isPlaying ? "❚❚" : "▶";

    const listEl = $("trackList");
    listEl.innerHTML = "";
    audio.getTracks().forEach(track => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = `track-item ${track.id === audio.currentTrackId ? "active" : ""}`;
      btn.innerHTML = `
        <span class="track-name">${escapeHtml(track.name.split("·")[0].trim())}</span>
        <span class="track-dot"></span>
      `;
      btn.addEventListener("click", () => {
        audioAutoStarted = true;
        audio.selectTrack(track.id, true);
        if (!track.isAudioFile) {
          try { localStorage.setItem(STORAGE_KEYS.TRACK, track.id); } catch (_) {}
        }
        syncMusicUI();
      });
      listEl.appendChild(btn);
    });
  }

  function formatSpeedTag(val) {
    return `${val.toFixed(1)}×`;
  }

  function applyGestureSpeed(val, persist = true) {
    const num = Math.max(0.4, Math.min(2.2, Math.round(Number(val) * 10) / 10));
    gestureSpeed = Number.isFinite(num) ? num : 1.0;
    scene.setGestureSpeed(gestureSpeed);
    const slider = $("gestureSpeedSlider");
    const label = $("gestureSpeedVal");
    if (slider) slider.value = String(gestureSpeed);
    if (label) label.textContent = formatSpeedTag(gestureSpeed);
    document.querySelectorAll("#speedPresetRow .speed-preset-btn").forEach(btn => {
      const target = parseFloat(btn.dataset.speed);
      btn.classList.toggle("active", Math.abs(target - gestureSpeed) < 0.06);
    });
    if (persist) {
      try { localStorage.setItem(STORAGE_KEYS.GESTURE_SPEED, String(gestureSpeed)); } catch (_) {}
    }
  }

  musicBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    if (settingsPopover) {
      settingsPopover.classList.add("hidden");
      if (settingsBtn) settingsBtn.classList.remove("active");
    }
    musicPopover.classList.toggle("hidden");
    syncMusicUI();
  });

  togglePlayBtn.addEventListener("click", () => {
    audioAutoStarted = true;
    audio.toggleMusic();
    syncMusicUI();
  });

  $("customAudioInput").addEventListener("change", (e) => {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    audioAutoStarted = true;
    audio.loadCustomFile(file);
    syncMusicUI();
    musicPopover.classList.add("hidden");
  });

  if (settingsBtn && settingsPopover) {
    settingsBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      musicPopover.classList.add("hidden");
      const open = settingsPopover.classList.toggle("hidden") === false;
      settingsBtn.classList.toggle("active", open);
    });
    const slider = $("gestureSpeedSlider");
    if (slider) {
      slider.addEventListener("input", () => applyGestureSpeed(slider.value, true));
    }
    document.querySelectorAll("#speedPresetRow .speed-preset-btn").forEach(btn => {
      btn.addEventListener("click", () => applyGestureSpeed(btn.dataset.speed, true));
    });

    // ============ 管理员密码 997473 解锁最高权限 ============
    async function tryUnlockAdmin() {
      const inp = $("adminPassInput");
      const errEl = $("adminPassErr");
      if (!inp) return;
      const pwd = inp.value.trim();
      if (errEl) errEl.classList.add("hidden");
      if (!pwd) return;

      let ok = false;
      if (!IS_SOLO_MODE && cloudEnabled) {
        try {
          const r = await fetch("/api/admin", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ password: pwd })
          });
          const data = await r.json();
          ok = Boolean(r.ok && data && data.ok);
        } catch (_) {
          ok = pwd === FALLBACK_ADMIN_PASS;
        }
      } else {
        ok = pwd === FALLBACK_ADMIN_PASS;
      }

      if (ok) {
        adminPass = pwd;
        isAdmin = true;
        passBoxOpen = false;
        inp.value = "";
        try { localStorage.setItem(STORAGE_KEYS.ADMIN_PASS, pwd); } catch (_) {}
        syncAdminUI();
        if (!IS_SOLO_MODE && cloudEnabled) await syncSharedTree(false);
        audio.playSparkle();
        showCameraToast("✦ 已解锁管理员信箱");
      } else {
        if (errEl) errEl.classList.remove("hidden");
        inp.select();
      }
    }

    if ($("togglePassBoxBtn")) {
      $("togglePassBoxBtn").addEventListener("click", (e) => {
        e.stopPropagation();
        passBoxOpen = true;
        syncAdminUI();
        if ($("adminPassErr")) $("adminPassErr").classList.add("hidden");
        setTimeout(() => { if ($("adminPassInput")) $("adminPassInput").focus(); }, 40);
      });
    }
    if ($("adminUnlockBtn")) {
      $("adminUnlockBtn").addEventListener("click", () => tryUnlockAdmin());
    }
    if ($("adminPassInput")) {
      $("adminPassInput").addEventListener("keydown", (e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          tryUnlockAdmin();
        }
      });
    }
    if ($("adminLockBackBtn")) {
      $("adminLockBackBtn").addEventListener("click", () => {
        isAdmin = false;
        adminPass = "";
        passBoxOpen = false;
        try { localStorage.removeItem(STORAGE_KEYS.ADMIN_PASS); } catch (_) {}
        syncAdminUI();
        showCameraToast("已锁定信箱");
      });
    }
    if ($("toggleGhTokenBtn")) {
      $("toggleGhTokenBtn").addEventListener("click", (e) => {
        e.stopPropagation();
        const box = $("ghTokenBox");
        if (!box) return;
        const opening = box.classList.toggle("hidden") === false;
        if (opening && $("ghTokenInput")) {
          $("ghTokenInput").value = ghToken;
          setTimeout(() => $("ghTokenInput").focus(), 40);
        }
      });
    }
    if ($("saveGhTokenBtn")) {
      $("saveGhTokenBtn").addEventListener("click", () => {
        const inp = $("ghTokenInput");
        if (!inp) return;
        ghToken = inp.value.trim();
        try {
          if (ghToken) localStorage.setItem(STORAGE_KEYS.GH_TOKEN, ghToken);
          else localStorage.removeItem(STORAGE_KEYS.GH_TOKEN);
        } catch (_) {}
        if ($("ghTokenBox")) $("ghTokenBox").classList.add("hidden");
        syncAdminUI();
        audio.playSkyChime();
        showCameraToast(ghToken ? "✦ GitHub 令牌已保存在本机" : "已清除本机令牌");
      });
    }
    if ($("ghTokenInput")) {
      $("ghTokenInput").addEventListener("keydown", (e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          if ($("saveGhTokenBtn")) $("saveGhTokenBtn").click();
        }
      });
    }
    if ($("openBroadcastBtn")) {
      $("openBroadcastBtn").addEventListener("click", () => {
        if (!isAdmin) return;
        settingsPopover.classList.add("hidden");
        if (settingsBtn) settingsBtn.classList.remove("active");
        openBroadcastComposer();
      });
    }
    if ($("copySharedLinkBtn")) {
      $("copySharedLinkBtn").addEventListener("click", async () => {
        const shareUrl = TREE_ID === "main"
          ? `${location.origin}${location.pathname}`
          : `${location.origin}${location.pathname}?tree=${encodeURIComponent(TREE_ID)}`;
        try {
          await navigator.clipboard.writeText(shareUrl);
          showCameraToast("✨ 已复制多人共享打卡链接");
          audio.playSparkle();
        } catch (_) {
          prompt("复制多人共享打卡链接：", shareUrl);
        }
      });
    }
    if ($("copySoloLinkBtn")) {
      $("copySoloLinkBtn").addEventListener("click", async () => {
        const soloUrl = `${location.origin}${location.pathname}?mode=solo`;
        try {
          await navigator.clipboard.writeText(soloUrl);
          showCameraToast("🎁 已复制单人独享版链接");
          audio.playSparkle();
        } catch (_) {
          prompt("复制单人独享版链接：", soloUrl);
        }
      });
    }
    if ($("migrateLocalPhotosBtn")) {
      $("migrateLocalPhotosBtn").addEventListener("click", async () => {
        if (!isAdmin || !cloudEnabled || !userPhotos.length) return;
        const btn = $("migrateLocalPhotosBtn");
        btn.disabled = true;
        btn.textContent = "正在同步到云端…";
        try {
          const resp = await fetch(`/api/photos?tree=${encodeURIComponent(TREE_ID)}`, {
            method: "POST",
            headers: buildApiHeaders(true),
            body: JSON.stringify({ photos: userPhotos, ownerToken })
          });
          const data = await resp.json();
          if (resp.ok && data && data.ok) {
            await syncSharedTree(false);
            showCameraToast(`☁️ 已同步 ${data.added.length} 张本机照片到共享圣诞树！`);
            audio.playSparkle();
          } else {
            showCameraToast((data && data.error) || "同步失败，请稍后重试");
          }
        } catch (_) {
          showCameraToast("网络异常，同步失败");
        } finally {
          btn.disabled = false;
          syncAdminUI();
        }
      });
    }
    if ($("clearAllPhotosBtn")) {
      $("clearAllPhotosBtn").addEventListener("click", async () => {
        if (!isAdmin) return;
        const btn = $("clearAllPhotosBtn");
        const now = Date.now();
        if (now > clearAllConfirmUntil) {
          clearAllConfirmUntil = now + 4000;
          btn.classList.add("confirming");
          btn.textContent = "⚠️ 再点一次确认清空全树";
          setTimeout(() => {
            if (Date.now() >= clearAllConfirmUntil) {
              btn.classList.remove("confirming");
              btn.textContent = "🗑️ 清空全树照片";
            }
          }, 4100);
          return;
        }
        clearAllConfirmUntil = 0;
        btn.classList.remove("confirming");
        btn.textContent = "🗑️ 清空全树照片";

        if (!IS_SOLO_MODE && cloudEnabled) {
          try {
            const resp = await fetch(`/api/photos?tree=${encodeURIComponent(TREE_ID)}&all=1`, {
              method: "DELETE",
              headers: buildApiHeaders(false)
            });
            const data = await resp.json();
            if (resp.ok && data && data.ok) {
              cloudPhotos = [];
              refreshScenePhotos();
              closePhotoModal(false);
              showCameraToast("已清空共享圣诞树的全部照片");
              audio.playSkyChime();
            } else {
              showCameraToast((data && data.error) || "清空失败");
            }
          } catch (_) {
            showCameraToast("网络异常，清空失败");
          }
        } else {
          userPhotos = [];
          if (config.starterPhotos) config.starterPhotos = [];
          saveUserPhotos();
          refreshScenePhotos();
          closePhotoModal(false);
          showCameraToast("已清空本机圣诞树的全部照片");
        }
      });
    }
  }

  document.addEventListener("click", (e) => {
    if (!musicPopover.classList.contains("hidden") &&
      !e.target.closest("#musicPopover") &&
      !e.target.closest("#musicBtn")) {
      musicPopover.classList.add("hidden");
    }
    if (settingsPopover && !settingsPopover.classList.contains("hidden") &&
      !e.target.closest("#settingsPopover") &&
      !e.target.closest("#settingsBtn")) {
      settingsPopover.classList.add("hidden");
      if (settingsBtn) settingsBtn.classList.remove("active");
    }
  });

  // ============ 底部星轨切换 3D 粒子雕塑 & 3D 照片循环 ============
  $("cycleShapeBtn").addEventListener("click", () => {
    tryStartAudioOnce();
    cycleNextShape();
  });

  $("backTreeBtn").addEventListener("click", () => {
    scene.setMode("tree");
    audio.playSkyChime();
  });

  $("prev3dPhotoBtn").addEventListener("click", () => step3dParticlePhoto(-1));
  $("next3dPhotoBtn").addEventListener("click", () => step3dParticlePhoto(1));

  gestureBtn.addEventListener("click", async () => {
    tryStartAudioOnce();
    musicPopover.classList.add("hidden");
    if (settingsPopover) {
      settingsPopover.classList.add("hidden");
      if (settingsBtn) settingsBtn.classList.remove("active");
    }
    if (gestureCtrl.active) {
      gestureCtrl.stop();
      scene.setCameraActive(false);
      gestureHud.classList.add("hidden");
      gestureBtn.classList.remove("active");
      return;
    }
    gestureHud.classList.remove("hidden");
    gestureBtn.classList.add("active");
    scene.setCameraActive(true);
    const ok = await gestureCtrl.start();
    if (!ok) {
      scene.setCameraActive(false);
      gestureHud.classList.add("hidden");
      gestureBtn.classList.remove("active");
    }
  });

  $("closeCameraBtn").addEventListener("click", () => {
    gestureCtrl.stop();
    scene.setCameraActive(false);
    gestureHud.classList.add("hidden");
    gestureBtn.classList.remove("active");
  });

  // ============ 拍立得查看器 & 背面原位编辑 ============
  let editingBackNote = false;

  function setBackNoteEditMode(editing, commit = false) {
    const noteEl = $("modalBackNote");
    const inputEl = $("modalBackNoteInput");
    const editBtn = $("editBackNoteBtn");
    const saveBtn = $("saveBackNoteBtn");
    if (!noteEl || !inputEl) return;

    if (commit && editingBackNote) {
      const all = getAllPhotos();
      const photo = all[activePhotoIndex];
      if (photo) {
        const nextNote = inputEl.value.trim().slice(0, 160);
        const changed = nextNote !== (photo.backNote || "").trim();
        photo.backNote = nextNote;
        const localItem = userPhotos.find(p => p.id === photo.id);
        if (localItem) {
          localItem.backNote = nextNote;
          saveUserPhotos();
        }
        noteEl.textContent = nextNote || "Merry Christmas";
        const flipDot = $("flipNoteDot");
        if (flipDot) flipDot.classList.toggle("hidden", !nextNote);
        if (changed) {
          audio.playSkyChime();
          showCameraToast("✦ 背面文字已保存");
        }
      }
    }

    editingBackNote = Boolean(editing);
    noteEl.classList.toggle("hidden", editingBackNote);
    inputEl.classList.toggle("hidden", !editingBackNote);
    if (editBtn) editBtn.classList.toggle("hidden", editingBackNote);
    if (saveBtn) saveBtn.classList.toggle("hidden", !editingBackNote);

    if (editingBackNote) {
      const all = getAllPhotos();
      const photo = all[activePhotoIndex];
      inputEl.value = (photo && photo.backNote) ? photo.backNote : "";
      setTimeout(() => {
        inputEl.focus();
        inputEl.setSelectionRange(inputEl.value.length, inputEl.value.length);
      }, 40);
    }
  }

  function renderActivePhotoModal() {
    if (editingBackNote) setBackNoteEditMode(false, true);
    const all = getAllPhotos();
    if (!all.length) return;
    activePhotoIndex = ((activePhotoIndex % all.length) + all.length) % all.length;
    const photo = all[activePhotoIndex];

    $("polaroid3dCard").classList.remove("flipped");
    const imgEl = $("modalPhotoImg");
    const wrapEl = imgEl.closest(".polaroid-photo-wrap");
    if (wrapEl) {
      wrapEl.classList.remove("wide-photo");
      imgEl.onload = () => {
        if (imgEl.naturalWidth && imgEl.naturalHeight) {
          wrapEl.classList.toggle("wide-photo", (imgEl.naturalWidth / imgEl.naturalHeight) > 1.15);
        }
      };
    }
    imgEl.src = photo.imageUrl || "";
    const capText = (photo.caption || "").trim();
    $("modalCaption").textContent = capText;
    $("polaroidChin").classList.toggle("date-only", !capText);
    $("modalDate").textContent = photo.date || "";
    $("modalBackDate").textContent = photo.date || "";
    const backNoteText = (photo.backNote || "").trim();
    $("modalBackNote").textContent = backNoteText || "Merry Christmas";
    const flipDot = $("flipNoteDot");
    if (flipDot) flipDot.classList.toggle("hidden", !backNoteText);

    const showNav = all.length > 1;
    $("prevPhotoBtn").classList.toggle("hidden", !showNav);
    $("nextPhotoBtn").classList.toggle("hidden", !showNav);

    // 权限控制：管理员最高权限（997473）可删除任何照片；普通访客仅可删自己上传的照片
    const delBtn = $("deletePhotoBtn");
    if (delBtn) {
      const canDelete = isAdmin || IS_SOLO_MODE || !cloudEnabled || Boolean(photo.isMine);
      delBtn.classList.toggle("hidden", !canDelete);
    }

    const dotsBar = $("photoDotsBar");
    dotsBar.classList.toggle("hidden", !showNav);
    dotsBar.innerHTML = "";
    if (showNav) {
      all.forEach((_, idx) => {
        const dot = document.createElement("span");
        dot.className = `photo-dot ${idx === activePhotoIndex ? "active" : ""}`;
        dotsBar.appendChild(dot);
      });
    }
  }

  function openPhotoModalById(photoId) {
    tryStartAudioOnce();
    const all = getAllPhotos();
    const idx = all.findIndex(p => p.id === photoId);
    if (idx < 0) return;
    activePhotoIndex = idx;
    photoModalOpenedAt = Date.now();
    resetModalSwipe();
    lastModalSwipeDir = 0;
    audio.playSkyChime();
    renderActivePhotoModal();
    $("photoModal").classList.remove("hidden");
  }

  function closePhotoModal(fromGesture = false) {
    const modal = $("photoModal");
    if (modal.classList.contains("hidden")) return;
    if (editingBackNote) setBackNoteEditMode(false, true);
    modal.classList.add("hidden");
    $("polaroid3dCard").classList.remove("flipped");
    resetModalSwipe();
    lastModalSwipeDir = 0;
    if (fromGesture) audio.playSkyChime();
  }

  function stepActivePhoto(delta) {
    if (editingBackNote) setBackNoteEditMode(false, true);
    activePhotoIndex += delta;
    renderActivePhotoModal();
    const stage = document.querySelector("#photoModal .polaroid-stage");
    if (stage) {
      stage.classList.remove("slide-next", "slide-prev");
      void stage.offsetWidth;
      stage.classList.add(delta >= 0 ? "slide-next" : "slide-prev");
    }
    audio.playSkyChime();
  }

  let swipeStartX = 0;
  let swipeMoved = false;
  $("polaroid3dCard").addEventListener("touchstart", (e) => {
    swipeStartX = e.touches[0].clientX;
    swipeMoved = false;
  }, { passive: true });

  $("polaroid3dCard").addEventListener("touchend", (e) => {
    const dx = e.changedTouches[0].clientX - swipeStartX;
    if (Math.abs(dx) > 48 && getAllPhotos().length > 1) {
      swipeMoved = true;
      stepActivePhoto(dx < 0 ? 1 : -1);
    }
  });

  $("prevPhotoBtn").addEventListener("click", (e) => { e.stopPropagation(); stepActivePhoto(-1); });
  $("nextPhotoBtn").addEventListener("click", (e) => { e.stopPropagation(); stepActivePhoto(1); });

  document.addEventListener("keydown", (e) => {
    if ($("photoModal").classList.contains("hidden")) return;
    if (editingBackNote) {
      if (e.key === "Escape") {
        e.preventDefault();
        setBackNoteEditMode(false, true);
      }
      return;
    }
    if (e.key === "ArrowLeft" && getAllPhotos().length > 1) {
      stepActivePhoto(-1);
    } else if (e.key === "ArrowRight" && getAllPhotos().length > 1) {
      stepActivePhoto(1);
    } else if (e.key === "Escape") {
      closePhotoModal(false);
    }
  });

  if ($("editBackNoteBtn")) {
    $("editBackNoteBtn").addEventListener("click", (e) => {
      e.stopPropagation();
      setBackNoteEditMode(true, false);
    });
  }
  if ($("saveBackNoteBtn")) {
    $("saveBackNoteBtn").addEventListener("click", (e) => {
      e.stopPropagation();
      setBackNoteEditMode(false, true);
    });
  }
  if ($("modalBackNote")) {
    $("modalBackNote").addEventListener("click", (e) => {
      if (!$("polaroid3dCard").classList.contains("flipped")) return;
      e.stopPropagation();
      setBackNoteEditMode(true, false);
    });
  }
  if ($("modalBackNoteInput")) {
    $("modalBackNoteInput").addEventListener("click", (e) => e.stopPropagation());
    $("modalBackNoteInput").addEventListener("touchstart", (e) => e.stopPropagation(), { passive: true });
    $("modalBackNoteInput").addEventListener("touchend", (e) => e.stopPropagation());
  }

  $("polaroid3dCard").addEventListener("click", (e) => {
    if (swipeMoved || e.target.closest("button") || e.target.closest("textarea")) return;
    if (editingBackNote) {
      setBackNoteEditMode(false, true);
      return;
    }
    $("polaroid3dCard").classList.toggle("flipped");
    audio.playSkyChime();
  });

  $("flipPhotoBtn").addEventListener("click", (e) => {
    e.stopPropagation();
    if (editingBackNote) setBackNoteEditMode(false, true);
    $("polaroid3dCard").classList.toggle("flipped");
    audio.playSkyChime();
  });

  // 一键把当前照片粒子化（「粒子记忆」同款 3D 全息点阵！）
  $("particleizePhotoBtn").addEventListener("click", (e) => {
    e.stopPropagation();
    const all = getAllPhotos();
    const photo = all[activePhotoIndex];
    if (!photo) return;
    $("photoModal").classList.add("hidden");
    scene.morphToPhoto(photo);
    audio.playSparkle();
  });

  // 照片弹窗无叉号：点击照片卡片、底部胶囊与箭头以外的任何区域自动优雅退回（手势再捏合一次也能直接退回！）
  $("photoModal").addEventListener("click", (e) => {
    if (e.target.closest(".polaroid-stage") || e.target.closest(".photo-float-pill") || e.target.closest(".nav-arrow")) {
      return;
    }
    closePhotoModal(false);
  });

  $("deletePhotoBtn").addEventListener("click", async (e) => {
    e.stopPropagation();
    const all = getAllPhotos();
    const photo = all[activePhotoIndex];
    if (!photo) return;

    if (!IS_SOLO_MODE && cloudEnabled) {
      try {
        const resp = await fetch(`/api/photos?tree=${encodeURIComponent(TREE_ID)}&id=${encodeURIComponent(photo.id)}`, {
          method: "DELETE",
          headers: buildApiHeaders(false)
        });
        const data = await resp.json();
        if (!resp.ok || !data || !data.ok) {
          showCameraToast((data && data.error) || "需要管理员权限或上传本人才能删除");
          return;
        }
        cloudPhotos = cloudPhotos.filter(p => p.id !== photo.id);
        if (config.starterPhotos) {
          config.starterPhotos = config.starterPhotos.filter(p => p.id !== photo.id);
        }
        refreshScenePhotos();
        closePhotoModal(false);
        showCameraToast(isAdmin ? "👑 已由管理员删除该照片" : "已移除你上传的照片");
      } catch (_) {
        showCameraToast("网络异常，删除失败，请重试");
      }
      return;
    }

    userPhotos = userPhotos.filter(p => p.id !== photo.id);
    if (config.starterPhotos) {
      config.starterPhotos = config.starterPhotos.filter(p => p.id !== photo.id);
    }
    saveUserPhotos();
    refreshScenePhotos();
    closePhotoModal(false);
  });

  // ============ 极简挂照片（相册多选 + 自拍） ============
  function compressImageFile(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const img = new Image();
        img.onload = () => {
          const maxSide = 720;
          const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
          const c = document.createElement("canvas");
          c.width = Math.round(img.width * scale);
          c.height = Math.round(img.height * scale);
          c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
          resolve(c.toDataURL("image/jpeg", 0.84));
        };
        img.onerror = reject;
        img.src = reader.result;
      };
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });
  }

  function stopSelfieCamera() {
    if (selfieStream) {
      selfieStream.getTracks().forEach(t => t.stop());
      selfieStream = null;
    }
    const vid = $("selfieVideo");
    if (vid) vid.srcObject = null;
    $("selfieLiveWrap").classList.add("hidden");
    const dock = $("selfieControlDock");
    if (dock) dock.classList.add("hidden");
    $("openSelfieBtn").classList.remove("active");
  }

  function showUploadPreview(dataUrls, withDevelopFx = false) {
    stopSelfieCamera();
    pendingUploadList = dataUrls;
    const imgEl = $("uploadPreviewImg");
    imgEl.classList.remove("developing");
    imgEl.src = dataUrls[0];
    imgEl.classList.remove("hidden");
    if (withDevelopFx) {
      void imgEl.offsetWidth;
      imgEl.classList.add("developing");
    }
    $("retakeBtn").classList.remove("hidden");
    $("uploadPlaceholder").classList.add("hidden");
    if (dataUrls.length > 1) {
      $("multiCountBadge").textContent = `${dataUrls.length} 张`;
      $("multiCountBadge").classList.remove("hidden");
    } else {
      $("multiCountBadge").classList.add("hidden");
    }
    $("confirmHangPhotoBtn").disabled = false;
    $("hangAndParticleizeBtn").disabled = false;
  }

  function resetUploadModal() {
    stopSelfieCamera();
    pendingUploadList = [];
    $("photoFileInput").value = "";
    $("selfieFileInput").value = "";
    $("uploadDropzone").style.aspectRatio = "";
    $("uploadPreviewImg").classList.remove("developing");
    $("uploadPreviewImg").classList.add("hidden");
    $("multiCountBadge").classList.add("hidden");
    $("retakeBtn").classList.add("hidden");
    $("uploadPlaceholder").classList.remove("hidden");
    $("confirmHangPhotoBtn").disabled = true;
    $("hangAndParticleizeBtn").disabled = true;
  }

  async function closeUploadModal() {
    const hadSelfie = Boolean(selfieStream);
    stopSelfieCamera();
    $("uploadModal").classList.add("hidden");
    if (resumeGestureAfterUpload) {
      resumeGestureAfterUpload = false;
      // 给 Windows 摄像头驱动留足 280ms 释放独占句柄，避免立刻切换报 NotReadableError！
      if (hadSelfie) await sleepMs(280);
      gestureHud.classList.remove("hidden");
      gestureBtn.classList.add("active");
      scene.setCameraActive(true);
      const ok = await gestureCtrl.start();
      if (!ok) {
        scene.setCameraActive(false);
        gestureHud.classList.add("hidden");
        gestureBtn.classList.remove("active");
      }
    }
  }

  async function acquireSelfieStream(facing) {
    const attempts = [
      {
        video: {
          facingMode: facing,
          width: { ideal: 1280 },
          height: { ideal: 720 }
        },
        audio: false
      },
      { video: { width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false },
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
        await sleepMs(i === 0 ? 300 : 450);
      }
    }
    if (navigator.mediaDevices && typeof navigator.mediaDevices.enumerateDevices === "function") {
      try {
        const devices = await navigator.mediaDevices.enumerateDevices();
        const cams = devices.filter(d => d.kind === "videoinput" && d.deviceId);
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
    throw lastErr || new Error("无法连接相机");
  }

  function formatSelfieError(err) {
    const name = err && err.name ? String(err.name) : "";
    if (name === "NotAllowedError" || name === "PermissionDeniedError") {
      return "摄像头权限被拦截，请点地址栏图标允许权限后轻点重试";
    }
    if (name === "NotFoundError" || name === "DevicesNotFoundError") {
      return "未检测到摄像头，可点击左上角「相册」上传照片";
    }
    if (name === "NotReadableError" || name === "TrackStartError" || name === "AbortError") {
      return "摄像头正被其他窗口占用，关闭后轻点这里重试";
    }
    return "暂时连不上摄像头，轻点重试或切至「相册」上传";
  }

  async function startLiveSelfie(silentFallback = false) {
    let needReleaseWait = false;
    if (gestureCtrl.active) {
      resumeGestureAfterUpload = true;
      gestureCtrl.stop();
      scene.setCameraActive(false);
      gestureHud.classList.add("hidden");
      gestureBtn.classList.remove("active");
      needReleaseWait = true;
    }
    if (selfieStream) {
      needReleaseWait = true;
    }
    stopSelfieCamera();
    $("openSelfieBtn").classList.add("active");
    $("chooseAlbumBtn").classList.remove("active");

    const isLocal = ["localhost", "127.0.0.1"].includes(location.hostname);
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || (!window.isSecureContext && !isLocal)) {
      const tip = "请通过本机地址（http://127.0.0.1:4173）或 HTTPS 打开以使用相机";
      $("uploadPlaceholderHint").textContent = tip;
      showCameraToast(tip);
      if (!silentFallback) $("selfieFileInput").click();
      return;
    }

    // 刚停掉手势摄像头或切换前后镜时，等待 280ms 让 Windows 摄像头驱动彻底释放独占句柄！
    if (needReleaseWait) {
      await sleepMs(280);
    }
    if ($("uploadModal").classList.contains("hidden")) return;

    try {
      selfieStream = await acquireSelfieStream(selfieFacingMode);
      if ($("uploadModal").classList.contains("hidden")) {
        stopSelfieCamera();
        return;
      }

      // 若设备支持变焦控制，自动拉到最广角视野
      try {
        const track = selfieStream.getVideoTracks()[0];
        if (track && typeof track.getCapabilities === "function") {
          const caps = track.getCapabilities();
          if (caps && caps.zoom && typeof caps.zoom.min === "number") {
            await track.applyConstraints({ advanced: [{ zoom: caps.zoom.min }] });
          }
        }
      } catch (_) {}

      const vid = $("selfieVideo");
      vid.srcObject = selfieStream;
      vid.classList.toggle("rear-cam", selfieFacingMode !== "user");
      vid.classList.toggle("beauty-on", beautyEnabled);
      $("selfieBeautyGlow").classList.toggle("off", !beautyEnabled);
      $("toggleBeautyBtn").classList.toggle("active", beautyEnabled);
      $("toggleBeautyBtn").textContent = beautyEnabled ? "✨ 美颜" : "原图";
      await vid.play();

      // 取景框自适应摄像头真实宽画幅（1.25..1.78），完整保留人物与周边环境！
      if (vid.videoWidth && vid.videoHeight) {
        const ratio = Math.max(1.25, Math.min(1.78, vid.videoWidth / vid.videoHeight));
        $("uploadDropzone").style.aspectRatio = String(ratio.toFixed(3));
      }

      $("uploadPlaceholderHint").textContent = "轻点开启广角相机 · 或切至相册";
      $("uploadPlaceholder").classList.add("hidden");
      $("uploadPreviewImg").classList.add("hidden");
      $("multiCountBadge").classList.add("hidden");
      $("retakeBtn").classList.add("hidden");
      $("selfieLiveWrap").classList.remove("hidden");
      const dock = $("selfieControlDock");
      if (dock) dock.classList.remove("hidden");
    } catch (err) {
      const tip = formatSelfieError(err);
      $("uploadPlaceholderHint").textContent = tip;
      showCameraToast(tip);
      if (!silentFallback) $("selfieFileInput").click();
    }
  }

  function triggerCameraShutterFX() {
    const drop = $("uploadDropzone");
    const shutterBtn = $("takeSelfieBtn");
    const shutterFx = $("cameraShutterFx");
    const flashFx = $("cameraFlashFx");

    if (shutterBtn) {
      shutterBtn.classList.add("pressed");
      setTimeout(() => shutterBtn.classList.remove("pressed"), 150);
    }
    if (drop) {
      drop.classList.add("snapping");
      setTimeout(() => drop.classList.remove("snapping"), 260);
    }
    if (shutterFx) {
      shutterFx.classList.remove("fire");
      void shutterFx.offsetWidth;
      shutterFx.classList.add("fire");
    }
    if (flashFx) {
      flashFx.classList.remove("fire");
      void flashFx.offsetWidth;
      flashFx.classList.add("fire");
    }
  }

  function snapSelfie() {
    const vid = $("selfieVideo");
    if (!vid || vid.readyState < 2) return;
    const vw = vid.videoWidth || 1280;
    const vh = vid.videoHeight || 720;

    // 保留完整广角全景画幅（兼顾云端共享快速加载与高清观感）
    const maxSide = 820;
    const scale = Math.min(1, maxSide / Math.max(vw, vh));
    const cw = Math.round(vw * scale);
    const ch = Math.round(vh * scale);

    const c = document.createElement("canvas");
    c.width = cw;
    c.height = ch;
    const ctx = c.getContext("2d");

    // 1. 完整全画幅绘制（开启美颜时附带通透提亮与暖肤色平衡）
    ctx.save();
    if (selfieFacingMode === "user") {
      ctx.translate(c.width, 0);
      ctx.scale(-1, 1);
    }
    if (beautyEnabled) {
      ctx.filter = "brightness(1.07) contrast(0.94) saturate(1.09) sepia(0.03)";
    }
    ctx.drawImage(vid, 0, 0, vw, vh, 0, 0, c.width, c.height);
    ctx.restore();

    // 2. 自然柔肤微光层（保留五官发丝锐度，同时柔和肤质，高级不假面！）
    if (beautyEnabled) {
      const soft = document.createElement("canvas");
      soft.width = c.width;
      soft.height = c.height;
      const sctx = soft.getContext("2d");
      sctx.filter = "blur(6px) brightness(1.10)";
      sctx.drawImage(c, 0, 0);

      ctx.save();
      ctx.globalAlpha = 0.22;
      ctx.globalCompositeOperation = "screen";
      ctx.drawImage(soft, 0, 0);

      // 柔和暖桃光润泽感
      const glow = ctx.createRadialGradient(c.width * 0.5, c.height * 0.42, 30, c.width * 0.5, c.height * 0.45, Math.max(c.width, c.height) * 0.65);
      glow.addColorStop(0, "rgba(255, 240, 228, 0.14)");
      glow.addColorStop(1, "rgba(255, 232, 220, 0)");
      ctx.globalAlpha = 1;
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, c.width, c.height);
      ctx.restore();
    }

    const dataUrl = c.toDataURL("image/jpeg", 0.82);

    // 触发真实机械快门声 + 光圈眨眼 + 白色闪光灯 + 拍立得显影定格！
    if (typeof audio.playShutter === "function") audio.playShutter();
    else audio.playSkyChime();
    triggerCameraShutterFX();

    setTimeout(() => {
      showUploadPreview([dataUrl], true);
    }, 115);
  }

  async function handlePickedFiles(fileList) {
    if (!fileList || !fileList.length) return;
    const files = Array.from(fileList).slice(0, 12);
    try {
      const urls = [];
      for (const f of files) urls.push(await compressImageFile(f));
      showUploadPreview(urls);
    } catch (_) {}
  }

  // 打开照片编辑页：默认直接进入左侧相机模式并启动实时美颜取景！
  $("addPhotoBtn").addEventListener("click", () => {
    tryStartAudioOnce();
    musicPopover.classList.add("hidden");
    resetUploadModal();
    $("photoCaptionInput").value = "";
    $("photoBackNoteInput").value = "";
    $("uploadModal").classList.remove("hidden");
    selfieFacingMode = "user";
    startLiveSelfie(true);
  });

  $("openSelfieBtn").addEventListener("click", () => {
    selfieFacingMode = "user";
    startLiveSelfie(false);
  });

  $("chooseAlbumBtn").addEventListener("click", () => {
    stopSelfieCamera();
    $("chooseAlbumBtn").classList.add("active");
    $("openSelfieBtn").classList.remove("active");
    $("photoFileInput").click();
  });

  $("toggleBeautyBtn").addEventListener("click", (e) => {
    e.stopPropagation();
    beautyEnabled = !beautyEnabled;
    $("selfieVideo").classList.toggle("beauty-on", beautyEnabled);
    $("selfieBeautyGlow").classList.toggle("off", !beautyEnabled);
    $("toggleBeautyBtn").classList.toggle("active", beautyEnabled);
    $("toggleBeautyBtn").textContent = beautyEnabled ? "✨ 美颜" : "原图";
  });

  $("uploadDropzone").addEventListener("click", (e) => {
    if (e.target.closest("#selfieLiveWrap") || e.target.closest("#retakeBtn")) return;
    if (!pendingUploadList.length) {
      if ($("openSelfieBtn").classList.contains("active")) startLiveSelfie(false);
      else $("photoFileInput").click();
    }
  });

  $("retakeBtn").addEventListener("click", (e) => {
    e.stopPropagation();
    const useCam = $("openSelfieBtn").classList.contains("active");
    resetUploadModal();
    if (useCam) startLiveSelfie(true);
  });
  $("switchFacingBtn").addEventListener("click", (e) => {
    e.stopPropagation();
    selfieFacingMode = selfieFacingMode === "user" ? "environment" : "user";
    startLiveSelfie(false);
  });
  $("takeSelfieBtn").addEventListener("click", (e) => { e.stopPropagation(); snapSelfie(); });
  if ($("cancelSelfieBtn")) {
    $("cancelSelfieBtn").addEventListener("click", (e) => {
      e.stopPropagation();
      stopSelfieCamera();
      $("chooseAlbumBtn").classList.add("active");
      $("openSelfieBtn").classList.remove("active");
      $("photoFileInput").click();
    });
  }
  $("closeUploadBtn").addEventListener("click", () => closeUploadModal());
  $("uploadModal").addEventListener("click", (e) => {
    if (e.target === $("uploadModal")) closeUploadModal();
  });

  $("photoFileInput").addEventListener("change", (e) => handlePickedFiles(e.target.files));
  $("selfieFileInput").addEventListener("change", (e) => handlePickedFiles(e.target.files));

  async function commitUploadedPhotos(particleizeImmediately) {
    if (!pendingUploadList.length) return;
    const now = new Date();
    const dateStr = `${now.getFullYear()}.${String(now.getMonth() + 1).padStart(2, "0")}.${String(now.getDate()).padStart(2, "0")}`;
    const baseCaption = $("photoCaptionInput").value.trim();
    const backNote = $("photoBackNoteInput").value.trim();

    const addedItems = [];
    pendingUploadList.forEach((url, idx) => {
      const item = {
        id: `pol-${Date.now()}-${Math.random().toString(36).slice(2, 6)}-${idx}`,
        imageUrl: url,
        caption: baseCaption || "",
        date: dateStr,
        backNote,
        isMine: true
      };
      addedItems.push(item);
    });

    if (!IS_SOLO_MODE && cloudEnabled) {
      const confirmBtn = $("confirmHangPhotoBtn");
      const partBtn = $("hangAndParticleizeBtn");
      if (confirmBtn) confirmBtn.disabled = true;
      if (partBtn) partBtn.disabled = true;
      try {
        const resp = await fetch(`/api/photos?tree=${encodeURIComponent(TREE_ID)}`, {
          method: "POST",
          headers: buildApiHeaders(true),
          body: JSON.stringify({ photos: addedItems, ownerToken })
        });
        const data = await resp.json();
        if (resp.ok && data && data.ok) {
          const uploaded = Array.isArray(data.added) ? data.added : addedItems;
          cloudPhotos.push(...uploaded);
          refreshScenePhotos();
          await closeUploadModal();
          showCameraToast(`✨ 打卡成功！这棵共享圣诞树已有 ${data.total || cloudPhotos.length} 张照片`);
          if (particleizeImmediately && uploaded[0]) {
            scene.morphToPhoto(uploaded[0]);
          } else {
            if (!scene.mode.startsWith("tree")) scene.setMode("tree");
            scene.animateNewestPhotos(uploaded.map(i => i.id));
          }
          audio.playSparkle();
          return;
        }
        showCameraToast((data && data.error) || "云端上传失败，已暂存本机");
      } catch (_) {
        showCameraToast("网络波动，已暂存本机");
      } finally {
        if (confirmBtn) confirmBtn.disabled = false;
        if (partBtn) partBtn.disabled = false;
      }
    }

    addedItems.forEach(item => userPhotos.push(item));
    saveUserPhotos();
    refreshScenePhotos();
    await closeUploadModal();

    if (particleizeImmediately && addedItems[0]) {
      scene.morphToPhoto(addedItems[0]);
    } else {
      if (!scene.mode.startsWith("tree")) scene.setMode("tree");
      scene.animateNewestPhotos(addedItems.map(i => i.id));
    }
    audio.playSparkle();
  }

  $("confirmHangPhotoBtn").addEventListener("click", () => commitUploadedPhotos(false));
  $("hangAndParticleizeBtn").addEventListener("click", () => commitUploadedPhotos(true));

  // ============ 简约星光信箱（多封来信 + 原位液态玻璃轻编辑器 + GitHub 群发） ============
  function utf8ToBase64(str) {
    const bytes = new TextEncoder().encode(str);
    let bin = "";
    for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    return btoa(bin);
  }

  function base64ToUtf8(b64) {
    const bin = atob(String(b64 || "").replace(/\s+/g, ""));
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new TextDecoder().decode(bytes);
  }

  function parseGiftHashLetter() {
    try {
      if (!location.hash.startsWith("#gift=")) return null;
      const b64 = decodeURIComponent(location.hash.slice(6));
      let raw;
      try { raw = base64ToUtf8(b64); } catch (_) { raw = decodeURIComponent(escape(atob(b64))); }
      const parsed = JSON.parse(raw);
      if (parsed && parsed.card && typeof parsed.card === "object") {
        return {
          ...deepClone(window.CHRISTMAS_CONFIG.card),
          ...parsed.card,
          id: `gift_${b64.slice(0, 12)}`,
          isGift: true
        };
      }
    } catch (_) {}
    return null;
  }

  function getDefaultFallbackLetter() {
    return {
      ...deepClone(window.CHRISTMAS_CONFIG.card),
      id: "welcome_2026",
      createdAt: 1798185600000
    };
  }

  function getDisplayLetters() {
    const base = mailboxLetters.length ? mailboxLetters : [getDefaultFallbackLetter()];
    return giftLetter ? [giftLetter, ...base] : base;
  }

  function getActiveLetter() {
    const list = getDisplayLetters();
    activeLetterIndex = ((activeLetterIndex % list.length) + list.length) % list.length;
    return list[activeLetterIndex];
  }

  function markLetterRead(id) {
    if (!id || readLetterIds.has(id)) return;
    readLetterIds.add(id);
    try {
      localStorage.setItem(STORAGE_KEYS.READ_LETTERS, JSON.stringify([...readLetterIds].slice(-80)));
    } catch (_) {}
  }

  function getUnreadLetters() {
    const list = getDisplayLetters();
    return list.filter(item => item && item.id && !readLetterIds.has(item.id));
  }

  function syncMailboxControls() {
    const list = getDisplayLetters();
    const cur = getActiveLetter();
    const multi = list.length > 1;
    if ($("prevLetterBtn")) $("prevLetterBtn").classList.toggle("hidden", !multi);
    if ($("nextLetterBtn")) $("nextLetterBtn").classList.toggle("hidden", !multi);
    if ($("quickBroadcastBtn")) $("quickBroadcastBtn").classList.toggle("hidden", !isAdmin);
    if ($("deleteMailboxLetterBtn")) {
      const canDel = Boolean(isAdmin && cur && !cur.isGift && mailboxLetters.length > 1);
      $("deleteMailboxLetterBtn").classList.toggle("hidden", !canDel);
    }

    const dotsBar = $("letterDotsBar");
    if (dotsBar) {
      dotsBar.classList.toggle("hidden", !multi);
      dotsBar.innerHTML = "";
      if (multi) {
        list.forEach((item, idx) => {
          const dot = document.createElement("span");
          const unread = item && item.id && !readLetterIds.has(item.id) && idx !== activeLetterIndex;
          dot.className = `photo-dot ${idx === activeLetterIndex ? "active" : ""} ${unread ? "unread" : ""}`;
          dotsBar.appendChild(dot);
        });
      }
    }
  }

  function syncEditorGlassVisual() {
    const c = editingDraft || getActiveLetter();
    const theme = c.theme === "ivory" ? "frost" : (c.theme || "pine");
    const align = c.align || "center";
    const editorEl = $("xmasCardEditorEl");
    if (editorEl) {
      editorEl.className = `xmas-card xmas-card-face xmas-card-front-face liquid-glass theme-${theme} align-${align} editor-glass-card`;
    }
    const editorBackEl = $("xmasCardEditorBackEl");
    if (editorBackEl) {
      editorBackEl.className = `xmas-card xmas-card-face xmas-card-back-face liquid-glass theme-${theme} align-${align} editor-glass-card`;
    }
    const embBox = $("editorEmblemBox");
    if (embBox) embBox.innerHTML = EMBLEM_SVG[c.emblem] ?? EMBLEM_SVG["pine"];
    document.querySelectorAll("#liveThemeOrbDock .glass-orb").forEach(b => {
      b.classList.toggle("active", b.dataset.theme === theme);
    });
    const ctaText = $("editorPrimaryCtaText");
    if (ctaText) {
      ctaText.textContent = editorMode === "broadcast" ? "发给所有人" : "生成链接";
    }
    if ($("editorBackDateLabel")) {
      $("editorBackDateLabel").textContent = ($("edDate") && $("edDate").value.trim()) || c.date || "2026.12.25";
    }
    if ($("editorBackDot") && $("edBackNote")) {
      $("editorBackDot").classList.toggle("hidden", !$("edBackNote").value.trim());
    }
  }

  function renderCardPreview() {
    const c = getActiveLetter();
    config.card = c;
    const theme = c.theme === "ivory" ? "frost" : (c.theme || "pine");
    const align = c.align || "center";
    const el = $("xmasCardEl");
    el.className = `xmas-card xmas-card-face xmas-card-front-face liquid-glass theme-${theme} align-${align}`;
    if ($("xmasCardBackEl")) {
      $("xmasCardBackEl").className = `xmas-card xmas-card-face xmas-card-back-face liquid-glass theme-${theme} align-${align}`;
    }
    $("cardEmblemBox").innerHTML = EMBLEM_SVG[c.emblem] ?? EMBLEM_SVG["pine"];
    $("cardToText").textContent = c.to || "";
    $("cardTitleText").textContent = c.title || "Merry Christmas";
    $("cardFooterNoteText").textContent = c.footerNote || "";
    $("cardDateText").textContent = c.date || "";
    $("cardFromText").textContent = c.from || "";

    const bodyEl = $("cardBodyText");
    bodyEl.innerHTML = "";
    (c.body || "").split(/\n+/).forEach(line => {
      if (!line.trim()) return;
      const p = document.createElement("p");
      p.textContent = line.trim();
      bodyEl.appendChild(p);
    });

    const backStr = String(c.backNote || "").trim();
    if ($("cardViewBackDate")) $("cardViewBackDate").textContent = c.date || "2026.12.25";
    if ($("cardViewBackText")) {
      $("cardViewBackText").textContent = backStr || "轻点右上角 ✎ 写下背面悄悄话";
      $("cardViewBackText").classList.toggle("is-empty", !backStr);
    }
    if ($("cardBackDot")) $("cardBackDot").classList.toggle("hidden", !backStr);

    if (!$("cardModal").classList.contains("hidden") && c && c.id) {
      markLetterRead(c.id);
    }
    syncMailboxControls();
    syncEditorGlassVisual();
  }

  function populateCardDesigner() {
    const c = editingDraft || deepClone(getActiveLetter());
    editingDraft = c;
    $("edTo").value = c.to || "";
    $("edFrom").value = c.from || "";
    $("edTitle").value = c.title || "";
    $("edDate").value = c.date || "";
    $("edBody").value = c.body || "";
    $("edFooterNote").value = c.footerNote || "";
    if ($("edBackNote")) $("edBackNote").value = c.backNote || "";
    syncEditorGlassVisual();
  }

  let letterInviteDismissed = false;
  let letterInviteTimer = null;

  function dismissLetterInvite() {
    letterInviteDismissed = true;
    clearTimeout(letterInviteTimer);
    if ($("letterInvitePill")) $("letterInvitePill").classList.add("hidden");
    if ($("openCardBtn")) $("openCardBtn").classList.remove("invite-pulse");
    if ($("cardUnreadDot")) $("cardUnreadDot").classList.add("hidden");
  }

  function showLetterInvite(delayMs = 850) {
    clearTimeout(letterInviteTimer);
    const pill = $("letterInvitePill");
    const txt = $("letterInviteText");
    const btn = $("openCardBtn");
    if (!pill || !txt || !btn) return;

    const unread = getUnreadLetters();
    if (!giftLetter && unread.length === 0) {
      dismissLetterInvite();
      return;
    }

    letterInviteDismissed = false;
    const focusLetter = giftLetter || unread[0] || getActiveLetter();
    const rawFrom = String((focusLetter && focusLetter.from) || "").trim();
    const sender = rawFrom.replace(/^(from|来自|by)\s*[:：]?\s*/i, "").trim();
    const hasCustomSender = sender && !/^me$/i.test(sender);

    if (giftLetter) {
      txt.textContent = hasCustomSender ? `来自 ${sender.slice(0, 10)} 的信` : "拆开圣诞来信";
    } else if (mailboxLetters.length > 1 && unread.length >= 1) {
      txt.textContent = unread.length > 1 ? `收到 ${unread.length} 封新来信` : "收到一封新来信";
    } else {
      txt.textContent = hasCustomSender ? `来自 ${sender.slice(0, 10)} 的信` : "拆开圣诞来信";
    }

    letterInviteTimer = setTimeout(() => {
      if (letterInviteDismissed) return;
      const anyModalOpen = !$("cardModal").classList.contains("hidden") ||
        !$("photoModal").classList.contains("hidden") ||
        !$("uploadModal").classList.contains("hidden");
      if (anyModalOpen) return;
      pill.classList.remove("hidden");
      btn.classList.add("invite-pulse");
      if ($("cardUnreadDot")) $("cardUnreadDot").classList.remove("hidden");
    }, delayMs);
  }

  async function loadMailbox(preferRemoteApi = false) {
    giftLetter = parseGiftHashLetter();
    let loaded = null;

    if (preferRemoteApi && ghToken && config.mailboxRepo) {
      try {
        const apiUrl = `https://api.github.com/repos/${config.mailboxRepo}/contents/${config.mailboxPath || "mailbox.json"}?ref=${config.mailboxBranch || "main"}&t=${Date.now()}`;
        const r = await fetch(apiUrl, {
          headers: {
            "Authorization": `token ${ghToken}`,
            "Accept": "application/vnd.github+json"
          },
          cache: "no-store"
        });
        if (r.ok) {
          const meta = await r.json();
          const parsed = JSON.parse(base64ToUtf8(meta.content || ""));
          if (parsed && Array.isArray(parsed.letters) && parsed.letters.length) {
            loaded = parsed.letters;
          }
        }
      } catch (_) {}
    }

    if (!loaded) {
      try {
        const resp = await fetch(`./mailbox.json?t=${Date.now()}`, { cache: "no-store" });
        if (resp.ok) {
          const data = await resp.json();
          if (data && Array.isArray(data.letters) && data.letters.length) {
            loaded = data.letters;
          }
        }
      } catch (_) {}
    }

    mailboxLetters = loaded && loaded.length ? loaded : [getDefaultFallbackLetter()];

    // 自动定位到最新未读来信（若有 #gift= 专属信件，直接定位到第 0 封）
    const all = getDisplayLetters();
    if (giftLetter) {
      activeLetterIndex = 0;
    } else {
      const unreadIdx = all.findIndex(item => item && item.id && !readLetterIds.has(item.id));
      activeLetterIndex = unreadIdx >= 0 ? unreadIdx : 0;
    }

    renderCardPreview();
    showLetterInvite(850);
  }

  function stepActiveLetter(delta) {
    const list = getDisplayLetters();
    if (list.length <= 1) return;
    if ($("xmasCard3d")) $("xmasCard3d").classList.remove("flipped");
    activeLetterIndex = ((activeLetterIndex + delta) % list.length + list.length) % list.length;
    renderCardPreview();
    audio.playSkyChime();
  }

  function switchCardTab(tab, startOnBack = false) {
    const isDesign = tab === "design";
    $("cardViewPane").classList.toggle("hidden", isDesign);
    $("cardDesignPane").classList.toggle("hidden", !isDesign);
    if ($("xmasCard3d") && !isDesign) $("xmasCard3d").classList.remove("flipped");
    if ($("xmasCardEditor3d")) {
      $("xmasCardEditor3d").classList.toggle("flipped", Boolean(isDesign && startOnBack));
    }
    if (isDesign) populateCardDesigner();
    else renderCardPreview();
  }

  function openCardModal(tab = "view") {
    tryStartAudioOnce();
    dismissLetterInvite();
    musicPopover.classList.add("hidden");
    if (settingsPopover) {
      settingsPopover.classList.add("hidden");
      if (settingsBtn) settingsBtn.classList.remove("active");
    }
    if ($("xmasCard3d")) $("xmasCard3d").classList.remove("flipped");
    if ($("xmasCardEditor3d")) $("xmasCardEditor3d").classList.remove("flipped");
    if (tab === "view") {
      const list = getDisplayLetters();
      const unreadIdx = list.findIndex(item => item && item.id && !readLetterIds.has(item.id));
      if (unreadIdx >= 0) activeLetterIndex = unreadIdx;
      editingDraft = null;
      editorMode = "edit";
    }
    $("cardModal").classList.remove("hidden");
    switchCardTab(tab, false);
  }

  function openComposeForFriend() {
    const cur = getActiveLetter();
    editorMode = "gift";
    editingDraft = {
      theme: cur.theme || "pine",
      emblem: cur.emblem ?? "pine",
      align: "center",
      title: "Merry Christmas",
      to: "",
      body: "",
      footerNote: "Merry Christmas · 2026",
      date: cur.date || "2026.12.25",
      from: "",
      backNote: ""
    };
    switchCardTab("design", false);
    audio.playSkyChime();
    setTimeout(() => { if ($("edTo")) $("edTo").focus(); }, 120);
  }

  function openBroadcastComposer() {
    const cur = getActiveLetter();
    const now = new Date();
    const dateStr = `${now.getFullYear()}.${String(now.getMonth() + 1).padStart(2, "0")}.${String(now.getDate()).padStart(2, "0")}`;
    editorMode = "broadcast";
    editingDraft = {
      theme: cur.theme || "pine",
      emblem: cur.emblem ?? "pine",
      align: "center",
      title: "Merry Christmas",
      to: "To You",
      body: "",
      footerNote: "Merry Christmas · 2026",
      date: dateStr,
      from: (window.CHRISTMAS_CONFIG.card && window.CHRISTMAS_CONFIG.card.from) || "From 水中居士",
      backNote: ""
    };
    openCardModal("design");
    audio.playSkyChime();
    setTimeout(() => { if ($("edBody")) $("edBody").focus(); }, 120);
  }

  function cancelCardDesign() {
    editingDraft = null;
    editorMode = "edit";
    switchCardTab("view", false);
  }

  function toggleViewCardFlip() {
    if (!$("xmasCard3d")) return;
    $("xmasCard3d").classList.toggle("flipped");
    audio.playSkyChime();
  }

  function setEditorCardFlipped(flipped) {
    if (!$("xmasCardEditor3d")) return;
    if ($("editorBackDateLabel") && $("edDate")) {
      $("editorBackDateLabel").textContent = $("edDate").value.trim() || "2026.12.25";
    }
    $("xmasCardEditor3d").classList.toggle("flipped", Boolean(flipped));
    audio.playSkyChime();
    if (flipped && $("edBackNote")) {
      setTimeout(() => $("edBackNote").focus(), 320);
    }
  }

  $("openCardBtn").addEventListener("click", () => openCardModal("view"));
  if ($("letterInvitePill")) {
    $("letterInvitePill").addEventListener("click", () => openCardModal("view"));
  }
  if ($("flipViewCardBtn")) {
    $("flipViewCardBtn").addEventListener("click", (e) => { e.stopPropagation(); toggleViewCardFlip(); });
  }
  if ($("flipViewBackBtn")) {
    $("flipViewBackBtn").addEventListener("click", (e) => { e.stopPropagation(); toggleViewCardFlip(); });
  }
  if ($("editBackDirectBtn")) {
    $("editBackDirectBtn").addEventListener("click", (e) => {
      e.stopPropagation();
      editorMode = "edit";
      editingDraft = deepClone(getActiveLetter());
      switchCardTab("design", true);
      setTimeout(() => { if ($("edBackNote")) $("edBackNote").focus(); }, 220);
    });
  }
  if ($("closeCardBackBtn")) {
    $("closeCardBackBtn").addEventListener("click", (e) => {
      e.stopPropagation();
      editingDraft = null;
      editorMode = "edit";
      if ($("xmasCard3d")) $("xmasCard3d").classList.remove("flipped");
      $("cardModal").classList.add("hidden");
    });
  }
  if ($("flipEditorCardBtn")) {
    $("flipEditorCardBtn").addEventListener("click", (e) => { e.stopPropagation(); setEditorCardFlipped(true); });
  }
  if ($("flipEditorFrontBtn")) {
    $("flipEditorFrontBtn").addEventListener("click", (e) => { e.stopPropagation(); setEditorCardFlipped(false); });
  }
  if ($("closeDesignBackBtn")) {
    $("closeDesignBackBtn").addEventListener("click", (e) => { e.stopPropagation(); cancelCardDesign(); });
  }
  if ($("edBackNote")) {
    $("edBackNote").addEventListener("input", () => {
      if ($("editorBackDot")) $("editorBackDot").classList.toggle("hidden", !$("edBackNote").value.trim());
    });
  }
  if ($("prevLetterBtn")) {
    $("prevLetterBtn").addEventListener("click", (e) => { e.stopPropagation(); stepActiveLetter(-1); });
  }
  if ($("nextLetterBtn")) {
    $("nextLetterBtn").addEventListener("click", (e) => { e.stopPropagation(); stepActiveLetter(1); });
  }
  if ($("quickBroadcastBtn")) {
    $("quickBroadcastBtn").addEventListener("click", (e) => { e.stopPropagation(); if (isAdmin) openBroadcastComposer(); });
  }
  if ($("deleteMailboxLetterBtn")) {
    $("deleteMailboxLetterBtn").addEventListener("click", async (e) => {
      e.stopPropagation();
      const cur = getActiveLetter();
      if (!isAdmin || !cur || cur.isGift || mailboxLetters.length <= 1) return;
      await deleteLetterFromMailbox(cur.id);
    });
  }

  // 手机端左右轻滑切换信箱里的多封信，轻点卡面可 3D 翻看背面
  let letterSwipeStartX = 0;
  let letterSwiped = false;
  if ($("xmasCard3d")) {
    $("xmasCard3d").addEventListener("touchstart", (e) => {
      letterSwipeStartX = e.touches[0].clientX;
      letterSwiped = false;
    }, { passive: true });
    $("xmasCard3d").addEventListener("touchend", (e) => {
      const dx = e.changedTouches[0].clientX - letterSwipeStartX;
      if (Math.abs(dx) > 52 && getDisplayLetters().length > 1) {
        letterSwiped = true;
        stepActiveLetter(dx < 0 ? 1 : -1);
      }
    });
    $("xmasCard3d").addEventListener("click", (e) => {
      if (letterSwiped || e.target.closest("button")) return;
      toggleViewCardFlip();
    });
  }

  document.addEventListener("keydown", (e) => {
    if ($("cardModal").classList.contains("hidden") || !$("cardDesignPane").classList.contains("hidden")) return;
    if (e.key === "ArrowLeft" && getDisplayLetters().length > 1) stepActiveLetter(-1);
    else if (e.key === "ArrowRight" && getDisplayLetters().length > 1) stepActiveLetter(1);
    else if (e.key === "Escape") $("cardModal").classList.add("hidden");
  });

  $("openDesignerQuickBtn").addEventListener("click", () => {
    editorMode = "edit";
    editingDraft = deepClone(getActiveLetter());
    switchCardTab("design");
  });
  if ($("writeNewLetterBtn")) {
    $("writeNewLetterBtn").addEventListener("click", () => openComposeForFriend());
  }
  $("closeDesignBtn").addEventListener("click", () => cancelCardDesign());
  $("closeCardBtn").addEventListener("click", () => {
    editingDraft = null;
    editorMode = "edit";
    $("cardModal").classList.add("hidden");
  });
  $("cardModal").addEventListener("click", (e) => {
    if (e.target === $("cardModal")) {
      editingDraft = null;
      editorMode = "edit";
      $("cardModal").classList.add("hidden");
    }
  });

  // 5 颗发光玻璃球实时换液态玻璃色调
  document.querySelectorAll("#liveThemeOrbDock .glass-orb").forEach(btn => {
    btn.addEventListener("click", () => {
      if (!editingDraft) editingDraft = deepClone(getActiveLetter());
      editingDraft.theme = btn.dataset.theme;
      syncEditorGlassVisual();
      audio.playSkyChime();
    });
  });

  function cycleCardEmblem() {
    if (!editingDraft) editingDraft = deepClone(getActiveLetter());
    const cur = EMBLEM_ORDER.indexOf(editingDraft.emblem || "pine");
    editingDraft.emblem = EMBLEM_ORDER[(cur + 1) % EMBLEM_ORDER.length];
    syncEditorGlassVisual();
    audio.playSkyChime();
  }

  $("cycleEmblemBtn").addEventListener("click", cycleCardEmblem);
  $("editorEmblemBox").addEventListener("click", cycleCardEmblem);

  $("toggleAlignBtn").addEventListener("click", () => {
    if (!editingDraft) editingDraft = deepClone(getActiveLetter());
    editingDraft.align = (editingDraft.align || "center") === "center" ? "left" : "center";
    syncEditorGlassVisual();
    audio.playSkyChime();
  });

  function readDesignerDraft() {
    const base = editingDraft || deepClone(getActiveLetter());
    return {
      ...base,
      to: $("edTo").value.trim() || "To You",
      from: $("edFrom").value.trim(),
      title: $("edTitle").value.trim() || "Merry Christmas",
      date: $("edDate").value.trim() || "2026.12.25",
      body: $("edBody").value.trim(),
      footerNote: $("edFooterNote").value.trim(),
      backNote: $("edBackNote") ? $("edBackNote").value.trim().slice(0, 240) : (base.backNote || "")
    };
  }

  function applyLocalDraftToView(draft) {
    const updated = { ...draft, id: draft.id || `draft_${Date.now()}` };
    if (editorMode === "gift") {
      giftLetter = { ...updated, isGift: true };
      activeLetterIndex = 0;
    } else if (giftLetter && activeLetterIndex === 0) {
      giftLetter = { ...updated, isGift: true };
    } else {
      const idx = giftLetter ? activeLetterIndex - 1 : activeLetterIndex;
      if (mailboxLetters[idx]) mailboxLetters[idx] = updated;
      else mailboxLetters = [updated];
    }
    config.card = updated;
    editingDraft = null;
    editorMode = "edit";
  }

  async function mutateGitHubMailbox(mutator, commitMessage) {
    const repo = config.mailboxRepo;
    const branch = config.mailboxBranch || "main";
    const filePath = config.mailboxPath || "mailbox.json";
    if (!repo || !ghToken) throw new Error("NO_TOKEN");

    const apiUrl = `https://api.github.com/repos/${repo}/contents/${filePath}`;
    for (let attempt = 0; attempt < 2; attempt++) {
      let sha = undefined;
      let box = { version: 1, letters: mailboxLetters.length ? deepClone(mailboxLetters) : [getDefaultFallbackLetter()] };
      const getResp = await fetch(`${apiUrl}?ref=${encodeURIComponent(branch)}&t=${Date.now()}`, {
        headers: { "Authorization": `token ${ghToken}`, "Accept": "application/vnd.github+json" },
        cache: "no-store"
      });
      if (getResp.status === 401 || getResp.status === 403) {
        throw new Error("AUTH_FAILED");
      }
      if (getResp.ok) {
        const meta = await getResp.json();
        sha = meta.sha;
        try {
          const parsed = JSON.parse(base64ToUtf8(meta.content || ""));
          if (parsed && Array.isArray(parsed.letters)) box = parsed;
        } catch (_) {}
      }

      box.letters = mutator(Array.isArray(box.letters) ? box.letters : []);
      const contentB64 = utf8ToBase64(JSON.stringify(box, null, 2) + "\n");
      const putResp = await fetch(apiUrl, {
        method: "PUT",
        headers: {
          "Authorization": `token ${ghToken}`,
          "Accept": "application/vnd.github+json",
          "Content-Type": "application/json"
        },
        body: JSON.stringify({ message: commitMessage, content: contentB64, branch, ...(sha ? { sha } : {}) })
      });
      if (putResp.status === 409 && attempt === 0) continue;
      if (putResp.status === 401 || putResp.status === 403) throw new Error("AUTH_FAILED");
      if (!putResp.ok) throw new Error(`HTTP_${putResp.status}`);
      return box.letters;
    }
    throw new Error("CONFLICT");
  }

  async function publishLetterToMailbox(draft) {
    const newLetter = {
      id: `mail_${Date.now().toString(36)}`,
      theme: draft.theme || "pine",
      emblem: draft.emblem ?? "pine",
      align: draft.align || "center",
      title: draft.title || "Merry Christmas",
      to: draft.to || "To You",
      body: draft.body || "",
      footerNote: draft.footerNote || "",
      date: draft.date || "2026.12.25",
      from: draft.from || "",
      backNote: String(draft.backNote || "").trim().slice(0, 240),
      createdAt: Date.now()
    };

    const isLocalHost = ["localhost", "127.0.0.1"].includes(location.hostname);
    if (ghToken) {
      showCameraToast("✦ 正在寄出新信…");
      try {
        const nextLetters = await mutateGitHubMailbox(
          (list) => [newLetter, ...list.filter(x => x.id !== newLetter.id)].slice(0, 50),
          `Add new letter: ${newLetter.id}`
        );
        mailboxLetters = nextLetters;
        giftLetter = null;
        activeLetterIndex = 0;
        markLetterRead(newLetter.id);
        editingDraft = null;
        editorMode = "edit";
        switchCardTab("view");
        audio.playSparkle();
        showCameraToast("✦ 新信已寄出，约 20 秒全网所有人都将收到");
        return true;
      } catch (err) {
        if (err && err.message === "AUTH_FAILED") {
          showCameraToast("GitHub Token 无效或缺少 Contents 写权限");
          if (settingsPopover) settingsPopover.classList.remove("hidden");
          if ($("ghTokenBox")) $("ghTokenBox").classList.remove("hidden");
        } else {
          showCameraToast("寄出失败，请检查网络或 Token 后重试");
        }
        return false;
      }
    }

    if (isLocalHost) {
      try {
        const resp = await fetch("/api/mailbox", {
          method: "POST",
          headers: { "Content-Type": "application/json", "X-Admin-Pass": adminPass || FALLBACK_ADMIN_PASS },
          body: JSON.stringify({ letter: newLetter })
        });
        const data = await resp.json();
        if (resp.ok && data && data.ok && Array.isArray(data.letters)) {
          mailboxLetters = data.letters;
          giftLetter = null;
          activeLetterIndex = 0;
          markLetterRead(newLetter.id);
          editingDraft = null;
          editorMode = "edit";
          switchCardTab("view");
          audio.playSparkle();
          showCameraToast("✦ 新信已存入本地星光信箱");
          return true;
        }
      } catch (_) {}
    }

    showCameraToast("请先在右上角设置里点 🔑 粘贴一次 GitHub Token");
    if (settingsPopover) {
      settingsPopover.classList.remove("hidden");
      if (settingsBtn) settingsBtn.classList.add("active");
    }
    if ($("ghTokenBox")) $("ghTokenBox").classList.remove("hidden");
    return false;
  }

  async function deleteLetterFromMailbox(letterId) {
    const isLocalHost = ["localhost", "127.0.0.1"].includes(location.hostname);
    if (ghToken) {
      showCameraToast("正在撤回…");
      try {
        const nextLetters = await mutateGitHubMailbox(
          (list) => list.length > 1 ? list.filter(x => x.id !== letterId) : list,
          `Remove letter: ${letterId}`
        );
        mailboxLetters = nextLetters;
        activeLetterIndex = 0;
        renderCardPreview();
        audio.playSkyChime();
        showCameraToast("已撤回该封信件");
        return;
      } catch (_) {
        showCameraToast("撤回失败，请检查 Token 权限");
        return;
      }
    }
    if (isLocalHost) {
      try {
        const resp = await fetch(`/api/mailbox?id=${encodeURIComponent(letterId)}`, {
          method: "DELETE",
          headers: { "X-Admin-Pass": adminPass || FALLBACK_ADMIN_PASS }
        });
        const data = await resp.json();
        if (resp.ok && data && data.ok && Array.isArray(data.letters)) {
          mailboxLetters = data.letters;
          activeLetterIndex = 0;
          renderCardPreview();
          audio.playSkyChime();
          showCameraToast("已撤回该封信件");
          return;
        }
      } catch (_) {}
    }
    showCameraToast("请先在设置里配置 GitHub Token");
  }

  function renderCardToDataUrl(card, mode = "poster") {
    const isSquare = mode === "square";
    const c = isSquare ? document.createElement("canvas") : $("keepsakeCanvas");
    if (isSquare) {
      c.width = 720;
      c.height = 720;
    }
    const ctx = c.getContext("2d");
    const W = c.width;
    const H = c.height;

    const styles = {
      frost:     { bg1: "#10203b", bg2: "#081020", glass: "rgba(255,255,255,0.14)", text: "#fffdf8", accent: "#f8dc96", muted: "rgba(255,252,244,0.76)", line: "rgba(255,255,255,0.36)" },
      pine:      { bg1: "#112e25", bg2: "#071712", glass: "rgba(32,114,88,0.30)",   text: "#f8f5ec", accent: "#f5d68c", muted: "rgba(248,245,236,0.74)", line: "rgba(245,214,140,0.40)" },
      obsidian:  { bg1: "#151c30", bg2: "#070a14", glass: "rgba(32,42,66,0.46)",    text: "#f8f6f0", accent: "#9fd8ff", muted: "rgba(240,244,252,0.72)", line: "rgba(180,214,255,0.36)" },
      champagne: { bg1: "#322214", bg2: "#140d07", glass: "rgba(176,132,76,0.30)",  text: "#fffaf0", accent: "#ffe29e", muted: "rgba(255,246,226,0.76)", line: "rgba(255,226,158,0.40)" },
      velvet:    { bg1: "#3a121f", bg2: "#19070d", glass: "rgba(138,32,58,0.34)",   text: "#fff9f0", accent: "#f8d892", muted: "rgba(255,249,240,0.76)", line: "rgba(248,216,146,0.40)" }
    };
    const st = styles[card.theme] || styles.frost;

    const grad = ctx.createLinearGradient(0, 0, W, H);
    grad.addColorStop(0, st.bg1);
    grad.addColorStop(1, st.bg2);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);

    const orb1 = ctx.createRadialGradient(W * 0.24, H * 0.20, 8, W * 0.24, H * 0.20, W * 0.36);
    orb1.addColorStop(0, "rgba(248, 218, 145, 0.24)");
    orb1.addColorStop(1, "rgba(248, 218, 145, 0)");
    ctx.fillStyle = orb1;
    ctx.fillRect(0, 0, W, H);

    const orb2 = ctx.createRadialGradient(W * 0.78, H * 0.78, 8, W * 0.78, H * 0.78, W * 0.40);
    orb2.addColorStop(0, "rgba(120, 200, 255, 0.18)");
    orb2.addColorStop(1, "rgba(120, 200, 255, 0)");
    ctx.fillStyle = orb2;
    ctx.fillRect(0, 0, W, H);

    const padX = isSquare ? 36 : 64;
    const padY = isSquare ? 36 : 72;
    const rad = isSquare ? 32 : 48;
    ctx.fillStyle = st.glass;
    ctx.beginPath();
    ctx.roundRect(padX, padY, W - padX * 2, H - padY * 2, rad);
    ctx.fill();
    ctx.strokeStyle = st.line;
    ctx.lineWidth = isSquare ? 2.2 : 2.5;
    ctx.stroke();

    const emblemChar = card.emblem === "none" ? "" : (card.emblem === "star" ? "✶" : (card.emblem === "snowflake" ? "❄" : "✦"));
    ctx.textAlign = "center";
    ctx.fillStyle = st.accent;

    if (isSquare) {
      ctx.font = "30px Georgia, serif";
      if (emblemChar) ctx.fillText(emblemChar, W / 2, 108);

      ctx.fillStyle = st.text;
      ctx.font = '500 38px "Noto Serif SC", Georgia, serif';
      ctx.fillText((card.title || "Merry Christmas").slice(0, 24), W / 2, 168);

      ctx.strokeStyle = st.line;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(W * 0.26, 204); ctx.lineTo(W * 0.45, 204);
      ctx.moveTo(W * 0.55, 204); ctx.lineTo(W * 0.74, 204);
      ctx.stroke();
      ctx.fillStyle = st.accent;
      ctx.font = "16px serif";
      ctx.fillText("❄", W / 2, 210);

      const isCenter = (card.align || "center") === "center";
      ctx.textAlign = isCenter ? "center" : "left";
      const textX = isCenter ? W / 2 : 92;

      ctx.fillStyle = st.accent;
      ctx.font = '400 22px "Noto Serif SC", Georgia, serif';
      ctx.fillText(card.to || "", textX, 260);

      ctx.fillStyle = st.text;
      ctx.font = '400 23px "Noto Serif SC", Georgia, serif';
      const maxW = W - 184;
      let curY = 312;
      const bodyMaxY = 532;
      (card.body || "").split(/\n+/).forEach(para => {
        if (!para.trim() || curY > bodyMaxY) return;
        curY = drawWrapped(ctx, para.trim(), textX, curY, maxW, 38, bodyMaxY);
        curY += 14;
      });

      if (card.footerNote) {
        ctx.strokeStyle = st.line;
        ctx.beginPath();
        ctx.moveTo(92, H - 144); ctx.lineTo(W - 92, H - 144);
        ctx.stroke();
        ctx.textAlign = "center";
        ctx.fillStyle = st.accent;
        ctx.font = '400 19px "Noto Serif SC", Georgia, serif';
        ctx.fillText(card.footerNote.slice(0, 32), W / 2, H - 108);
      }

      ctx.fillStyle = st.muted;
      ctx.font = '400 18px "Noto Serif SC", Georgia, serif';
      ctx.textAlign = "left";
      ctx.fillText(card.date || "", 92, H - 64);
      ctx.textAlign = "right";
      ctx.fillText(card.from || "", W - 92, H - 64);
      return c.toDataURL("image/jpeg", 0.90);
    }

    ctx.font = "44px Georgia, serif";
    if (emblemChar) ctx.fillText(emblemChar, W / 2, 196);

    ctx.fillStyle = st.text;
    ctx.font = '500 60px "Noto Serif SC", Georgia, serif';
    ctx.fillText(card.title || "Merry Christmas", W / 2, 294);

    ctx.strokeStyle = st.line;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(W * 0.28, 354); ctx.lineTo(W * 0.46, 354);
    ctx.moveTo(W * 0.54, 354); ctx.lineTo(W * 0.72, 354);
    ctx.stroke();
    ctx.fillStyle = st.accent;
    ctx.font = "22px serif";
    ctx.fillText("❄", W / 2, 362);

    const isCenter = (card.align || "center") === "center";
    ctx.textAlign = isCenter ? "center" : "left";
    const textX = isCenter ? W / 2 : 148;

    ctx.fillStyle = st.accent;
    ctx.font = '400 30px "Noto Serif SC", Georgia, serif';
    ctx.fillText(card.to || "", textX, 444);

    ctx.fillStyle = st.text;
    ctx.font = '400 32px "Noto Serif SC", Georgia, serif';
    const maxW = W - 296;
    let curY = 524;
    (card.body || "").split(/\n+/).forEach(para => {
      if (!para.trim()) return;
      curY = drawWrapped(ctx, para.trim(), textX, curY, maxW, 56);
      curY += 28;
    });

    if (card.footerNote) {
      ctx.strokeStyle = st.line;
      ctx.beginPath();
      ctx.moveTo(148, H - 285); ctx.lineTo(W - 148, H - 285);
      ctx.stroke();
      ctx.textAlign = "center";
      ctx.fillStyle = st.accent;
      ctx.font = '400 26px "Noto Serif SC", Georgia, serif';
      ctx.fillText(card.footerNote, W / 2, H - 224);
    }

    ctx.fillStyle = st.muted;
    ctx.font = '400 25px "Noto Serif SC", Georgia, serif';
    ctx.textAlign = "left";
    ctx.fillText(card.date || "", 148, H - 134);
    ctx.textAlign = "right";
    ctx.fillText(card.from || "", W - 148, H - 134);
    return c.toDataURL("image/png");
  }

  function hangCurrentCardOnTree(fromEditor = false) {
    const card = fromEditor ? readDesignerDraft() : getActiveLetter();
    if (fromEditor) {
      applyLocalDraftToView(card);
    }
    const sig = `${card.theme}|${card.emblem}|${card.title}|${card.to}|${card.body}|${card.footerNote}|${card.from}|${card.date}|${card.backNote || ""}`;
    const imgUrl = renderCardToDataUrl(card, "square");

    // 挂树卡片的背面文字完全独立于正面，直接显示用户亲手写的背面悄悄话！
    const customBack = String(card.backNote || "").trim().slice(0, 240);
    const caption = (card.title || card.to || "Merry Christmas").slice(0, 24);
    const existing = userPhotos.find(p => p.cardSig && p.cardSig === sig);
    let targetId;
    if (existing) {
      existing.imageUrl = imgUrl;
      existing.caption = caption;
      existing.backNote = customBack;
      existing.date = card.date || "2026.12.25";
      targetId = existing.id;
    } else {
      targetId = `card_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      userPhotos.push({
        id: targetId,
        isCard: true,
        cardSig: sig,
        imageUrl: imgUrl,
        caption,
        backNote: customBack,
        date: card.date || "2026.12.25"
      });
    }

    saveUserPhotos();
    refreshScenePhotos();
    $("cardModal").classList.add("hidden");
    switchCardTab("view");
    if (!scene.mode.startsWith("tree")) scene.setMode("tree");
    scene.animateNewestPhotos([targetId]);
    audio.playSparkle();
    showCameraToast("🎄 卡片已挂上圣诞树");
  }

  $("applyCardDesignBtn").addEventListener("click", () => {
    const draft = readDesignerDraft();
    applyLocalDraftToView(draft);
    switchCardTab("view");
    audio.playSparkle();
  });

  if ($("hangCardOnTreeBtn")) {
    $("hangCardOnTreeBtn").addEventListener("click", () => hangCurrentCardOnTree(false));
  }
  if ($("saveAndHangCardBtn")) {
    $("saveAndHangCardBtn").addEventListener("click", () => hangCurrentCardOnTree(true));
  }

  async function copyTextReliably(text) {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
      try {
        await navigator.clipboard.writeText(text);
        return true;
      } catch (_) {}
    }
    try {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.setAttribute("readonly", "");
      ta.style.position = "fixed";
      ta.style.top = "-9999px";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      ta.setSelectionRange(0, text.length);
      const ok = document.execCommand("copy");
      document.body.removeChild(ta);
      return Boolean(ok);
    } catch (_) {
      return false;
    }
  }

  async function copyPersonalizedGiftLink(triggerBtn = null) {
    const inEditor = !$("cardDesignPane").classList.contains("hidden");
    let cardForShare = getActiveLetter();
    if (inEditor) {
      const bodyVal = $("edBody").value.trim();
      const toVal = $("edTo").value.trim();
      if (!bodyVal && !toVal) {
        $("edBody").focus();
        showCameraToast("先写几句祝福再继续吧 ✦");
        return;
      }
      const draft = readDesignerDraft();
      if (editorMode === "broadcast" && isAdmin) {
        await publishLetterToMailbox(draft);
        return;
      }
      applyLocalDraftToView(draft);
      cardForShare = getActiveLetter();
      switchCardTab("view");
    }
    const cleanCard = {
      theme: cardForShare.theme || "pine",
      emblem: cardForShare.emblem ?? "pine",
      align: cardForShare.align || "center",
      title: cardForShare.title || "Merry Christmas",
      to: cardForShare.to || "To You",
      body: cardForShare.body || "",
      footerNote: cardForShare.footerNote || "",
      date: cardForShare.date || "2026.12.25",
      from: cardForShare.from || "",
      backNote: String(cardForShare.backNote || "").trim().slice(0, 240)
    };
    const payload = {
      defaultTrackId: audio.currentTrackId === "custom-local" ? config.defaultTrackId : audio.currentTrackId,
      card: cleanCard
    };
    const encoded = encodeURIComponent(utf8ToBase64(JSON.stringify(payload)));
    const shareUrl = `${location.origin}${location.pathname}#gift=${encoded}`;
    const copied = await copyTextReliably(shareUrl);
    if (copied) {
      audio.playSparkle();
      const flashBtn = inEditor ? $("shareCardLinkBtn") : triggerBtn;
      if (flashBtn) {
        flashBtn.classList.add("copied-ok");
        setTimeout(() => flashBtn.classList.remove("copied-ok"), 1600);
      }
      showCameraToast("🔗 专属链接已复制，发给朋友打开就是这封信");
    } else {
      prompt("复制链接发给朋友：", shareUrl);
    }
  }

  if ($("shareCardLinkBtn")) {
    $("shareCardLinkBtn").addEventListener("click", (e) => copyPersonalizedGiftLink(e.currentTarget));
  }
  $("copyShareUrlBtn").addEventListener("click", (e) => copyPersonalizedGiftLink(e.currentTarget));

  $("saveCardImgBtn").addEventListener("click", () => {
    const a = document.createElement("a");
    a.download = "Merry-Christmas-Card-2026.png";
    a.href = renderCardToDataUrl(getActiveLetter(), "poster");
    a.click();
    audio.playSparkle();
  });

  function drawWrapped(ctx, text, x, y, maxWidth, lineHeight, maxY = Infinity) {
    let line = "";
    for (let i = 0; i < text.length; i++) {
      const test = line + text[i];
      if (ctx.measureText(test).width > maxWidth && line.length > 0) {
        if (y > maxY) return y;
        ctx.fillText(line, x, y);
        line = text[i];
        y += lineHeight;
      } else {
        line = test;
      }
    }
    if (line && y <= maxY) {
      ctx.fillText(line, x, y);
      y += lineHeight;
    }
    return y;
  }

  function escapeHtml(str) {
    return String(str).replace(/[&<>"']/g, s => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
    }[s]));
  }

  // 切到后台标签页或关闭页面时立刻释放硬件摄像头，彻底杜绝多开「星光圣诞树」标签页抢占摄像头导致连不上！
  document.addEventListener("visibilitychange", async () => {
    if (document.hidden) {
      if (gestureCtrl.active) {
        resumeGestureOnVisible = true;
        gestureCtrl.stop();
        scene.setCameraActive(false);
      }
      if (selfieStream) {
        resumeSelfieOnVisible = true;
        stopSelfieCamera();
      }
    } else {
      if (resumeSelfieOnVisible && !$("uploadModal").classList.contains("hidden")) {
        resumeSelfieOnVisible = false;
        await sleepMs(340);
        if (!document.hidden && !$("uploadModal").classList.contains("hidden")) {
          startLiveSelfie(true);
        }
      } else if (resumeGestureOnVisible && $("uploadModal").classList.contains("hidden")) {
        resumeGestureOnVisible = false;
        await sleepMs(340);
        if (!document.hidden && !gestureHud.classList.contains("hidden")) {
          scene.setCameraActive(true);
          const ok = await gestureCtrl.start();
          if (!ok) {
            scene.setCameraActive(false);
            gestureHud.classList.add("hidden");
            gestureBtn.classList.remove("active");
          }
        }
      }
    }
  });

  const releaseAllCamerasOnExit = () => {
    gestureCtrl.stop();
    stopSelfieCamera();
  };
  window.addEventListener("pagehide", releaseAllCamerasOnExit);
  window.addEventListener("beforeunload", releaseAllCamerasOnExit);

  $("siteTitleText").textContent = config.siteTitle;
  applyGestureSpeed(gestureSpeed, false);
  refreshScenePhotos();
  renderCardPreview();
  syncMusicUI();
  syncAdminUI();

  // 启动共享圣诞树同步，并每 15 秒静默拉取朋友最新打卡照片！
  if (!IS_SOLO_MODE) {
    syncSharedTree(false);
    setInterval(() => {
      const anyOpen = !$("uploadModal").classList.contains("hidden") ||
        !$("cardModal").classList.contains("hidden") ||
        !$("photoModal").classList.contains("hidden");
      if (!document.hidden && !anyOpen && cloudEnabled) {
        syncSharedTree(true);
      }
    }, 15000);
  }

  window.addEventListener("hashchange", () => {
    giftLetter = parseGiftHashLetter();
    if (giftLetter) activeLetterIndex = 0;
    renderCardPreview();
    showLetterInvite(250);
  });
  loadMailbox(false);

  if (new URLSearchParams(location.search).get("edit") === "1") {
    setTimeout(() => openCardModal("design"), 420);
  }
})();
