'use strict';

// ============================================================================
// BediArcade Game Audio Engine (BediGameAudio)
// Standalone per-microservice module — zero external assets or dependencies.
// Features:
//  - Separate Master, Music, and SFX gain buses
//  - Persisted preferences synced via localStorage across all games
//  - Look-ahead Web Audio step scheduler (no drift, no duplicate loops)
//  - Smooth fade-in/out, pause/resume, tab visibility handling
//  - Distinct original multi-track soundtracks for every game:
//      * campus-escape (suspense intro, chase with intensity, caught comedy)
//      * neon-snake    (retro 8-bit synth bass + melody, tempo scales up)
//      * flappy-dash   (cheerful playful upbeat tune + light percussion)
//      * space-shooter (energetic synthwave combat, intensifies + boss mode)
//      * brick-breaker (rhythmic chill electronic arcade + level clear fanfare)
//      * skystack      (cheerful playful construction groove, scales with height)
//  - Injects a compact accessible Music / SFX / Volume Mixer UI into any button
// ============================================================================

window.BediGameAudio = (function () {
  const KEYS = {
    muted: 'bediarcade_muted',
    musicOn: 'bediarcade_music_enabled',
    sfxOn: 'bediarcade_sfx_enabled',
    musicVol: 'bediarcade_music_vol',
    sfxVol: 'bediarcade_sfx_vol'
  };

  let ac = null;
  let masterGain = null;
  let musicGain = null;
  let sfxGain = null;
  let noiseBuf = null;

  let currentTrack = null;
  let baseBpm = 120;
  let intensity = 0; // 0.0 -> 1.0
  let paused = false;
  let schedulerTimer = null;
  let stepIndex = 0;
  let nextStepTime = 0;
  let active = false;

  const LOOKAHEAD_MS = 22;
  const SCHEDULE_AHEAD = 0.12;

  function mtof(m) {
    return 440 * Math.pow(2, (m - 69) / 12);
  }

  function readBool(k, fallback) {
    try {
      const v = localStorage.getItem(k);
      return v === null ? fallback : v === 'true';
    } catch { return fallback; }
  }
  function readNum(k, fallback) {
    try {
      const v = Number.parseFloat(localStorage.getItem(k));
      return Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : fallback;
    } catch { return fallback; }
  }
  function writeKey(k, v) {
    try { localStorage.setItem(k, String(v)); } catch {}
  }

  function isMuted() { return readBool(KEYS.muted, false); }
  function isMusicEnabled() { return readBool(KEYS.musicOn, true); }
  function isSfxEnabled() { return readBool(KEYS.sfxOn, true); }
  function getMusicVolume() { return readNum(KEYS.musicVol, 0.55); }
  function getSfxVolume() { return readNum(KEYS.sfxVol, 0.75); }

  function ensureContext() {
    if (!ac) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return null;
      ac = new Ctx();
      masterGain = ac.createGain();
      musicGain = ac.createGain();
      sfxGain = ac.createGain();
      musicGain.connect(masterGain);
      sfxGain.connect(masterGain);
      masterGain.connect(ac.destination);

      const len = Math.floor(ac.sampleRate * 0.3);
      noiseBuf = ac.createBuffer(1, len, ac.sampleRate);
      const d = noiseBuf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;

      applyGains(true);
    }
    if (ac.state === 'suspended' && !document.hidden) {
      ac.resume().catch(() => {});
    }
    return ac;
  }

  function applyGains(immediate = false) {
    if (!ac || !masterGain) return;
    const t = ac.currentTime;
    const muted = isMuted();
    const mVol = (!muted && isMusicEnabled() && !paused && active) ? getMusicVolume() * 0.38 : 0;
    const sVol = (!muted && isSfxEnabled()) ? getSfxVolume() * 0.85 : 0;
    masterGain.gain.cancelScheduledValues(t);
    musicGain.gain.cancelScheduledValues(t);
    sfxGain.gain.cancelScheduledValues(t);
    if (immediate) {
      masterGain.gain.setValueAtTime(muted ? 0 : 1, t);
      musicGain.gain.setValueAtTime(mVol, t);
      sfxGain.gain.setValueAtTime(sVol, t);
    } else {
      masterGain.gain.setTargetAtTime(muted ? 0 : 1, t, 0.03);
      musicGain.gain.setTargetAtTime(mVol, t, paused ? 0.06 : 0.1);
      sfxGain.gain.setTargetAtTime(sVol, t, 0.02);
    }
  }

  const listeners = new Set();
  function emit() {
    applyGains(false);
    const snap = {
      muted: isMuted(),
      musicEnabled: isMusicEnabled(),
      sfxEnabled: isSfxEnabled(),
      musicVolume: getMusicVolume(),
      sfxVolume: getSfxVolume()
    };
    listeners.forEach((fn) => fn(snap));
    window.dispatchEvent(new CustomEvent('bediarcade:audiochange', { detail: snap }));
  }

  function setMuted(v) { writeKey(KEYS.muted, Boolean(v)); emit(); }
  function setMusicEnabled(v) { writeKey(KEYS.musicOn, Boolean(v)); emit(); }
  function setSfxEnabled(v) { writeKey(KEYS.sfxOn, Boolean(v)); emit(); }
  function setMusicVolume(v) { writeKey(KEYS.musicVol, Math.min(1, Math.max(0, Number(v)))); emit(); }
  function setSfxVolume(v) { writeKey(KEYS.sfxVol, Math.min(1, Math.max(0, Number(v)))); emit(); }
  function onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); }

  // ---------- Low-level Synthesis Primitives ----------
  function note(freq, t, dur, type, vol, target = musicGain, slideTo = null, filterHz = null) {
    if (!ac || !freq) return;
    const osc = ac.createOscillator();
    const g = ac.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.009);
    g.gain.exponentialRampToValueAtTime(0.0001, t + Math.max(0.025, dur));
    if (filterHz) {
      const f = ac.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.setValueAtTime(filterHz, t);
      osc.connect(f); f.connect(g);
    } else {
      osc.connect(g);
    }
    g.connect(target);
    osc.start(t);
    osc.stop(t + dur + 0.03);
  }

  function kick(t, vol = 0.24, target = musicGain) {
    if (!ac) return;
    note(135, t, 0.14, 'sine', vol, target, 40);
  }

  function snare(t, vol = 0.13, target = musicGain) {
    if (!ac || !noiseBuf) return;
    const src = ac.createBufferSource();
    src.buffer = noiseBuf;
    const bp = ac.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(1900, t);
    bp.Q.setValueAtTime(0.8, t);
    const g = ac.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.11);
    src.connect(bp); bp.connect(g); g.connect(target);
    src.start(t); src.stop(t + 0.12);
    note(190, t, 0.06, 'triangle', vol * 0.55, target, 95);
  }

  function hat(t, vol = 0.05, open = false, target = musicGain) {
    if (!ac || !noiseBuf) return;
    const src = ac.createBufferSource();
    src.buffer = noiseBuf;
    const hp = ac.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.setValueAtTime(7200, t);
    const g = ac.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + (open ? 0.14 : 0.045));
    src.connect(hp); hp.connect(g); g.connect(target);
    src.start(t); src.stop(t + (open ? 0.15 : 0.05));
  }

  function marimba(midi, t, dur, vol = 0.11, target = musicGain) {
    const f = mtof(midi);
    note(f, t, dur, 'sine', vol, target);
    note(f * 4, t, Math.min(0.06, dur * 0.3), 'triangle', vol * 0.25, target);
  }

  // ---------- Original Multi-Track Musical Compositions ----------
  const TRACKS = {
    // 1. Campus Escape — Sneaky Lab Intro (light comic suspense)
    'campus-intro': {
      bpm: 112,
      sub: 2, // 8th notes
      len: 16,
      step(s, t, d) {
        const bass = [45, 0, 48, 0, 44, 0, 45, 0, 41, 0, 45, 0, 40, 0, 47, 0];
        const pizz = [69, 0, 0, 72, 0, 71, 0, 0, 68, 0, 69, 0, 0, 64, 0, 72];
        if (bass[s]) note(mtof(bass[s]), t, d * 0.7, 'triangle', 0.18, musicGain, null, 480);
        if (pizz[s]) note(mtof(pizz[s]), t, d * 0.55, 'square', 0.055, musicGain, null, 1100);
        if (s % 4 === 2) hat(t, 0.035);
      }
    },

    // 2. Campus Escape — High-energy humorous chase soundtrack
    'campus-chase': {
      bpm: 144,
      sub: 2,
      len: 32,
      step(s, t, d, lvl) {
        const bass = [
          45, 45, 52, 45, 48, 45, 50, 52,
          41, 41, 48, 41, 43, 43, 50, 47,
          45, 45, 52, 45, 55, 52, 50, 48,
          43, 43, 47, 50, 40, 44, 47, 52
        ];
        const lead = [
          76, 0, 79, 76, 74, 0, 72, 74,
          76, 72, 69, 0, 67, 69, 71, 0,
          76, 0, 81, 79, 76, 74, 72, 0,
          74, 76, 79, 74, 76, 0, 0, 71
        ];
        const counter = [
          64, 67, 69, 72, 64, 67, 69, 72,
          65, 69, 72, 76, 67, 71, 74, 71,
          64, 67, 69, 72, 64, 69, 72, 76,
          67, 71, 74, 79, 64, 68, 71, 76
        ];
        if (s % 4 === 0 || (lvl > 0.45 && s % 8 === 6)) kick(t, 0.24);
        if (s % 4 === 2) snare(t, 0.14);
        hat(t, s % 2 === 1 ? 0.055 : 0.03, s % 8 === 7);

        note(mtof(bass[s]), t, d * 0.85, 'sawtooth', 0.12, musicGain, null, 580 + lvl * 420);
        if (lead[s]) {
          note(mtof(lead[s]), t, d * 0.9, 'square', 0.08 + lvl * 0.025, musicGain, null, 2400);
          if (lvl > 0.5) note(mtof(lead[s] + 12), t, d * 0.65, 'triangle', 0.04, musicGain);
        }
        if (lvl > 0.25) {
          note(mtof(counter[s]), t, d * 0.55, 'triangle', 0.045, musicGain);
        }
      }
    },

    // 3. Neon Snake — Retro 8-bit electronic groove
    'neon-snake': {
      bpm: 118,
      sub: 2,
      len: 32,
      step(s, t, d, lvl) {
        const bass = [
          36, 0, 36, 48, 36, 0, 39, 43,
          41, 0, 41, 53, 41, 0, 44, 48,
          39, 0, 39, 51, 39, 0, 43, 46,
          43, 0, 43, 55, 43, 41, 39, 38
        ];
        const lead = [
          72, 0, 75, 0, 79, 0, 75, 72,
          77, 0, 80, 0, 77, 75, 72, 0,
          75, 0, 79, 0, 82, 0, 79, 75,
          74, 0, 79, 77, 75, 74, 72, 0
        ];
        if (s % 4 === 0) kick(t, 0.21);
        if (s % 8 === 4) snare(t, 0.11);
        if (s % 2 === 1) hat(t, 0.045);

        if (bass[s]) note(mtof(bass[s]), t, d * 0.85, 'square', 0.11, musicGain, null, 480 + lvl * 380);
        if (lead[s]) note(mtof(lead[s]), t, d * 0.9, 'square', 0.075, musicGain, null, 1800 + lvl * 900);
        if (s % 4 === 2) note(mtof((bass[s] || 48) + 24), t, d * 0.6, 'triangle', 0.045, musicGain);
      }
    },

    // 4. Flappy Dash — Cheerful, playful, catchy upbeat melody
    'flappy-dash': {
      bpm: 128,
      sub: 2,
      len: 32,
      step(s, t, d, lvl) {
        const bass = [
          48, 0, 55, 0, 45, 0, 52, 0,
          53, 0, 60, 0, 55, 0, 59, 0,
          48, 0, 55, 0, 52, 0, 55, 0,
          53, 0, 57, 0, 55, 0, 50, 55
        ];
        const mel = [
          72, 74, 76, 0, 79, 0, 76, 72,
          77, 0, 76, 74, 74, 0, 71, 0,
          72, 76, 79, 0, 84, 0, 81, 79,
          77, 79, 76, 74, 72, 0, 0, 0
        ];
        const chords = {
          0: [60, 64, 67], 4: [57, 60, 64], 8: [53, 57, 60], 12: [55, 59, 62],
          16: [60, 64, 67], 20: [52, 55, 60], 24: [53, 57, 60], 28: [55, 59, 62]
        };
        if (s % 4 === 0) kick(t, 0.16);
        if (s % 4 === 2) snare(t, 0.075);
        hat(t, s % 2 === 1 ? 0.04 : 0.02);

        if (bass[s]) note(mtof(bass[s]), t, d * 0.9, 'triangle', 0.14, musicGain);
        if (mel[s]) marimba(mel[s], t, d * 1.15, 0.12);
        if (chords[s]) {
          for (const n of chords[s]) note(mtof(n), t, d * 3.4, 'sine', 0.032 + lvl * 0.01, musicGain);
        }
      }
    },

    // 5. Space Shooter — Energetic retro space combat synthwave
    'space-shooter': {
      bpm: 138,
      sub: 2,
      len: 32,
      step(s, t, d, lvl) {
        const root = [45, 45, 45, 45, 45, 45, 45, 45, 41, 41, 41, 41, 41, 41, 41, 41, 43, 43, 43, 43, 48, 48, 48, 48, 40, 40, 40, 40, 47, 47, 44, 40];
        const arp = [
          69, 72, 76, 81, 76, 72, 69, 72,
          65, 69, 72, 77, 72, 69, 65, 69,
          67, 71, 74, 79, 72, 76, 79, 84,
          64, 68, 71, 76, 71, 68, 64, 68
        ];
        const lead = [
          81, 0, 79, 76, 0, 76, 79, 81,
          77, 0, 76, 72, 0, 72, 76, 77,
          79, 0, 81, 83, 84, 0, 79, 76,
          76, 0, 74, 71, 76, 0, 80, 0
        ];
        if (s % 4 === 0 || (lvl > 0.5 && s % 4 === 3)) kick(t, 0.25);
        if (s % 4 === 2) snare(t, 0.16);
        hat(t, 0.045 + lvl * 0.02, s % 8 === 6);

        // Driving octave synth bass
        const bNote = root[s] + (s % 2 === 1 ? 12 : 0);
        note(mtof(bNote), t, d * 0.78, 'sawtooth', 0.125, musicGain, null, 520 + lvl * 600);
        note(mtof(arp[s]), t, d * 0.6, 'square', 0.042 + lvl * 0.02, musicGain, null, 1900);
        if (lead[s] && (lvl > 0.15 || s % 16 < 12)) {
          note(mtof(lead[s]), t, d * 1.1, 'sawtooth', 0.068 + lvl * 0.022, musicGain, null, 2400);
        }
      }
    },

    // 6. Brick Breaker — Relaxing yet rhythmic neon electronic arcade
    'brick-breaker': {
      bpm: 114,
      sub: 2,
      len: 32,
      step(s, t, d, lvl) {
        const bass = [
          48, 0, 48, 0, 55, 0, 48, 0,
          45, 0, 45, 0, 52, 0, 45, 0,
          41, 0, 41, 0, 48, 0, 41, 0,
          43, 0, 43, 0, 50, 0, 47, 43
        ];
        const arp = [
          60, 64, 67, 72, 67, 64, 60, 67,
          57, 60, 64, 69, 64, 60, 57, 64,
          53, 57, 60, 65, 60, 57, 53, 60,
          55, 59, 62, 67, 62, 59, 55, 59
        ];
        const mel = [
          0, 0, 76, 0, 72, 0, 74, 0,
          76, 0, 0, 72, 69, 0, 0, 0,
          72, 0, 74, 0, 76, 0, 79, 0,
          74, 0, 0, 71, 67, 0, 71, 0
        ];
        if (s % 4 === 0) kick(t, 0.19);
        if (s % 8 === 4) snare(t, 0.1);
        if (s % 2 === 1) hat(t, 0.04, s % 8 === 7);

        if (bass[s]) note(mtof(bass[s]), t, d * 1.15, 'triangle', 0.15, musicGain, null, 460);
        note(mtof(arp[s]), t, d * 0.72, 'sine', 0.055 + lvl * 0.015, musicGain);
        if (mel[s]) note(mtof(mel[s]), t, d * 1.5, 'triangle', 0.088, musicGain, null, 2000);
      }
    },

    // 7. SkyStack — Cheerful, playful construction-themed soundtrack
    'skystack': {
      bpm: 120,
      sub: 2,
      len: 32,
      step(s, t, d, lvl) {
        const bass = [
          48, 0, 55, 0, 48, 0, 55, 0,
          53, 0, 60, 0, 53, 0, 60, 0,
          45, 0, 52, 0, 53, 0, 57, 0,
          55, 0, 59, 0, 55, 0, 50, 55
        ];
        const mar = [
          72, 0, 76, 79, 0, 76, 72, 0,
          77, 0, 81, 79, 77, 0, 72, 0,
          69, 0, 72, 76, 77, 0, 74, 72,
          71, 0, 74, 79, 74, 0, 67, 0
        ];
        const pluck = [
          64, 67, 64, 72, 64, 67, 64, 72,
          65, 69, 65, 72, 65, 69, 65, 72,
          64, 69, 64, 72, 65, 69, 65, 72,
          67, 71, 67, 74, 67, 71, 67, 71
        ];
        if (s % 4 === 0) kick(t, 0.16);
        if (s % 4 === 2) hat(t, 0.055, false);
        if (s % 8 === 4) snare(t, 0.085);
        if (lvl > 0.35 && s % 2 === 1) hat(t, 0.032);

        if (bass[s]) note(mtof(bass[s]), t, d * 0.9, 'triangle', 0.145, musicGain);
        if (mar[s]) marimba(mar[s], t, d * 1.1, 0.125);
        if (lvl > 0.2) note(mtof(pluck[s]), t, d * 0.45, 'sine', 0.042, musicGain);
        if (lvl > 0.65 && mar[s]) marimba(mar[s] + 12, t, d * 0.8, 0.05);
      }
    }
  };

  function effectiveBpm() {
    const scale = currentTrack === 'neon-snake' ? 0.35 : 0.16;
    return baseBpm * (1 + intensity * scale);
  }

  function scheduler() {
    if (!active || paused || !ac || !currentTrack) return;
    const tr = TRACKS[currentTrack];
    if (!tr) return;
    while (nextStepTime < ac.currentTime + SCHEDULE_AHEAD) {
      const stepDur = 60 / effectiveBpm() / tr.sub;
      tr.step(stepIndex % tr.len, nextStepTime, stepDur, intensity);
      nextStepTime += stepDur;
      stepIndex = (stepIndex + 1) % tr.len;
    }
  }

  function playMusic(trackName, opts = {}) {
    if (!TRACKS[trackName]) return;
    const ctx = ensureContext();
    if (!ctx) return;

    // Avoid duplicate restart if already playing same track
    if (active && currentTrack === trackName && !opts.restart) {
      paused = false;
      if (typeof opts.intensity === 'number') intensity = Math.max(0, Math.min(1, opts.intensity));
      applyGains(false);
      return;
    }

    stopMusic();
    currentTrack = trackName;
    baseBpm = opts.bpm || TRACKS[trackName].bpm;
    intensity = typeof opts.intensity === 'number' ? Math.max(0, Math.min(1, opts.intensity)) : 0;
    paused = false;
    active = true;
    stepIndex = 0;
    nextStepTime = ctx.currentTime + 0.04;
    applyGains(false);
    schedulerTimer = setInterval(scheduler, LOOKAHEAD_MS);
  }

  function setIntensity(val) {
    intensity = Math.max(0, Math.min(1, Number(val) || 0));
  }

  function pauseMusic() {
    paused = true;
    applyGains(false);
  }

  function resumeMusic() {
    if (!active) return;
    paused = false;
    const ctx = ensureContext();
    if (ctx) nextStepTime = Math.max(nextStepTime, ctx.currentTime + 0.03);
    applyGains(false);
  }

  function stopMusic() {
    active = false;
    if (schedulerTimer) {
      clearInterval(schedulerTimer);
      schedulerTimer = null;
    }
    applyGains(false);
  }

  function unlock() {
    ensureContext();
  }

  // ---------- SFX Helpers ----------
  function playTone(freq, dur = 0.1, type = 'sine', vol = 0.12, slideTo = null, delay = 0) {
    if (isMuted() || !isSfxEnabled()) return;
    const ctx = ensureContext();
    if (!ctx) return;
    note(freq, ctx.currentTime + delay, dur, type, vol, sfxGain, slideTo);
  }

  function playNoise(dur = 0.12, freq = 1400, vol = 0.12, delay = 0) {
    if (isMuted() || !isSfxEnabled()) return;
    const ctx = ensureContext();
    if (!ctx || !noiseBuf) return;
    const t = ctx.currentTime + delay;
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass'; f.frequency.setValueAtTime(freq, t);
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f); f.connect(g); g.connect(sfxGain);
    src.start(t); src.stop(t + dur + 0.02);
  }

  function playFanfare(notesArr = [523.25, 659.25, 783.99, 1046.5], step = 0.09, vol = 0.12) {
    notesArr.forEach((f, i) => playTone(f, 0.24, 'triangle', vol, null, i * step));
  }

  function playDramaticSting() {
    playTone(196, 0.18, 'sawtooth', 0.14, 185, 0);
    playTone(233, 0.18, 'sawtooth', 0.14, 220, 0.12);
    playTone(311, 0.38, 'sawtooth', 0.16, 260, 0.24);
  }

  function playFunnyCaught() {
    // Classic comedic descending wah-wah-wah-waaaah
    playTone(392, 0.24, 'sawtooth', 0.11, 370, 0);
    playTone(370, 0.24, 'sawtooth', 0.11, 349, 0.25);
    playTone(349, 0.24, 'sawtooth', 0.11, 330, 0.5);
    playTone(330, 0.65, 'sawtooth', 0.13, 250, 0.76);
  }

  function playWhistle() {
    if (isMuted() || !isSfxEnabled()) return;
    const ctx = ensureContext();
    if (!ctx) return;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const lfo = ctx.createOscillator();
    const lfoG = ctx.createGain();
    const g = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(2420, t);
    osc.frequency.linearRampToValueAtTime(2720, t + 0.14);
    osc.frequency.linearRampToValueAtTime(2320, t + 0.48);
    lfo.frequency.setValueAtTime(34, t);
    lfoG.gain.setValueAtTime(145, t);
    lfo.connect(lfoG); lfoG.connect(osc.frequency);
    g.gain.setValueAtTime(0.001, t);
    g.gain.linearRampToValueAtTime(0.14, t + 0.04);
    g.gain.setValueAtTime(0.12, t + 0.36);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.52);
    osc.connect(g); g.connect(sfxGain);
    osc.start(t); lfo.start(t);
    osc.stop(t + 0.54); lfo.stop(t + 0.54);
  }

  // ---------- Auto-mount compact Audio Controls inside any game's topbar ----------
  function mountControls(containerEl) {
    if (!containerEl) return;
    // Inject minimal scoped styles once
    if (!document.getElementById('bediAudioWidgetStyle')) {
      const st = document.createElement('style');
      st.id = 'bediAudioWidgetStyle';
      st.textContent = `
        .ba-wrap{position:relative;display:inline-flex;align-items:center;gap:4px}
        .ba-btn{min-width:34px;height:34px;padding:0 8px;border-radius:8px;border:1px solid rgba(148,163,255,.28);background:#101836;color:#f3f6ff;font-size:.92rem;font-weight:700;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;gap:3px}
        .ba-btn:hover{border-color:#00e5ff}
        .ba-btn.off{opacity:.58;border-color:rgba(244,63,94,.5)}
        .ba-pop{position:fixed;top:52px;right:12px;width:248px;padding:12px 14px;border-radius:14px;background:rgba(10,16,38,.98);border:1px solid rgba(0,229,255,.45);box-shadow:0 18px 46px rgba(0,0,0,.78);z-index:999;color:#f3f6ff;font-family:"Segoe UI",system-ui,sans-serif;display:flex;flex-direction:column;gap:7px}
        .ba-pop.ba-hide{display:none!important}
        .ba-head{display:flex;justify-content:space-between;align-items:center;font-size:.86rem}
        .ba-mini{padding:3px 8px;border-radius:7px;border:1px solid rgba(148,163,255,.3);background:#070b1a;color:#fff;font-size:.72rem;font-weight:700;cursor:pointer}
        .ba-mini.on{border-color:#f43f5e;color:#fda4af}
        .ba-lbl{display:flex;justify-content:space-between;align-items:center;font-size:.8rem;font-weight:600}
        .ba-lbl span{display:inline-flex;align-items:center;gap:5px}
        .ba-val{font-family:ui-monospace,monospace;color:#00e5ff;font-size:.74rem}
        .ba-pop input[type=range]{width:100%;accent-color:#00e5ff;cursor:pointer}
      `;
      document.head.appendChild(st);
    }

    // Remove legacy single muteBtn if present so UI stays clean and unclipped
    const oldMute = document.getElementById('muteBtn');
    if (oldMute) oldMute.style.display = 'none';

    const wrap = document.createElement('div');
    wrap.className = 'ba-wrap';
    wrap.innerHTML = `
      <button type="button" class="ba-btn" data-ba="music" aria-label="Toggle background music" title="Music ON/OFF">🎵</button>
      <button type="button" class="ba-btn" data-ba="sfx" aria-label="Toggle sound effects" title="SFX ON/OFF">🔊</button>
      <button type="button" class="ba-btn" data-ba="mixer" aria-label="Open audio volume mixer" title="Volume Mixer">🎚</button>
      <div class="ba-pop ba-hide" data-ba="pop" role="dialog" aria-label="Audio mixer">
        <div class="ba-head">
          <strong>Audio Settings</strong>
          <button type="button" class="ba-mini" data-ba="muteall">Mute All</button>
        </div>
        <label class="ba-lbl"><span><input type="checkbox" data-ba="cm"> Music</span><span class="ba-val" data-ba="vm">55%</span></label>
        <input type="range" min="0" max="100" data-ba="sm" aria-label="Music volume">
        <label class="ba-lbl"><span><input type="checkbox" data-ba="cs"> Sound Effects</span><span class="ba-val" data-ba="vs">75%</span></label>
        <input type="range" min="0" max="100" data-ba="ss" aria-label="Sound effects volume">
      </div>
    `;
    containerEl.prepend(wrap);

    const bMusic = wrap.querySelector('[data-ba="music"]');
    const bSfx = wrap.querySelector('[data-ba="sfx"]');
    const bMix = wrap.querySelector('[data-ba="mixer"]');
    const pop = wrap.querySelector('[data-ba="pop"]');
    const bAll = wrap.querySelector('[data-ba="muteall"]');
    const cM = wrap.querySelector('[data-ba="cm"]');
    const cS = wrap.querySelector('[data-ba="cs"]');
    const sM = wrap.querySelector('[data-ba="sm"]');
    const sS = wrap.querySelector('[data-ba="ss"]');
    const vM = wrap.querySelector('[data-ba="vm"]');
    const vS = wrap.querySelector('[data-ba="vs"]');

    function sync() {
      const m = isMuted(), mu = isMusicEnabled(), sx = isSfxEnabled();
      const mv = Math.round(getMusicVolume() * 100), sv = Math.round(getSfxVolume() * 100);
      bMusic.classList.toggle('off', m || !mu);
      bMusic.setAttribute('aria-pressed', String(!m && mu));
      bMusic.textContent = (!m && mu) ? '🎵' : '🎶';
      bSfx.classList.toggle('off', m || !sx);
      bSfx.setAttribute('aria-pressed', String(!m && sx));
      bSfx.textContent = (!m && sx) ? '🔊' : '🔇';
      bAll.classList.toggle('on', m);
      bAll.textContent = m ? 'Unmute All' : 'Mute All';
      cM.checked = mu; cS.checked = sx;
      sM.value = String(mv); sS.value = String(sv);
      vM.textContent = `${mv}%`; vS.textContent = `${sv}%`;
    }

    bMusic.addEventListener('click', () => {
      unlock();
      if (isMuted()) { setMuted(false); setMusicEnabled(true); }
      else setMusicEnabled(!isMusicEnabled());
    });
    bSfx.addEventListener('click', () => {
      unlock();
      if (isMuted()) { setMuted(false); setSfxEnabled(true); }
      else setSfxEnabled(!isSfxEnabled());
    });
    bMix.addEventListener('click', (e) => {
      e.stopPropagation();
      unlock();
      pop.classList.toggle('ba-hide');
    });
    document.addEventListener('click', (e) => {
      if (!pop.classList.contains('ba-hide') && !pop.contains(e.target) && e.target !== bMix) {
        pop.classList.add('ba-hide');
      }
    });
    bAll.addEventListener('click', () => setMuted(!isMuted()));
    cM.addEventListener('change', () => setMusicEnabled(cM.checked));
    cS.addEventListener('change', () => setSfxEnabled(cS.checked));
    sM.addEventListener('input', () => setMusicVolume(Number(sM.value) / 100));
    sS.addEventListener('input', () => setSfxVolume(Number(sS.value) / 100));

    onChange(sync);
    sync();
  }

  document.addEventListener('visibilitychange', () => {
    if (!ac) return;
    if (document.hidden) ac.suspend().catch(() => {});
    else if (!isMuted()) {
      ac.resume().catch(() => {});
      if (active && !paused) nextStepTime = Math.max(nextStepTime, ac.currentTime + 0.05);
    }
  });
  window.addEventListener('pagehide', stopMusic);

  return {
    isMuted, isMusicEnabled, isSfxEnabled, getMusicVolume, getSfxVolume,
    setMuted, setMusicEnabled, setSfxEnabled, setMusicVolume, setSfxVolume,
    onChange, unlock, playMusic, pauseMusic, resumeMusic, stopMusic, setIntensity,
    playTone, playNoise, playFanfare, playDramaticSting, playFunnyCaught, playWhistle,
    mountControls
  };
})();
