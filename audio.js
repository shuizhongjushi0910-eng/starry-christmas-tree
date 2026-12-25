/**
 * 多曲目圣诞音频引擎
 * - 支持在 config.js 中直接指定 ./music/snowman.mp3 作为默认背景音乐
 * - 支持网页内导入本地 Snowman (MP3/M4A/WAV)，并自动持久化到 IndexedDB（刷新不丢失）
 * - 内置默认 6/8 暖冬雪人风柔和电钢 + 4 首经典圣诞纯音乐，零外部依赖随时可播
 */
(function () {
  const N = {
    C3: 130.81, D3: 146.83, E3: 164.81, F3: 174.61, G3: 196.0, A3: 220.0, B3: 246.94,
    C4: 261.63, D4: 293.66, E4: 329.63, F4: 349.23, G4: 392.0, A4: 440.0, B4: 493.88,
    C5: 523.25, D5: 587.33, E5: 659.25, F5: 698.46, Fs5: 739.99, G5: 783.99, A5: 880.0, B5: 987.77,
    C6: 1046.5, D6: 1174.66
  };

  // 原创 6/8 拍温暖冬夜雪人摇篮风柔和电钢 + 经典公版圣诞纯音乐
  const TRACKS = [
    {
      id: "christmas-classic",
      name: "经典圣诞 · 八音盒协奏",
      subtitle: "We Wish You a Merry Christmas & Jingle Bells",
      voice: "celesta",
      notes: [
        // 1. We Wish You a Merry Christmas（完整温暖和弦伴奏）
        [N.D5, 0.42, N.G3, N.B4], [N.G5, 0.42, N.G3, N.B4], [N.G5, 0.21], [N.A5, 0.21], [N.G5, 0.21], [N.Fs5, 0.21],
        [N.E5, 0.42, N.C4, N.G4], [N.E5, 0.42], [N.E5, 0.42, N.C4],
        [N.A5, 0.42, N.A3, N.E4], [N.A5, 0.21], [N.B5, 0.21], [N.A5, 0.21], [N.G5, 0.21],
        [N.Fs5, 0.42, N.D4, N.A4], [N.D5, 0.42], [N.D5, 0.42, N.D4],
        [N.B5, 0.42, N.G3, N.D4], [N.B5, 0.21], [N.C6, 0.21], [N.B5, 0.21], [N.A5, 0.21],
        [N.G5, 0.42, N.E4, N.B4], [N.E5, 0.42], [N.D5, 0.21], [N.D5, 0.21],
        [N.E5, 0.42, N.C4, N.G4], [N.A5, 0.42, N.D4, N.Fs5], [N.Fs5, 0.42, N.D4], [N.G5, 0.96, N.G3, N.B4],
        [0, 0.36],
        // 副歌 Good tidings we bring...
        [N.D5, 0.42, N.G3], [N.G5, 0.42, N.B4], [N.G5, 0.42], [N.G5, 0.42], [N.Fs5, 0.84, N.D4, N.A4],
        [N.Fs5, 0.42, N.D4], [N.G5, 0.42, N.E4], [N.Fs5, 0.42, N.D4], [N.E5, 0.42, N.C4], [N.D5, 0.84, N.G3, N.B4],
        [N.A5, 0.42, N.D4], [N.B5, 0.42, N.G4], [N.A5, 0.42, N.D4], [N.G5, 0.42, N.B4],
        [N.D6, 0.42, N.G3, N.B4], [N.D5, 0.42], [N.D5, 0.21], [N.D5, 0.21],
        [N.E5, 0.42, N.C4, N.G4], [N.A5, 0.42, N.D4], [N.Fs5, 0.42, N.D4], [N.G5, 1.05, N.G3, N.B4],
        [0, 0.48],
        // 2. 丝滑衔接到 Jingle Bells 轻快八音盒段
        [N.E5, 0.34, N.C4, N.G4], [N.E5, 0.34], [N.E5, 0.68, N.C4, N.G4],
        [N.E5, 0.34, N.C4, N.G4], [N.E5, 0.34], [N.E5, 0.68, N.C4, N.E4],
        [N.E5, 0.34, N.C4], [N.G5, 0.34], [N.C5, 0.50, N.E4], [N.D5, 0.18],
        [N.E5, 1.12, N.C4, N.G4],
        [N.F5, 0.34, N.F3, N.A4], [N.F5, 0.34], [N.F5, 0.50], [N.F5, 0.18],
        [N.F5, 0.34, N.E4], [N.E5, 0.34, N.C4], [N.E5, 0.34], [N.E5, 0.17], [N.E5, 0.17],
        [N.E5, 0.34, N.D4], [N.D5, 0.34], [N.D5, 0.34], [N.E5, 0.34],
        [N.D5, 0.68, N.G3, N.B4], [N.G5, 0.72, N.G3, N.B4],
        [N.E5, 0.34, N.C4, N.G4], [N.E5, 0.34], [N.E5, 0.68, N.C4, N.G4],
        [N.E5, 0.34, N.C4], [N.E5, 0.34], [N.E5, 0.68, N.E4],
        [N.E5, 0.34, N.C4], [N.G5, 0.34], [N.C5, 0.50, N.E4], [N.D5, 0.18],
        [N.E5, 1.05, N.C4, N.G4],
        [N.F5, 0.34, N.F3, N.A4], [N.F5, 0.34], [N.F5, 0.50], [N.F5, 0.18],
        [N.F5, 0.34, N.C4], [N.E5, 0.34], [N.E5, 0.34], [N.E5, 0.17], [N.E5, 0.17],
        [N.G5, 0.34, N.G3, N.B4], [N.G5, 0.34], [N.F5, 0.34, N.G3], [N.D5, 0.34],
        [N.C5, 1.35, N.C4, N.E4], [0, 0.55]
      ]
    },
    {
      id: "silent-night",
      name: "平安夜 · 柔和钢琴",
      subtitle: "Silent Night · Warm Piano",
      voice: "piano",
      notes: [
        [N.G4, 0.72, N.C3, N.E4], [N.A4, 0.28], [N.G4, 0.50], [N.E4, 1.20, N.C3, N.G3],
        [N.G4, 0.72, N.C3, N.E4], [N.A4, 0.28], [N.G4, 0.50], [N.E4, 1.20, N.C3, N.G3],
        [N.D5, 0.95, N.G3, N.B4], [N.D5, 0.45], [N.B4, 1.20, N.G3, N.D4],
        [N.C5, 0.95, N.C3, N.G4], [N.C5, 0.45], [N.G4, 1.20, N.C3, N.E4],
        [N.A4, 0.95, N.F3, N.C4], [N.A4, 0.45], [N.C5, 0.72], [N.B4, 0.28], [N.A4, 0.50],
        [N.G4, 0.72, N.C3, N.E4], [N.A4, 0.28], [N.G4, 0.50], [N.E4, 1.25, N.C3],
        [N.D5, 0.95, N.G3, N.F4], [N.D5, 0.45], [N.F5, 0.72], [N.D5, 0.28], [N.B4, 0.50],
        [N.C5, 1.25, N.C3, N.E4], [N.E5, 1.25, N.C4],
        [N.C5, 0.60, N.G3], [N.G4, 0.45], [N.E4, 0.55], [N.G4, 0.68, N.G3], [N.F4, 0.30], [N.D4, 0.52],
        [N.C4, 1.80, N.C3, N.G3], [0, 0.55]
      ]
    },
    {
      id: "jingle-lofi",
      name: "铃儿响叮当 · 轻快八音盒",
      subtitle: "Jingle Bells · Music Box",
      voice: "celesta",
      notes: [
        [N.E5, 0.36, N.C4], [N.E5, 0.36], [N.E5, 0.72, N.G4],
        [N.E5, 0.36, N.C4], [N.E5, 0.36], [N.E5, 0.72, N.E4],
        [N.E5, 0.36, N.C4], [N.G5, 0.36], [N.C5, 0.54, N.E4], [N.D5, 0.22],
        [N.E5, 1.20, N.C4, N.G4],
        [N.F5, 0.36, N.F4], [N.F5, 0.36], [N.F5, 0.54], [N.F5, 0.22],
        [N.F5, 0.36, N.E4], [N.E5, 0.36], [N.E5, 0.36], [N.E5, 0.22], [N.E5, 0.22],
        [N.E5, 0.36, N.D4], [N.D5, 0.36], [N.D5, 0.36], [N.E5, 0.36],
        [N.D5, 0.72, N.G4], [N.G5, 0.85, N.B4], [0, 0.45]
      ]
    },
    {
      id: "winter-nocturne",
      name: "冬夜星光 · 竖琴夜曲",
      subtitle: "Winter Starlight · Ambient Harp",
      voice: "harp",
      notes: [
        [N.C5, 0.55, N.C3], [N.G5, 0.55], [N.B5, 0.55, N.E4], [N.G5, 0.55],
        [N.A5, 0.65, N.A3], [N.E5, 0.55], [N.C5, 0.85, N.E4],
        [N.F5, 0.55, N.F3], [N.A5, 0.55], [N.C6, 0.65, N.A4], [N.G5, 0.55],
        [N.E5, 0.65, N.G3], [N.D5, 0.55], [N.B4, 0.90, N.D4],
        [N.E5, 0.55, N.C3], [N.G5, 0.55], [N.D6, 0.75, N.G4], [N.C6, 0.65],
        [N.G5, 1.35, N.C3, N.E4], [0, 0.6]
      ]
    }
  ];

  // IndexedDB 轻量持久化用户导入的 Snowman 音频，刷新后依然保留！
  const DB_NAME = "NoelSnowmanAudioDB";
  const STORE_NAME = "bgm";

  function openAudioDB() {
    return new Promise((resolve, reject) => {
      if (!window.indexedDB) return reject(new Error("no idb"));
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        if (!req.result.objectStoreNames.contains(STORE_NAME)) {
          req.result.createObjectStore(STORE_NAME);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  async function saveBlobToDB(name, blob) {
    try {
      const db = await openAudioDB();
      await new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, "readwrite");
        tx.objectStore(STORE_NAME).put({ name, blob }, "customBgm");
        tx.oncomplete = resolve;
        tx.onerror = () => reject(tx.error);
      });
    } catch (_) {}
  }

  async function loadBlobFromDB() {
    try {
      const db = await openAudioDB();
      return await new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, "readonly");
        const req = tx.objectStore(STORE_NAME).get("customBgm");
        req.onsuccess = () => resolve(req.result || null);
        req.onerror = () => reject(req.error);
      });
    } catch (_) {
      return null;
    }
  }

  class ChristmasAudio {
    constructor(options = {}) {
      this.ctx = null;
      this.masterGain = null;
      this.isPlaying = false;
      this.timer = null;
      this.stepIdx = 0;

      this.tracks = TRACKS.slice();
      this.configBgmUrl = (options.customBgmUrl || "").trim();
      this.configBgmTitle = options.customBgmTitle || "Snowman";
      this.configAudioEl = null;

      if (this.configBgmUrl) {
        this.configAudioEl = new Audio(this.configBgmUrl);
        this.configAudioEl.loop = true;
        this.configAudioEl.volume = 0.72;
        this.currentTrackId = "config-bgm";
      } else {
        this.currentTrackId = options.defaultTrackId || TRACKS[0].id;
      }

      // 用户通过网页导入的本地音频（如 Snowman.mp3）
      this.customAudioEl = null;
      this.customTrackName = null;
      this.customObjectUrl = null;
      this.onTracksUpdated = options.onTracksUpdated || (() => {});

      // 异步恢复上次导入并保存的本地 Snowman 音频
      this.restoreSavedLocalAudio();
    }

    async restoreSavedLocalAudio() {
      const saved = await loadBlobFromDB();
      if (!saved || !saved.blob) return;
      this.setCustomBlob(saved.name || "Snowman", saved.blob, false);
      if (!this.configBgmUrl) {
        this.currentTrackId = "custom-local";
      }
      this.onTracksUpdated();
    }

    getTracks() {
      const list = [];
      if (this.configBgmUrl) {
        list.push({
          id: "config-bgm",
          name: `☃️ ${this.configBgmTitle} · 原曲`,
          subtitle: "专属圣诞背景音乐",
          isAudioFile: true
        });
      }
      if (this.customAudioEl && this.customTrackName) {
        list.push({
          id: "custom-local",
          name: `☃️ ${this.customTrackName}`,
          subtitle: "你导入的专属音乐（已自动记住）",
          isAudioFile: true
        });
      }
      this.tracks.forEach(t => {
        list.push({
          id: t.id,
          name: t.name,
          subtitle: t.subtitle,
          isAudioFile: false
        });
      });
      return list;
    }

    getCurrentTrack() {
      return this.getTracks().find(t => t.id === this.currentTrackId) || this.getTracks()[0];
    }

    ensureContext() {
      if (!this.ctx) {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtx) return null;
        this.ctx = new AudioCtx();
        this.masterGain = this.ctx.createGain();
        this.masterGain.gain.value = 0.52;
        this.masterGain.connect(this.ctx.destination);
      }
      if (this.ctx.state === "suspended") {
        this.ctx.resume().catch(() => {});
      }
      return this.ctx;
    }

    playVoiceNote(freq, duration = 0.9, volume = 0.12, voice = "rhodes") {
      const ctx = this.ensureContext();
      if (!ctx || !freq) return;
      const now = ctx.currentTime;

      const osc1 = ctx.createOscillator();
      const osc2 = ctx.createOscillator();
      const gain = ctx.createGain();
      const g2 = ctx.createGain();
      const filter = ctx.createBiquadFilter();

      if (voice === "rhodes") {
        // 复古暖电钢 Rhodes：温润柔滑的圣诞微醺质感
        osc1.type = "sine";
        osc2.type = "triangle";
        osc1.frequency.setValueAtTime(freq, now);
        osc2.frequency.setValueAtTime(freq * 2, now);
        filter.type = "lowpass";
        filter.frequency.setValueAtTime(1450, now);
        filter.frequency.exponentialRampToValueAtTime(480, now + duration * 1.5);
      } else if (voice === "piano") {
        osc1.type = "triangle";
        osc2.type = "sine";
        osc1.frequency.setValueAtTime(freq, now);
        osc2.frequency.setValueAtTime(freq * 2, now);
        filter.type = "lowpass";
        filter.frequency.setValueAtTime(1600, now);
        filter.frequency.exponentialRampToValueAtTime(520, now + duration * 1.4);
      } else if (voice === "harp") {
        osc1.type = "sine";
        osc2.type = "triangle";
        osc1.frequency.setValueAtTime(freq, now);
        osc2.frequency.setValueAtTime(freq * 3, now);
        filter.type = "lowpass";
        filter.frequency.setValueAtTime(2200, now);
      } else {
        osc1.type = "sine";
        osc2.type = "triangle";
        osc1.frequency.setValueAtTime(freq, now);
        osc2.frequency.setValueAtTime(freq * 2, now);
        filter.type = "lowpass";
        filter.frequency.setValueAtTime(2800, now);
      }

      const tail = Math.max(0.75, duration * 1.9);
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(volume, now + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + tail);

      g2.gain.setValueAtTime(0.0001, now);
      g2.gain.exponentialRampToValueAtTime(volume * 0.24, now + 0.012);
      g2.gain.exponentialRampToValueAtTime(0.0001, now + Math.min(0.45, tail * 0.5));

      osc1.connect(filter);
      osc2.connect(g2);
      g2.connect(filter);
      filter.connect(gain);
      gain.connect(this.masterGain);

      osc1.start(now);
      osc2.start(now);
      osc1.stop(now + tail + 0.05);
      osc2.stop(now + Math.min(0.55, tail));
    }

    setCustomBlob(name, blob, autoPlay = true) {
      if (this.customObjectUrl) URL.revokeObjectURL(this.customObjectUrl);
      this.customObjectUrl = URL.createObjectURL(blob);
      if (!this.customAudioEl) {
        this.customAudioEl = new Audio();
        this.customAudioEl.loop = true;
        this.customAudioEl.volume = 0.72;
      }
      this.customAudioEl.src = this.customObjectUrl;
      this.customTrackName = name.slice(0, 22);
      if (autoPlay) {
        this.selectTrack("custom-local", true);
      }
    }

    loadCustomFile(file) {
      const cleanName = file.name.replace(/\.[^.]+$/, "") || "Snowman";
      this.setCustomBlob(cleanName, file, true);
      saveBlobToDB(cleanName, file);
      return cleanName;
    }

    selectTrack(trackId, autoPlay = true) {
      const wasPlaying = this.isPlaying;
      this.stopMusic();
      this.currentTrackId = trackId;
      this.stepIdx = 0;
      if (autoPlay || wasPlaying) {
        this.startMusic();
      }
    }

    toggleMusic() {
      if (this.isPlaying) {
        this.stopMusic();
        return false;
      }
      this.startMusic();
      return true;
    }

    startMusic() {
      if (this.isPlaying) return;

      if (this.currentTrackId === "config-bgm" && this.configAudioEl) {
        this.isPlaying = true;
        this.configAudioEl.play().catch(() => {
          // 若配置路径音频加载失败，自动温柔降级为内置暖冬雪人电钢
          this.isPlaying = false;
          this.currentTrackId = "christmas-classic";
          this.startMusic();
          this.onTracksUpdated();
        });
        return;
      }

      if (this.currentTrackId === "custom-local" && this.customAudioEl) {
        this.isPlaying = true;
        this.customAudioEl.play().catch(() => {
          this.isPlaying = false;
        });
        return;
      }

      if (!this.ensureContext()) return;
      this.isPlaying = true;
      this.scheduleNext();
    }

    stopMusic() {
      this.isPlaying = false;
      if (this.timer) {
        clearTimeout(this.timer);
        this.timer = null;
      }
      if (this.configAudioEl && !this.configAudioEl.paused) {
        this.configAudioEl.pause();
      }
      if (this.customAudioEl && !this.customAudioEl.paused) {
        this.customAudioEl.pause();
      }
    }

    scheduleNext() {
      if (!this.isPlaying || this.currentTrackId === "custom-local" || this.currentTrackId === "config-bgm") return;
      const track = this.tracks.find(t => t.id === this.currentTrackId) || this.tracks[0];
      const item = track.notes[this.stepIdx % track.notes.length];
      const [melody, beatSec, bass, harmony] = item;

      if (melody) this.playVoiceNote(melody, beatSec, 0.125, track.voice);
      if (bass) this.playVoiceNote(bass, beatSec * 1.65, 0.055, "piano");
      if (harmony) this.playVoiceNote(harmony, beatSec * 1.35, 0.045, track.voice);

      this.stepIdx = (this.stepIdx + 1) % track.notes.length;
      this.timer = setTimeout(() => this.scheduleNext(), beatSec * 1000);
    }

    playSparkle() {
      const notes = [N.C5, N.E5, N.G5, N.C6];
      notes.forEach((f, i) => {
        setTimeout(() => this.playVoiceNote(f, 0.55, 0.075, "celesta"), i * 65);
      });
    }

    playSkyChime() {
      const pool = [N.G5, N.A5, N.B5, N.C6];
      const f = pool[Math.floor(Math.random() * pool.length)];
      this.playVoiceNote(f, 0.55, 0.065, "celesta");
    }

    /** 真实细腻的机械相机快门声（前帘清脆咔嗒 + 48ms 后帘回弹，优雅不刺耳） */
    playShutter() {
      const ctx = this.ensureContext();
      if (!ctx) return;
      const now = ctx.currentTime;

      const makeClick = (offset, duration, freq, q, peakGain) => {
        const len = Math.max(1, Math.floor(ctx.sampleRate * duration));
        const buf = ctx.createBuffer(1, len, ctx.sampleRate);
        const data = buf.getChannelData(0);
        for (let i = 0; i < len; i++) {
          const env = Math.pow(1 - i / len, 2.4);
          data[i] = (Math.random() * 2 - 1) * env;
        }
        const src = ctx.createBufferSource();
        src.buffer = buf;

        const filter = ctx.createBiquadFilter();
        filter.type = "bandpass";
        filter.frequency.setValueAtTime(freq, now + offset);
        filter.Q.setValueAtTime(q, now + offset);

        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, now + offset);
        g.gain.linearRampToValueAtTime(peakGain, now + offset + 0.004);
        g.gain.exponentialRampToValueAtTime(0.0001, now + offset + duration);

        src.connect(filter);
        filter.connect(g);
        g.connect(this.masterGain);
        src.start(now + offset);
        src.stop(now + offset + duration + 0.01);
      };

      // 第一声：清脆机械快门按下
      makeClick(0.0, 0.038, 2200, 1.4, 0.55);
      // 低频机身共振点缀
      const bodyOsc = ctx.createOscillator();
      const bodyGain = ctx.createGain();
      bodyOsc.type = "triangle";
      bodyOsc.frequency.setValueAtTime(190, now);
      bodyOsc.frequency.exponentialRampToValueAtTime(72, now + 0.042);
      bodyGain.gain.setValueAtTime(0.18, now);
      bodyGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.045);
      bodyOsc.connect(bodyGain);
      bodyGain.connect(this.masterGain);
      bodyOsc.start(now);
      bodyOsc.stop(now + 0.05);

      // 第二声：48ms 后帘回弹轻响
      makeClick(0.048, 0.032, 3100, 1.8, 0.34);
    }
  }

  window.ChristmasAudio = ChristmasAudio;
})();
