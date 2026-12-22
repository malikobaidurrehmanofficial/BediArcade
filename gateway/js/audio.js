'use strict';

// ============================================================================
// BediArcade Shared Audio Engine — Portal Lobby Soundtrack & Mixer
// Separate Master / Music / SFX channels with look-ahead Web Audio scheduler
// Preferences persisted in localStorage across all games.
// ============================================================================

window.BediAudio = (function () {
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

  let schedulerTimer = null;
  let isPlayingMusic = false;
  let currentStep = 0;
  let nextNoteTime = 0;
  let unlocked = false;

  const BPM = 98;
  const LOOKAHEAD_MS = 25;
  const SCHEDULE_AHEAD = 0.12;

  // MIDI note helper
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

      // Create reusable noise buffer for soft percussion
      const len = ac.sampleRate * 0.25;
      noiseBuf = ac.createBuffer(1, len, ac.sampleRate);
      const data = noiseBuf.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;

      applyGains(true);
    }
    if (ac.state === 'suspended') ac.resume().catch(() => {});
    return ac;
  }

  function applyGains(immediate = false) {
    if (!ac || !masterGain) return;
    const t = ac.currentTime;
    const muted = isMuted();
    const mVol = (!muted && isMusicEnabled()) ? getMusicVolume() * 0.42 : 0;
    const sVol = (!muted && isSfxEnabled()) ? getSfxVolume() * 0.78 : 0;
    masterGain.gain.cancelScheduledValues(t);
    musicGain.gain.cancelScheduledValues(t);
    sfxGain.gain.cancelScheduledValues(t);
    if (immediate) {
      masterGain.gain.setValueAtTime(muted ? 0 : 1, t);
      musicGain.gain.setValueAtTime(mVol, t);
      sfxGain.gain.setValueAtTime(sVol, t);
    } else {
      masterGain.gain.setTargetAtTime(muted ? 0 : 1, t, 0.04);
      musicGain.gain.setTargetAtTime(mVol, t, 0.08);
      sfxGain.gain.setTargetAtTime(sVol, t, 0.03);
    }
  }

  function notify() {
    applyGains(false);
    window.dispatchEvent(new CustomEvent('bediarcade:audiochange', {
      detail: {
        muted: isMuted(),
        musicEnabled: isMusicEnabled(),
        sfxEnabled: isSfxEnabled(),
        musicVolume: getMusicVolume(),
        sfxVolume: getSfxVolume()
      }
    }));
  }

  function isMuted() { return readBool(KEYS.muted, false); }
  function isMusicEnabled() { return readBool(KEYS.musicOn, true); }
  function isSfxEnabled() { return readBool(KEYS.sfxOn, true); }
  function getMusicVolume() { return readNum(KEYS.musicVol, 0.55); }
  function getSfxVolume() { return readNum(KEYS.sfxVol, 0.75); }

  function setMuted(val) { writeKey(KEYS.muted, Boolean(val)); notify(); }
  function setMusicEnabled(val) {
    writeKey(KEYS.musicOn, Boolean(val));
    notify();
    if (val && !isMuted() && unlocked) startMusic();
  }
  function setSfxEnabled(val) { writeKey(KEYS.sfxOn, Boolean(val)); notify(); }
  function setMusicVolume(val) { writeKey(KEYS.musicVol, Math.min(1, Math.max(0, Number(val)))); notify(); }
  function setSfxVolume(val) { writeKey(KEYS.sfxVol, Math.min(1, Math.max(0, Number(val)))); notify(); }

  function toggle() {
    const next = !isMuted();
    setMuted(next);
    if (!next) {
      playClick();
      if (isMusicEnabled()) startMusic();
    }
    return next;
  }

  // ---------- Relaxed Electronic Arcade Lobby Soundtrack (32-step loop) ----------
  // Chord progression: Am9 -> Fmaj7 -> Cmaj7 -> G6
  const BASS = [45, 0, 0, 45, 0, 0, 48, 0, 41, 0, 0, 41, 0, 0, 43, 0, 48, 0, 0, 48, 0, 0, 52, 0, 43, 0, 0, 43, 0, 47, 0, 45];
  const ARP = [69, 72, 76, 79, 76, 72, 69, 72, 65, 69, 72, 76, 72, 69, 65, 69, 67, 72, 76, 79, 76, 72, 67, 71, 67, 71, 74, 79, 74, 71, 67, 64];
  const PAD_CHORDS = {
    0: [57, 60, 64, 71],
    8: [53, 57, 60, 64],
    16: [48, 55, 59, 64],
    24: [55, 59, 62, 64]
  };
  const MELODY = [
    0, 0, 76, 0, 74, 0, 72, 0,
    69, 0, 0, 0, 72, 0, 74, 0,
    76, 0, 0, 79, 0, 76, 74, 0,
    71, 0, 0, 0, 0, 67, 71, 0
  ];

  function scheduleNote(freq, time, dur, type, vol, target, filterHz = null) {
    const osc = ac.createOscillator();
    const g = ac.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, time);
    g.gain.setValueAtTime(0.0001, time);
    g.gain.linearRampToValueAtTime(vol, time + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, time + dur);
    if (filterHz) {
      const f = ac.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.setValueAtTime(filterHz, time);
      osc.connect(f); f.connect(g);
    } else {
      osc.connect(g);
    }
    g.connect(target);
    osc.start(time);
    osc.stop(time + dur + 0.03);
  }

  function scheduleHat(time, vol = 0.04) {
    if (!noiseBuf) return;
    const src = ac.createBufferSource();
    src.buffer = noiseBuf;
    const hp = ac.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.setValueAtTime(6500, time);
    const g = ac.createGain();
    g.gain.setValueAtTime(vol, time);
    g.gain.exponentialRampToValueAtTime(0.0001, time + 0.055);
    src.connect(hp); hp.connect(g); g.connect(musicGain);
    src.start(time);
    src.stop(time + 0.06);
  }

  function scheduleKick(time, vol = 0.16) {
    const osc = ac.createOscillator();
    const g = ac.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(115, time);
    osc.frequency.exponentialRampToValueAtTime(42, time + 0.12);
    g.gain.setValueAtTime(vol, time);
    g.gain.exponentialRampToValueAtTime(0.0001, time + 0.18);
    osc.connect(g); g.connect(musicGain);
    osc.start(time);
    osc.stop(time + 0.2);
  }

  function scheduleLobbyStep(step, t) {
    const s = step % 32;
    const stepDur = 60 / BPM / 2; // 8th notes

    if (s % 4 === 0) scheduleKick(t, 0.14);
    if (s % 2 === 1) scheduleHat(t, s % 4 === 3 ? 0.042 : 0.025);

    if (BASS[s]) scheduleNote(mtof(BASS[s]), t, stepDur * 1.4, 'triangle', 0.14, musicGain, 420);
    if (ARP[s]) scheduleNote(mtof(ARP[s]), t, stepDur * 0.85, 'sine', 0.055, musicGain);
    if (MELODY[s]) scheduleNote(mtof(MELODY[s]), t, stepDur * 1.9, 'triangle', 0.085, musicGain, 1900);

    if (PAD_CHORDS[s]) {
      for (const n of PAD_CHORDS[s]) {
        scheduleNote(mtof(n), t, stepDur * 7.6, 'sine', 0.032, musicGain, 1200);
      }
    }
  }

  function scheduler() {
    if (!isPlayingMusic || !ac) return;
    while (nextNoteTime < ac.currentTime + SCHEDULE_AHEAD) {
      scheduleLobbyStep(currentStep, nextNoteTime);
      nextNoteTime += 60 / BPM / 2;
      currentStep = (currentStep + 1) % 32;
    }
  }

  function startMusic() {
    if (isPlayingMusic) return;
    const ctx = ensureContext();
    if (!ctx) return;
    isPlayingMusic = true;
    currentStep = 0;
    nextNoteTime = ctx.currentTime + 0.05;
    applyGains(false);
    if (schedulerTimer) clearInterval(schedulerTimer);
    schedulerTimer = setInterval(scheduler, LOOKAHEAD_MS);
  }

  function stopMusic() {
    isPlayingMusic = false;
    if (schedulerTimer) {
      clearInterval(schedulerTimer);
      schedulerTimer = null;
    }
  }

  function unlockAndAutoStart() {
    unlocked = true;
    ensureContext();
    if (isMusicEnabled() && !isMuted()) startMusic();
  }

  // Soft auto-unlock on first user gesture
  ['pointerdown', 'keydown', 'touchstart'].forEach((evt) => {
    window.addEventListener(evt, function once() {
      unlockAndAutoStart();
      window.removeEventListener(evt, once);
    }, { passive: true });
  });

  document.addEventListener('visibilitychange', () => {
    if (!ac) return;
    if (document.hidden) ac.suspend().catch(() => {});
    else if (!isMuted()) ac.resume().catch(() => {});
  });
  window.addEventListener('pagehide', stopMusic);

  // ---------- SFX ----------
  function playTone(freq, duration, type = 'sine', gainVal = 0.08, slideTo = null) {
    if (isMuted() || !isSfxEnabled()) return;
    const ctx = ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, now + duration);
    gain.gain.setValueAtTime(gainVal, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(gain);
    gain.connect(sfxGain);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  function playClick() {
    playTone(580, 0.06, 'triangle', 0.06, 760);
    setTimeout(() => playTone(880, 0.08, 'sine', 0.045), 35);
  }

  function playHover() {
    playTone(420, 0.035, 'sine', 0.02);
  }

  return {
    isMuted, isMusicEnabled, isSfxEnabled, getMusicVolume, getSfxVolume,
    setMuted, setMusicEnabled, setSfxEnabled, setMusicVolume, setSfxVolume,
    toggle, startMusic, stopMusic, unlockAndAutoStart, playClick, playHover
  };
})();
