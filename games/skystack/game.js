'use strict';

/* ============================================================================
   SkyStack — Build Beyond the Clouds
   Original crane tower-stacking game for BediArcade
   - Pendulum crane physics + inherited horizontal release momentum
   - Stability, sway, PERFECT!/GREAT!/GOOD!/UNSTABLE! grading, collapse
   - Smooth upward camera through 5 atmospheric altitude biomes
   - Cheerful construction soundtrack + rich layered Web Audio SFX
   ============================================================================ */

(function () {
  const GAME_ID = 'skystack';
  const BEST_KEY = 'bediarcade_best_skystack';
  const PLAYER_KEY = 'bediarcade_player';
  const Audio = window.BediGameAudio;

  const canvas = document.getElementById('gameCanvas');
  const ctx = canvas.getContext('2d');
  const W = canvas.width, H = canvas.height;

  const hud = document.getElementById('hud');
  const scoreVal = document.getElementById('scoreVal');
  const bestVal = document.getElementById('bestVal');
  const floorsVal = document.getElementById('floorsVal');
  const heightVal = document.getElementById('heightVal');
  const stabFill = document.getElementById('stabFill');
  const livesVal = document.getElementById('livesVal');
  const startOverlay = document.getElementById('startOverlay');
  const pauseOverlay = document.getElementById('pauseOverlay');
  const gameOverOverlay = document.getElementById('gameOverOverlay');
  const submitForm = document.getElementById('submitScoreForm');
  const submitBtn = document.getElementById('submitScoreBtn');
  const submitStatus = document.getElementById('submitStatus');
  const playerInput = document.getElementById('playerNameInput');

  Audio?.mountControls(document.getElementById('topActions'));

  const BLOCK_COLORS = [
    { body: '#7c3aed', dark: '#3b0764', trim: '#c4b5fd' },
    { body: '#06b6d4', dark: '#164e63', trim: '#a5f3fc' },
    { body: '#10b981', dark: '#064e3b', trim: '#a7f3d0' },
    { body: '#f59e0b', dark: '#78350f', trim: '#fde68a' },
    { body: '#f43f5e', dark: '#881337', trim: '#fda4af' },
    { body: '#3b82f6', dark: '#1e3a8a', trim: '#bfdbfe' }
  ];

  const BLOCK_H = 56;
  const GROUND_Y = H - 56;
  const ROPE_LEN = 112;
  const GRAVITY = 1050;

  let mode = 'title'; // title | playing | paused | collapsing | gameover
  let blocks = [];
  let active = null; // swinging or falling block
  let clouds = [];
  let birds = [];
  let stars = [];
  let particles = [];
  let floats = [];
  let score = 0, floors = 0, lives = 3, stability = 100, combo = 0;
  let best = Number.parseInt(localStorage.getItem(BEST_KEY) || '0', 10) || 0;
  let camY = 0, targetCamY = 0;
  let swayAngle = 0, swayVel = 0, swayPhase = 0;
  let pendulumAngle = 0, pendulumTime = 0;
  let windForce = 0;
  let lastTs = 0, collapseTimer = 0, shakeTimer = 0, beatHigh = false, creakCd = 0;
  let lastEndReason = 'Out of Lives';

  bestVal.textContent = best.toLocaleString();

  function initScenery() {
    clouds = Array.from({ length: 10 }, (_, i) => ({
      x: Math.random() * W, y: -i * 180 + Math.random() * 120,
      sc: 0.7 + Math.random() * 0.85, sp: 10 + Math.random() * 20
    }));
    birds = Array.from({ length: 5 }, () => ({
      x: Math.random() * W, y: 120 + Math.random() * 260, sp: 32 + Math.random() * 28, phase: Math.random() * 6
    }));
    stars = Array.from({ length: 90 }, () => ({
      x: Math.random() * W, y: Math.random() * H, r: 0.8 + Math.random() * 2, tw: Math.random() * 6
    }));
  }

  function makePalette(idx) {
    return BLOCK_COLORS[idx % BLOCK_COLORS.length];
  }

  function spawnNextBlock() {
    const baseW = blocks[blocks.length - 1].w;
    // Slight variety in block width at higher floors, never tiny
    const vary = floors >= 6 ? Math.max(96, Math.min(164, baseW + (Math.random() - 0.5) * 14)) : Math.max(122, baseW);
    active = {
      state: 'swing', // swing | fall | miss
      w: vary,
      h: BLOCK_H,
      x: W / 2,
      y: topOfCameraAnchor() + ROPE_LEN,
      vx: 0,
      vy: 0,
      angle: 0,
      palette: makePalette(floors + 1),
      settle: 0
    };
  }

  function topOfCameraAnchor() {
    return camY + 52;
  }

  function reset() {
    score = 0; floors = 0; lives = 3; stability = 100; combo = 0;
    camY = 0; targetCamY = 0;
    swayAngle = 0; swayVel = 0; swayPhase = 0;
    pendulumAngle = 0; pendulumTime = 0; windForce = 0;
    collapseTimer = 0; shakeTimer = 0; beatHigh = false; creakCd = 0;
    particles = []; floats = [];
    // Wide stable foundation
    blocks = [{
      x: W / 2, y: GROUND_Y - BLOCK_H, w: 168, h: BLOCK_H,
      palette: { body: '#475569', dark: '#1e293b', trim: '#cbd5e1' },
      foundation: true, settle: 0, vx: 0, vy: 0, rot: 0
    }];
    initScenery();
    spawnNextBlock();
    updateHUD();
  }

  function updateHUD() {
    scoreVal.textContent = score.toLocaleString();
    bestVal.textContent = best.toLocaleString();
    floorsVal.textContent = String(floors);
    heightVal.textContent = `${floors * 4}m`;
    livesVal.textContent = '❤️'.repeat(Math.max(0, lives)) || '0';
    stabFill.style.width = `${Math.max(0, Math.min(100, stability))}%`;
    stabFill.style.backgroundColor = stability >= 65 ? '#22c55e' : (stability >= 35 ? '#f59e0b' : '#f43f5e');
  }

  function floatText(x, y, text, color = '#facc15', size = 24) {
    floats.push({ x, y, text, color, size, life: 1.05 });
  }
  function burst(x, y, color, count = 12) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2, sp = 55 + Math.random() * 175;
      particles.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 45, life: 0.48 + Math.random() * 0.25, color });
    }
  }

  // ---------- SkyStack Layered SFX ----------
  const SFX = {
    release: () => { Audio?.playNoise(0.11, 1600, 0.08); Audio?.playTone(460, 0.09, 'triangle', 0.09, 260); },
    land: () => { Audio?.playTone(135, 0.14, 'triangle', 0.16, 62); Audio?.playNoise(0.08, 380, 0.1); },
    perfect: (c) => {
      const base = 523.25 * Math.pow(1.06, Math.min(8, c));
      Audio?.playFanfare([base, base * 1.25, base * 1.5], 0.055, 0.13);
    },
    creak: () => Audio?.playTone(180 + Math.random() * 40, 0.22, 'sawtooth', 0.045, 130),
    wind: () => Audio?.playNoise(0.32, 650, 0.04),
    miss: () => { Audio?.playTone(280, 0.24, 'sawtooth', 0.13, 90); Audio?.playNoise(0.15, 500, 0.08, 0.08); },
    collapse: () => {
      Audio?.playNoise(0.55, 280, 0.2);
      Audio?.playTone(120, 0.48, 'sawtooth', 0.18, 42);
      Audio?.playTone(95, 0.45, 'square', 0.1, 36, 0.12);
    },
    milestone: () => Audio?.playFanfare([523, 659, 784, 1046], 0.075, 0.13),
    highScore: () => Audio?.playFanfare([587, 740, 880, 1175, 1480], 0.07, 0.13)
  };

  function getDifficulty() {
    const swingFreq = Math.min(2.75, 1.48 + floors * 0.042);
    const swingAmp = Math.min(0.68, 0.40 + floors * 0.011);
    const perfectTol = Math.max(8, 16 - floors * 0.18);
    const targetWind = floors >= 10 ? Math.sin(pendulumTime * 0.45) * Math.min(110, (floors - 9) * 9) : 0;
    return { swingFreq, swingAmp, perfectTol, targetWind };
  }

  function start() {
    Audio?.unlock();
    reset();
    mode = 'playing';
    hud.classList.remove('hidden');
    startOverlay.classList.add('hidden');
    pauseOverlay.classList.add('hidden');
    gameOverOverlay.classList.add('hidden');
    Audio?.playMusic('skystack', { restart: true, intensity: 0 });
    lastTs = performance.now();
  }

  function togglePause() {
    if (mode === 'playing') { mode = 'paused'; Audio?.pauseMusic(); pauseOverlay.classList.remove('hidden'); }
    else if (mode === 'paused') { mode = 'playing'; Audio?.resumeMusic(); pauseOverlay.classList.add('hidden'); lastTs = performance.now(); }
  }

  function dropBlock() {
    if (mode !== 'playing' || !active || active.state !== 'swing') return;
    const diff = getDifficulty();
    // Inherit slight tangential horizontal velocity from pendulum
    const angVel = diff.swingAmp * diff.swingFreq * Math.cos(pendulumTime * diff.swingFreq);
    active.state = 'fall';
    active.vx = angVel * ROPE_LEN * 0.55;
    active.vy = 75;
    SFX.release();
  }

  function triggerCollapse(reason) {
    lastEndReason = reason;
    mode = 'collapsing';
    collapseTimer = 0;
    shakeTimer = 0.7;
    Audio?.stopMusic();
    SFX.collapse();
    blocks.forEach((b, idx) => {
      if (!b.foundation) {
        b.vx = (idx % 2 === 0 ? 1 : -1) * (50 + Math.random() * 140);
        b.vy = -80 - Math.random() * 110;
        b.rot = (Math.random() - 0.5) * 0.4;
      }
    });
  }

  function showGameOver() {
    mode = 'gameover';
    Audio?.stopMusic();
    if (score > best) { best = score; try { localStorage.setItem(BEST_KEY, String(best)); } catch {} }
    updateHUD();
    document.getElementById('endTag').textContent = lastEndReason;
    document.getElementById('endTitle').textContent = floors >= 15 ? 'Skyline Legend!' : 'Tower Finished';
    document.getElementById('finalScore').textContent = score.toLocaleString();
    document.getElementById('finalFloors').textContent = String(floors);
    document.getElementById('finalHeight').textContent = `${floors * 4}m`;
    document.getElementById('finalBest').textContent = best.toLocaleString();
    try { playerInput.value = localStorage.getItem(PLAYER_KEY) || ''; } catch {}
    submitBtn.disabled = false; submitStatus.textContent = ''; submitStatus.className = 'status';
    gameOverOverlay.classList.remove('hidden');
  }

  function update(dt) {
    if (shakeTimer > 0) shakeTimer = Math.max(0, shakeTimer - dt);

    // Move drifting clouds & birds
    for (const c of clouds) {
      c.x += (c.sp + windForce * 0.25) * dt;
      if (c.x > W + 160) c.x = -160;
      if (c.x < -160) c.x = W + 160;
    }
    for (const b of birds) {
      b.x += b.sp * dt; b.phase += dt * 7;
      if (b.x > W + 60) b.x = -60;
    }

    if (mode === 'collapsing') {
      collapseTimer += dt;
      for (const b of blocks) {
        if (!b.foundation) {
          b.x += b.vx * dt; b.y += b.vy * dt; b.vy += 880 * dt; b.rot += b.vx * 0.01 * dt;
        }
      }
      if (collapseTimer >= 1.35) showGameOver();
      return;
    }
    if (mode !== 'playing') return;

    const diff = getDifficulty();
    pendulumTime += dt;
    pendulumAngle = Math.sin(pendulumTime * diff.swingFreq) * diff.swingAmp;
    windForce += (diff.targetWind - windForce) * dt * 1.5;

    // Gentle wind SFX at high altitudes
    if (Math.abs(windForce) > 55 && Math.random() < dt * 0.4) SFX.wind();

    // Tower sway physics based on instability
    const maxSway = (100 - stability) / 100 * 0.14;
    swayPhase += dt * (1.5 + (100 - stability) * 0.02);
    swayAngle = Math.sin(swayPhase) * maxSway + swayVel;
    swayVel *= Math.pow(0.05, dt);

    if (stability < 38) {
      creakCd -= dt;
      if (creakCd <= 0) { SFX.creak(); creakCd = 1.8 + Math.random() * 1.2; }
    }

    // Smooth camera follows top of tower upward
    const topBlock = blocks[blocks.length - 1];
    targetCamY = Math.min(0, topBlock.y - (H * 0.56));
    camY += (targetCamY - camY) * Math.min(1, dt * 4.2);

    // Sync soundtrack excitement with tower height
    Audio?.setIntensity(Math.min(1, floors / 22));

    // Settle bounce on landed blocks
    for (const b of blocks) {
      if (b.settle > 0) b.settle = Math.max(0, b.settle - dt * 5);
    }

    if (active) {
      const anchorX = W / 2;
      const anchorY = topOfCameraAnchor();

      if (active.state === 'swing') {
        active.x = anchorX + Math.sin(pendulumAngle) * ROPE_LEN;
        active.y = anchorY + Math.cos(pendulumAngle) * ROPE_LEN;
        active.angle = -pendulumAngle * 0.45;
      } else if (active.state === 'fall') {
        active.vx += windForce * dt * 0.65;
        active.x += active.vx * dt;
        active.y += active.vy * dt;
        active.vy += GRAVITY * dt;
        active.angle *= Math.pow(0.08, dt);

        // Landing detection against top block (accounting for sway offset)
        const topOffset = Math.sin(swayAngle) * Math.min(180, floors * 12);
        const targetX = topBlock.x + topOffset;
        const targetTopY = topBlock.y;

        if (active.y + active.h >= targetTopY && active.y <= targetTopY + 26) {
          const overlap = Math.min(active.x + active.w / 2, targetX + topBlock.w / 2) - Math.max(active.x - active.w / 2, targetX - topBlock.w / 2);
          const centerDiff = Math.abs(active.x - targetX);

          if (overlap > 22) {
            floors += 1;
            let pts = 50;
            let grade = 'GOOD!';
            let gColor = '#38bdf8';

            if (centerDiff <= diff.perfectTol) {
              combo += 1;
              pts = 150 + combo * 25;
              stability = Math.min(100, stability + 12);
              grade = combo > 1 ? `PERFECT ×${combo}!` : 'PERFECT!';
              gColor = '#facc15';
              active.x = targetX; // snap neatly for crisp stacking!
              SFX.perfect(combo);
              burst(active.x, targetTopY, '#facc15', 18);
            } else if (centerDiff <= diff.perfectTol * 2.2) {
              combo = 0;
              pts = 100;
              stability = Math.min(100, stability + 4);
              grade = 'GREAT!';
              gColor = '#4ade80';
              SFX.land();
              burst(active.x, targetTopY, '#a7f3d0', 10);
            } else if (centerDiff <= topBlock.w * 0.34) {
              combo = 0;
              pts = 60;
              stability = Math.max(0, stability - 9);
              swayVel += (active.x - targetX) * 0.0012;
              SFX.land();
            } else {
              combo = 0;
              pts = 30;
              stability = Math.max(0, stability - 24);
              swayVel += (active.x - targetX) * 0.0024;
              grade = 'UNSTABLE!';
              gColor = '#fb7185';
              shakeTimer = 0.25;
              SFX.land();
              SFX.creak();
            }

            score += pts;
            blocks.push({
              x: active.x, y: targetTopY - active.h, w: active.w, h: active.h,
              palette: active.palette, foundation: false, settle: 1, vx: 0, vy: 0, rot: 0
            });
            floatText(active.x, targetTopY - 72, `${grade} +${pts}`, gColor, centerDiff <= diff.perfectTol ? 28 : 22);

            if (floors % 10 === 0) {
              SFX.milestone();
              floatText(W / 2, camY + 185, `🎉 ${floors * 4}m MILESTONE!`, '#facc15', 30);
            }
            if (best > 0 && score > best && !beatHigh) {
              beatHigh = true;
              SFX.highScore();
              floatText(W / 2, camY + 145, '★ NEW HIGH SCORE!', '#00e5ff', 26);
            }

            updateHUD();
            if (stability <= 0) { triggerCollapse('Tower Collapsed!'); return; }
            spawnNextBlock();
          } else {
            active.state = 'miss';
            SFX.miss();
          }
        }

        // Fell off bottom of viewport
        if (active.y > camY + H + 80) {
          handleMiss();
        }
      } else if (active.state === 'miss') {
        active.x += active.vx * dt;
        active.y += active.vy * dt;
        active.vy += GRAVITY * dt;
        active.angle += 1.6 * dt;
        if (active.y > camY + H + 80) handleMiss();
      }
    }

    for (const p of particles) { p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 320 * dt; p.life -= dt; }
    particles = particles.filter((p) => p.life > 0);
    for (const f of floats) { f.y -= 36 * dt; f.life -= dt; }
    floats = floats.filter((f) => f.life > 0);
  }

  function handleMiss() {
    lives -= 1;
    combo = 0;
    stability = Math.max(0, stability - 12);
    shakeTimer = 0.25;
    floatText(W / 2, camY + 230, 'MISSED!', '#fb7185', 28);
    updateHUD();
    if (lives <= 0) {
      lastEndReason = 'Out of Lives';
      showGameOver();
    } else if (stability <= 0) {
      triggerCollapse('Tower Collapsed!');
    } else {
      spawnNextBlock();
    }
  }

  // ---------- Atmospheric Altitude Sky Blending ----------
  function getSkyColors(fl) {
    if (fl < 6) return ['#0284c7', '#38bdf8', '#bae6fd']; // Ground city
    if (fl < 12) return ['#0369a1', '#0ea5e9', '#e0f2fe']; // Rooftop skyline
    if (fl < 18) return ['#1d4ed8', '#60a5fa', '#dbeafe']; // Above the clouds
    if (fl < 25) return ['#4c1d95', '#ea580c', '#fde68a']; // Sunset sky
    return ['#020617', '#1e1b4b', '#312e81']; // Night sky & stars
  }

  function drawBlock(b, ox = 0, oy = 0) {
    ctx.save();
    ctx.translate(b.x + ox, b.y + b.h / 2 + oy);
    if (b.rot) ctx.rotate(b.rot);
    const sx = 1 + b.settle * 0.08;
    const sy = 1 - b.settle * 0.1;
    ctx.scale(sx, sy);

    const x = -b.w / 2, y = -b.h / 2;
    ctx.fillStyle = b.palette.body;
    ctx.strokeStyle = b.palette.dark;
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.roundRect(x, y, b.w, b.h, 6); ctx.fill(); ctx.stroke();

    // Top balcony trim
    ctx.fillStyle = b.palette.trim;
    ctx.fillRect(x + 4, y + 3, b.w - 8, 7);

    // Windows
    const cols = 3;
    const winW = Math.min(24, (b.w - 36) / cols);
    const gap = (b.w - cols * winW) / (cols + 1);
    for (let i = 0; i < cols; i++) {
      const wx = x + gap + i * (winW + gap);
      ctx.fillStyle = (floors >= 24 && i % 2 === 0) ? '#fef08a' : (i === 1 ? '#fef08a' : '#e0f2fe');
      ctx.strokeStyle = b.palette.dark;
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.roundRect(wx, y + 17, winW, 28, 3); ctx.fill(); ctx.stroke();
    }
    ctx.restore();
  }

  function render(ts) {
    ctx.save();
    if (shakeTimer > 0) ctx.translate((Math.random() - 0.5) * 12, (Math.random() - 0.5) * 10);

    const [sTop, sMid, sBot] = getSkyColors(floors);
    const sky = ctx.createLinearGradient(0, 0, 0, H);
    sky.addColorStop(0, sTop); sky.addColorStop(0.55, sMid); sky.addColorStop(1, sBot);
    ctx.fillStyle = sky; ctx.fillRect(0, 0, W, H);

    // Stars at high altitude
    if (floors >= 20) {
      const alpha = Math.min(1, (floors - 20) / 8);
      ctx.fillStyle = '#fff';
      for (const s of stars) {
        ctx.globalAlpha = alpha * (0.45 + 0.55 * Math.sin(ts / 450 + s.tw));
        ctx.beginPath(); ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2); ctx.fill();
      }
      ctx.globalAlpha = 1;
    }

    // Sun / Moon
    ctx.fillStyle = floors >= 25 ? '#e2e8f0' : '#fef08a';
    ctx.beginPath(); ctx.arc(760, 108, 46, 0, Math.PI * 2); ctx.fill();

    // Parallax clouds
    ctx.fillStyle = floors >= 25 ? 'rgba(148,163,184,0.22)' : 'rgba(255,255,255,0.82)';
    for (const c of clouds) {
      const cy = c.y - camY * 0.35;
      if (cy < -90 || cy > H + 90) continue;
      ctx.save(); ctx.translate(c.x, cy); ctx.scale(c.sc, c.sc);
      ctx.beginPath(); ctx.arc(-22, 0, 22, 0, Math.PI * 2); ctx.arc(0, -10, 28, 0, Math.PI * 2); ctx.arc(24, 2, 20, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }

    // Distant birds
    if (floors < 18) {
      ctx.strokeStyle = 'rgba(15, 23, 42, 0.55)'; ctx.lineWidth = 2.5;
      for (const b of birds) {
        const by = b.y - camY * 0.25;
        if (by < -20 || by > H + 20) continue;
        const flap = Math.sin(b.phase) * 5;
        ctx.beginPath(); ctx.moveTo(b.x - 10, by + flap); ctx.quadraticCurveTo(b.x - 4, by - 6, b.x, by);
        ctx.quadraticCurveTo(b.x + 4, by - 6, b.x + 10, by + flap); ctx.stroke();
      }
    }

    // Distant mountains & city skyline (recede downward smoothly as you climb!)
    const bgShift = -camY * 0.55;
    ctx.fillStyle = floors >= 25 ? '#1e293b' : '#60a5fa';
    ctx.beginPath(); ctx.moveTo(0, H);
    ctx.lineTo(0, 410 + bgShift); ctx.lineTo(180, 310 + bgShift); ctx.lineTo(360, 405 + bgShift);
    ctx.lineTo(580, 330 + bgShift); ctx.lineTo(780, 415 + bgShift); ctx.lineTo(W, 340 + bgShift);
    ctx.lineTo(W, H); ctx.closePath(); ctx.fill();

    // City buildings behind tower
    ctx.fillStyle = floors >= 25 ? '#0f172a' : 'rgba(30, 58, 138, 0.42)';
    [[20, 440, 82], [115, 390, 96], [225, 455, 76], [645, 415, 92], [750, 375, 98], [860, 445, 70]].forEach(([bx, by, bw]) => {
      ctx.fillRect(bx, by + bgShift, bw, H + 400);
    });

    // Camera-transformed world layer
    ctx.save();
    ctx.translate(0, -camY);

    // Ground base
    ctx.fillStyle = '#334155'; ctx.fillRect(0, GROUND_Y, W, 120);
    ctx.fillStyle = '#22c55e'; ctx.fillRect(0, GROUND_Y, W, 14);

    // Tower stack with progressive gentle sway
    blocks.forEach((b, i) => {
      const swayX = i === 0 || mode === 'collapsing' ? 0 : Math.sin(swayAngle) * Math.min(180, i * 11);
      drawBlock(b, swayX, 0);
    });

    // Crane overhead
    const anchorX = W / 2, anchorY = topOfCameraAnchor();
    ctx.fillStyle = '#d97706'; ctx.strokeStyle = '#78350f'; ctx.lineWidth = 3;
    ctx.fillRect(anchorX - 180, anchorY - 22, 490, 22);
    ctx.strokeRect(anchorX - 180, anchorY - 22, 490, 22);
    // Vertical mast on right
    ctx.fillRect(anchorX + 276, anchorY - 22, 26, H + 200);
    // Trolley
    ctx.fillStyle = '#1e293b'; ctx.fillRect(anchorX - 24, anchorY - 4, 48, 14);

    // Hanging rope & active block
    if (active) {
      if (active.state === 'swing') {
        ctx.strokeStyle = '#1e293b'; ctx.lineWidth = 4;
        ctx.beginPath(); ctx.moveTo(anchorX, anchorY); ctx.lineTo(active.x, active.y); ctx.stroke();
        ctx.fillStyle = '#facc15';
        ctx.beginPath(); ctx.moveTo(active.x - 10, active.y); ctx.lineTo(active.x + 10, active.y); ctx.lineTo(active.x, active.y + 12); ctx.closePath(); ctx.fill();
      }
      ctx.save(); ctx.translate(active.x, active.y + active.h / 2); ctx.rotate(active.angle);
      drawBlock({ ...active, x: 0, y: -active.h / 2, settle: 0, rot: 0 });
      ctx.restore();
    }

    for (const p of particles) {
      ctx.globalAlpha = Math.max(0, p.life * 2); ctx.fillStyle = p.color;
      ctx.fillRect(p.x - 3, p.y - 3, 6, 6);
    }
    ctx.globalAlpha = 1;

    ctx.textAlign = 'center';
    for (const f of floats) {
      ctx.globalAlpha = Math.min(1, f.life * 1.4);
      ctx.font = `900 ${f.size}px "Segoe UI", sans-serif`;
      ctx.strokeStyle = '#070b1a'; ctx.lineWidth = 5;
      ctx.strokeText(f.text, f.x, f.y);
      ctx.fillStyle = f.color; ctx.fillText(f.text, f.x, f.y);
    }
    ctx.globalAlpha = 1;

    ctx.restore(); // end world transform

    // Wind badge when gusts are active
    if (mode === 'playing' && Math.abs(windForce) > 25) {
      ctx.fillStyle = 'rgba(7, 11, 26, 0.72)';
      ctx.beginPath(); ctx.roundRect(14, H - 44, 150, 30, 999); ctx.fill();
      ctx.fillStyle = '#7dd3fc'; ctx.font = 'bold 13px sans-serif'; ctx.textAlign = 'left';
      ctx.fillText(`💨 Wind ${windForce > 0 ? '→' : '←'} ${Math.round(Math.abs(windForce))}`, 28, H - 24);
    }
    ctx.restore();
  }

  function loop(ts) {
    const dt = Math.min(0.05, Math.max(0.001, (ts - (lastTs || ts)) / 1000));
    lastTs = ts;
    update(dt);
    render(ts);
    requestAnimationFrame(loop);
  }

  window.addEventListener('keydown', (e) => {
    if (document.activeElement === playerInput) return;
    if (e.code === 'Space') { e.preventDefault(); if (mode === 'playing') dropBlock(); }
    else if (e.code === 'KeyP' || e.code === 'Escape') togglePause();
  }, { passive: false });

  canvas.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    if (mode === 'playing') dropBlock();
  });

  document.getElementById('playBtn').addEventListener('click', start);
  document.getElementById('replayBtn').addEventListener('click', start);
  document.getElementById('resumeBtn').addEventListener('click', togglePause);
  document.getElementById('restartPauseBtn').addEventListener('click', start);
  document.getElementById('pauseBtn').addEventListener('click', togglePause);
  document.getElementById('fsBtn').addEventListener('click', () => {
    if (!document.fullscreenElement) document.getElementById('gameShell')?.requestFullscreen?.().catch(() => {});
    else document.exitFullscreen?.().catch(() => {});
  });

  submitForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const player = playerInput.value.trim();
    if (player.length < 2) return;
    try { localStorage.setItem(PLAYER_KEY, player); } catch {}
    submitBtn.disabled = true; submitStatus.className = 'status'; submitStatus.textContent = 'Posting...';
    try {
      const res = await fetch('/api/leaderboard', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ player, game: GAME_ID, score })
      });
      if (!res.ok) throw new Error();
      const data = await res.json();
      submitStatus.textContent = `Saved! Rank #${data.entry?.rank || 1}`;
    } catch {
      submitStatus.className = 'status err'; submitStatus.textContent = 'Leaderboard offline — local best saved.'; submitBtn.disabled = false;
    }
  });

  reset();
  requestAnimationFrame(loop);
})();
