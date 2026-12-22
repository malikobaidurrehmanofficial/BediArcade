'use strict';

/* ============================================================================
   Campus Escape: The Monitor Heist — Enhanced Edition
   - Automatic 5-scene computer lab intro on EVERY new run (no bypass button)
   - Full multi-track soundtrack (intro suspense -> sting -> chase -> caught)
   - Elevated third-person camera: student in lower 25-35% of viewport
   - Wide clear view of all 3 lanes & long draw distance
   - 7 cycling campus environments + time-based difficulty progression
   ============================================================================ */

(function () {
  const GAME_ID = 'campus-escape';
  const BEST_KEY = 'bediarcade_best_campus-escape';
  const PLAYER_KEY = 'bediarcade_player';
  const Audio = window.BediGameAudio;

  const canvas = document.getElementById('gameCanvas');
  const ctx = canvas.getContext('2d');
  const W = 960;
  const H = 540;
  canvas.width = W;
  canvas.height = H;

  // UI refs
  const hud = document.getElementById('hud');
  const scoreVal = document.getElementById('scoreVal');
  const bestVal = document.getElementById('bestVal');
  const coinVal = document.getElementById('coinVal');
  const zoneBadge = document.getElementById('zoneBadge');
  const powerupBar = document.getElementById('powerupBar');
  const skipIntroBtn = document.getElementById('skipIntroBtn');
  const startOverlay = document.getElementById('startOverlay');
  const pauseOverlay = document.getElementById('pauseOverlay');
  const gameOverOverlay = document.getElementById('gameOverOverlay');
  const touchControls = document.getElementById('touchControls');
  const pauseBtn = document.getElementById('pauseBtn');
  const submitForm = document.getElementById('submitScoreForm');
  const submitBtn = document.getElementById('submitScoreBtn');
  const submitStatus = document.getElementById('submitStatus');
  const playerNameInput = document.getElementById('playerNameInput');

  // Mount independent Music / SFX / Volume Mixer controls
  Audio?.mountControls(document.getElementById('topActions'));

  const QUIPS = [
    'Back to lab attendance with you!',
    'Proctor says: "Return the monitor, beta!"',
    'Extra assignment added to your semester.',
    'So close to the main gate!',
    'Next time leave the keyboard too!'
  ];

  // ---------- SFX Helpers routed through BediGameAudio ----------
  const SFX = {
    whistle: () => Audio?.playWhistle(),
    sting: () => Audio?.playDramaticSting(),
    caught: () => Audio?.playFunnyCaught(),
    coin: () => { Audio?.playTone(880, 0.08, 'sine', 0.11); Audio?.playTone(1320, 0.11, 'triangle', 0.09, null, 0.05); },
    jump: () => Audio?.playTone(260, 0.16, 'triangle', 0.12, 560),
    slide: () => Audio?.playNoise(0.14, 700, 0.08),
    lane: () => Audio?.playTone(420, 0.05, 'sine', 0.07, 540),
    powerup: () => Audio?.playFanfare([523, 659, 784, 1046], 0.06, 0.11),
    shieldBreak: () => { Audio?.playTone(620, 0.2, 'sawtooth', 0.12, 160); Audio?.playNoise(0.18, 2200, 0.12); },
    hit: () => { Audio?.playTone(180, 0.22, 'sawtooth', 0.15, 58); Audio?.playNoise(0.16, 450, 0.14); Audio?.playWhistle(); },
    pickup: () => { Audio?.playTone(360, 0.1, 'triangle', 0.11, 520); Audio?.playTone(580, 0.11, 'sine', 0.1, 740, 0.08); },
    step: () => Audio?.playNoise(0.032, 320 + Math.random() * 60, 0.035)
  };

  // ---------- 7 Campus Zones ----------
  const ZONES = [
    { name: 'CS Block', skyTop: '#1565c0', skyMid: '#64b5f6', skyBot: '#d0ecff', mtn1: '#4f7aa3', mtn2: '#3c6288', grass1: '#43a047', grass2: '#388e3c', road1: '#cbb093', road2: '#bc9e80', bldg: '#b86246', bldgTrim: '#f2e0d2' },
    { name: 'Academic Courtyard', skyTop: '#1d78d8', skyMid: '#68b9ff', skyBot: '#c7ecff', mtn1: '#537ea8', mtn2: '#3f6790', grass1: '#48a64e', grass2: '#3d9344', road1: '#c8a98a', road2: '#b89776', bldg: '#c66d4e', bldgTrim: '#f2dfd0' },
    { name: 'Cafeteria Plaza', skyTop: '#2b6cb0', skyMid: '#f6ad55', skyBot: '#feebc8', mtn1: '#6b6f9b', mtn2: '#4d5079', grass1: '#4f9c42', grass2: '#418736', road1: '#d2b48c', road2: '#c0a078', bldg: '#d48252', bldgTrim: '#fff0dc' },
    { name: 'University Garden', skyTop: '#0284c7', skyMid: '#5eead4', skyBot: '#e0f2fe', mtn1: '#477a78', mtn2: '#315d5b', grass1: '#22c55e', grass2: '#16a34a', road1: '#d6c1a3', road2: '#c4ad8e', bldg: '#b47452', bldgTrim: '#f5ebdc' },
    { name: 'Library Walk', skyTop: '#312e81', skyMid: '#818cf8', skyBot: '#fed7aa', mtn1: '#4c4678', mtn2: '#35305a', grass1: '#3a7f46', grass2: '#2f6a39', road1: '#b89f8d', road2: '#a68d7b', bldg: '#8e4d42', bldgTrim: '#ede0d4' },
    { name: 'Sports Ground', skyTop: '#0369a1', skyMid: '#38bdf8', skyBot: '#bae6fd', mtn1: '#476f95', mtn2: '#335777', grass1: '#38a169', grass2: '#2f855a', road1: '#c2704e', road2: '#aa5f40', bldg: '#475569', bldgTrim: '#e2e8f0' },
    { name: 'Campus Parking', skyTop: '#1e1b4b', skyMid: '#7c3aed', skyBot: '#fb923c', mtn1: '#43386b', mtn2: '#2d2552', grass1: '#2e6f40', grass2: '#265c35', road1: '#64748b', road2: '#526074', bldg: '#7c4b44', bldgTrim: '#e2d0c8' }
  ];

  // ---------- Elevated Third-Person Runner Camera ----------
  // Horizon raised slightly & player pushed further downrange (playerZ = 4.65)
  // so player occupies the lower ~25-35% of the viewport and upcoming lanes are wide open!
  const HORIZON_Y = 166;
  const CAMERA_DEPTH = 0.88;
  const LANE_SPACING = 1.08;
  const PLAYER_Z = 4.65;
  const MAX_Z = 54;

  let mode = 'title'; // 'title' | 'intro' | 'playing' | 'paused' | 'caught' | 'gameover'
  let introTime = 0;
  let introWhistlePlayed = false;
  let introPickupPlayed = false;
  let introStingPlayed = false;
  let lastTs = 0;
  let runTime = 0;
  let stepTimer = 0;
  let animPhase = 0;
  let score = 0;
  let distance = 0;
  let coins = 0;
  let bestScore = Number.parseInt(localStorage.getItem(BEST_KEY) || '0', 10) || 0;
  let speed = 13;
  let scrollZ = 0;
  let lane = 1;
  let laneX = 1;
  let camX = 0;
  let camBobY = 0;
  let jumpY = 0;
  let jumpVel = 0;
  let slideTimer = 0;
  let shieldActive = false;
  let magnetTimer = 0;
  let chaiTimer = 0;
  let proctorGap = 2.6;
  let invulnTimer = 0;
  let shakeTimer = 0;
  let caughtTimer = 0;
  let spawnTimer = 0.9;
  let propSpawnTimer = 0;
  let floatingTexts = [];
  let particles = [];
  let obstacles = [];
  let collectibles = [];
  let sideProps = [];

  function readBest() {
    try { bestScore = Number.parseInt(localStorage.getItem(BEST_KEY) || '0', 10) || 0; } catch {}
    bestVal.textContent = bestScore.toLocaleString();
  }
  function saveBest(val) {
    if (val > bestScore) {
      bestScore = val;
      try { localStorage.setItem(BEST_KEY, String(bestScore)); } catch {}
    }
  }

  function resetWorld() {
    score = 0;
    distance = 0;
    runTime = 0;
    coins = 0;
    speed = 13;
    scrollZ = 0;
    lane = 1;
    laneX = 1;
    camX = 0;
    camBobY = 0;
    jumpY = 0;
    jumpVel = 0;
    slideTimer = 0;
    shieldActive = false;
    magnetTimer = 0;
    chaiTimer = 0;
    proctorGap = 2.6;
    invulnTimer = 0;
    shakeTimer = 0;
    caughtTimer = 0;
    spawnTimer = 0.8;
    propSpawnTimer = 0;
    obstacles = [];
    collectibles = [];
    floatingTexts = [];
    particles = [];
    sideProps = [];
    for (let z = 5; z <= MAX_Z; z += 5.2) {
      sideProps.push(makeSideProp(z, -1));
      sideProps.push(makeSideProp(z + 2.4, 1));
    }
    updateHUD();
  }

  const PROP_TYPES = ['tree', 'building', 'lamp', 'benchProp', 'cafe', 'sign'];
  function makeSideProp(z, side) {
    return { z, side, type: PROP_TYPES[Math.floor(Math.random() * PROP_TYPES.length)] };
  }

  // ---------- Perspective Projection ----------
  function project(worldX, worldY, worldZ) {
    const z = Math.max(0.7, worldZ);
    const scale = (CAMERA_DEPTH / z) * 465;
    const screenX = W / 2 + (worldX - camX) * scale;
    const groundY = HORIZON_Y + (2.55 / z) * 410 + camBobY;
    const screenY = groundY - worldY * scale;
    return { x: screenX, y: screenY, groundY, scale };
  }

  // ---------- Controls ----------
  function moveLeft() {
    if (mode !== 'playing') return;
    if (lane > 0) { lane -= 1; SFX.lane(); }
  }
  function moveRight() {
    if (mode !== 'playing') return;
    if (lane < 2) { lane += 1; SFX.lane(); }
  }
  function doJump() {
    if (mode !== 'playing') return;
    if (jumpY <= 0.02) {
      jumpVel = 8.9;
      slideTimer = 0;
      SFX.jump();
      const pr = project((laneX - 1) * LANE_SPACING, 0, PLAYER_Z);
      burstParticles(pr.x, pr.groundY, '#e2d1b3', 6);
    }
  }
  function doSlide() {
    if (mode !== 'playing') return;
    if (jumpY > 0.1) jumpVel = -13;
    slideTimer = 0.74;
    SFX.slide();
  }

  function togglePause() {
    if (mode === 'playing') {
      mode = 'paused';
      Audio?.pauseMusic();
      pauseOverlay.classList.remove('hidden');
    } else if (mode === 'paused') {
      mode = 'playing';
      Audio?.resumeMusic();
      pauseOverlay.classList.add('hidden');
      lastTs = performance.now();
    }
  }

  // ---------- Stage-Based Progressive Obstacle Spawning ----------
  const OBSTACLE_KINDS = [
    { type: 'bench', pass: 'jump', h: 0.68, w: 0.88 },
    { type: 'barrier', pass: 'jump', h: 0.74, w: 0.92 },
    { type: 'bicycle', pass: 'jump', h: 0.72, w: 0.9 },
    { type: 'dustbin', pass: 'dodge', h: 1.35, w: 0.64 },
    { type: 'noticeboard', pass: 'slide', h: 1.56, w: 0.96, clearBottom: 0.72 },
    { type: 'crates', pass: 'jump', h: 0.65, w: 0.8 }
  ];

  function getDifficultyStage() {
    if (runTime < 15) return { stage: 1, maxBlocked: 1, minInterval: 1.35, speedTarget: 13.5 + runTime * 0.18 };
    if (runTime < 45) return { stage: 2, maxBlocked: Math.random() < 0.35 ? 2 : 1, minInterval: 1.08, speedTarget: 16.2 + (runTime - 15) * 0.13 };
    if (runTime < 90) return { stage: 3, maxBlocked: Math.random() < 0.62 ? 2 : 1, minInterval: 0.86, speedTarget: 20.1 + (runTime - 45) * 0.1 };
    return { stage: 4, maxBlocked: 2, minInterval: 0.72, speedTarget: Math.min(29, 24.6 + (runTime - 90) * 0.05) };
  }

  function spawnWave() {
    const diff = getDifficultyStage();
    const lanePool = [0, 1, 2];
    const chosen = [];

    // Always reserve at least 1 reachable safe lane
    for (let i = 0; i < diff.maxBlocked; i++) {
      const idx = Math.floor(Math.random() * lanePool.length);
      chosen.push(lanePool.splice(idx, 1)[0]);
    }
    const safeLane = lanePool[0];

    for (const l of chosen) {
      let pool = OBSTACLE_KINDS;
      if (diff.stage === 1) {
        // Beginner-friendly first 15 seconds: simple jumpable/dodgeable obstacles
        pool = OBSTACLE_KINDS.filter((k) => k.type !== 'noticeboard');
      }
      const kind = pool[Math.floor(Math.random() * pool.length)];
      obstacles.push({ ...kind, lane: l, z: MAX_Z, hit: false });
    }

    // Golden coin arc in safe lane
    if (Math.random() < 0.88) {
      const coinCount = diff.stage >= 3 ? 5 : 4;
      for (let i = 0; i < coinCount; i++) {
        collectibles.push({ type: 'coin', lane: safeLane, z: MAX_Z - 3 + i * 2.1, y: 0.35, collected: false });
      }
    }

    // Occasional power-ups
    if (Math.random() < 0.25) {
      const pTypes = ['shield', 'magnet', 'chai'];
      collectibles.push({ type: pTypes[Math.floor(Math.random() * pTypes.length)], lane: safeLane, z: MAX_Z + 5.5, y: 0.56, collected: false });
    }
  }

  function addFloat(text, x, y, color = '#facc15') {
    floatingTexts.push({ text, x, y, color, life: 0.95 });
  }

  function burstParticles(x, y, color, count = 10) {
    for (let i = 0; i < count; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 60 + Math.random() * 170;
      particles.push({ x, y, vx: Math.cos(ang) * spd, vy: Math.sin(ang) * spd - 45, life: 0.45 + Math.random() * 0.28, size: 3 + Math.random() * 3.5, color });
    }
  }

  // ---------- Run Lifecycle (ALWAYS starts with lab heist intro!) ----------
  function startNewRun() {
    Audio?.unlock();
    startOverlay.classList.add('hidden');
    pauseOverlay.classList.add('hidden');
    gameOverOverlay.classList.add('hidden');
    touchControls.classList.add('active');
    resetWorld();
    readBest();
    introWhistlePlayed = false;
    introPickupPlayed = false;
    introStingPlayed = false;
    introTime = 0;
    mode = 'intro';
    hud.classList.add('hidden');
    skipIntroBtn.classList.remove('hidden');
    Audio?.playMusic('campus-intro', { restart: true, intensity: 0.1 });
    lastTs = performance.now();
  }

  function beginRunning() {
    if (mode === 'playing') return;
    mode = 'playing';
    skipIntroBtn.classList.add('hidden');
    hud.classList.remove('hidden');
    Audio?.playMusic('campus-chase', { restart: true, intensity: 0.05 });
    SFX.whistle();
    addFloat('RUN! PROCTOR BEHIND YOU!', W / 2, 130, '#facc15');
    lastTs = performance.now();
  }

  function triggerCaught() {
    mode = 'caught';
    caughtTimer = 0;
    shakeTimer = 0.55;
    proctorGap = 0.12;
    Audio?.stopMusic();
    SFX.hit();
    setTimeout(() => SFX.caught(), 280);
    const pr = project((laneX - 1) * LANE_SPACING, 0.5, PLAYER_Z);
    burstParticles(pr.x, pr.y, '#f43f5e', 18);
  }

  function showGameOver() {
    mode = 'gameover';
    touchControls.classList.remove('active');
    const final = Math.floor(score);
    saveBest(final);
    readBest();

    document.getElementById('finalScore').textContent = final.toLocaleString();
    document.getElementById('finalDist').textContent = `${Math.floor(distance)}m`;
    document.getElementById('finalCoins').textContent = coins.toLocaleString();
    document.getElementById('finalBest').textContent = bestScore.toLocaleString();
    document.getElementById('caughtQuip').textContent = QUIPS[Math.floor(Math.random() * QUIPS.length)];

    try { playerNameInput.value = localStorage.getItem(PLAYER_KEY) || ''; } catch {}
    submitBtn.disabled = false;
    submitStatus.textContent = '';
    submitStatus.className = 'submit-status';
    gameOverOverlay.classList.remove('hidden');
  }

  // ---------- Update ----------
  function updatePlaying(dt) {
    runTime += dt;
    const diff = getDifficultyStage();
    const speedBoost = chaiTimer > 0 ? 4.2 : 0;
    const targetSpeed = diff.speedTarget + speedBoost;
    speed += (targetSpeed - speed) * Math.min(1, dt * 1.4);

    // Sync chase soundtrack intensity smoothly with speed/stage
    Audio?.setIntensity(Math.min(1, (speed - 13) / 16));

    const dz = speed * dt;
    scrollZ += dz;
    distance += dz * 0.85;
    score += dz * (chaiTimer > 0 ? 2.4 : 1.2);
    animPhase += dt * (8 + speed * 0.25);

    if (jumpY <= 0.02 && slideTimer <= 0) {
      stepTimer -= dt;
      if (stepTimer <= 0) {
        SFX.step();
        stepTimer = Math.max(0.16, 0.34 - speed * 0.006);
      }
    }

    laneX += (lane - laneX) * Math.min(1, dt * 14);
    // Subtle third-person camera follow + jump/slide bob
    const targetCamX = (laneX - 1) * 0.36;
    camX += (targetCamX - camX) * Math.min(1, dt * 6);
    const targetBob = jumpY > 0.05 ? jumpY * 14 : (slideTimer > 0 ? -12 : 0);
    camBobY += (targetBob - camBobY) * Math.min(1, dt * 10);

    if (jumpY > 0 || jumpVel > 0) {
      jumpY += jumpVel * dt;
      jumpVel -= 25 * dt;
      if (jumpY <= 0) { jumpY = 0; jumpVel = 0; }
    }

    if (slideTimer > 0) slideTimer = Math.max(0, slideTimer - dt);
    if (magnetTimer > 0) magnetTimer = Math.max(0, magnetTimer - dt);
    if (chaiTimer > 0) chaiTimer = Math.max(0, chaiTimer - dt);
    if (invulnTimer > 0) invulnTimer = Math.max(0, invulnTimer - dt);
    if (shakeTimer > 0) shakeTimer = Math.max(0, shakeTimer - dt);

    // Proctor gradually drops back during clean running
    proctorGap = Math.min(2.7, proctorGap + dt * 0.14);

    // Spawners
    spawnTimer -= dt;
    if (spawnTimer <= 0) {
      spawnWave();
      spawnTimer = diff.minInterval + Math.random() * 0.22;
    }

    propSpawnTimer -= dt;
    if (propSpawnTimer <= 0) {
      sideProps.push(makeSideProp(MAX_Z + 4, -1));
      sideProps.push(makeSideProp(MAX_Z + 4, 1));
      propSpawnTimer = Math.max(0.22, 4.9 / speed);
    }

    for (const p of sideProps) p.z -= dz;
    sideProps = sideProps.filter((p) => p.z > 0.9);

    for (const o of obstacles) {
      o.z -= dz;
      if (!o.hit && o.z > PLAYER_Z - 0.72 && o.z < PLAYER_Z + 0.65) {
        if (Math.abs(o.lane - laneX) < 0.44) {
          let cleared = false;
          if (o.pass === 'jump' && jumpY > 0.44) cleared = true;
          if (o.pass === 'slide' && slideTimer > 0.04) cleared = true;
          if (!cleared) {
            o.hit = true;
            handleObstacleHit();
          }
        }
      }
    }
    obstacles = obstacles.filter((o) => o.z > 0.9);

    for (const c of collectibles) {
      c.z -= dz;
      if (c.collected) continue;
      const dx = c.lane - laneX;
      if (c.type === 'coin' && magnetTimer > 0 && c.z < 16 && c.z > 2.2) {
        c.lane -= dx * Math.min(1, dt * 11);
      }
      if (c.z > PLAYER_Z - 0.85 && c.z < PLAYER_Z + 0.95 && Math.abs(c.lane - laneX) < 0.56) {
        c.collected = true;
        const pr = project((c.lane - 1) * LANE_SPACING, 0.5 + jumpY, PLAYER_Z);
        if (c.type === 'coin') {
          coins += 1;
          score += chaiTimer > 0 ? 40 : 20;
          SFX.coin();
          burstParticles(pr.x, pr.y, '#facc15', 5);
        } else {
          SFX.powerup();
          if (c.type === 'shield') {
            shieldActive = true;
            addFloat('SHIELD ON!', pr.x, pr.y - 36, '#38bdf8');
            burstParticles(pr.x, pr.y, '#38bdf8', 12);
          } else if (c.type === 'magnet') {
            magnetTimer = 8;
            addFloat('COIN MAGNET!', pr.x, pr.y - 36, '#fb7185');
            burstParticles(pr.x, pr.y, '#fb7185', 12);
          } else if (c.type === 'chai') {
            chaiTimer = 7;
            addFloat('2× CHAI BOOST!', pr.x, pr.y - 36, '#facc15');
            burstParticles(pr.x, pr.y, '#facc15', 12);
          }
        }
      }
    }
    collectibles = collectibles.filter((c) => !c.collected && c.z > 1.0);

    updateParticles(dt);
    updateHUD();
  }

  function handleObstacleHit() {
    if (invulnTimer > 0) return;
    const pr = project((laneX - 1) * LANE_SPACING, 0.4, PLAYER_Z);
    if (shieldActive) {
      shieldActive = false;
      invulnTimer = 1.05;
      shakeTimer = 0.25;
      SFX.shieldBreak();
      addFloat('SHIELD SAVED!', pr.x, pr.y - 45, '#38bdf8');
      burstParticles(pr.x, pr.y, '#38bdf8', 16);
      return;
    }
    if (proctorGap > 1.35) {
      proctorGap = 0.72;
      invulnTimer = 1.1;
      shakeTimer = 0.35;
      SFX.hit();
      addFloat('STUMBLE! PROCTOR CLOSER!', W / 2, 165, '#fb7185');
      burstParticles(pr.x, pr.y, '#fb923c', 12);
    } else {
      triggerCaught();
    }
  }

  function updateParticles(dt) {
    for (const p of particles) { p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 360 * dt; p.life -= dt; }
    particles = particles.filter((p) => p.life > 0);
    for (const f of floatingTexts) { f.y -= 38 * dt; f.life -= dt; }
    floatingTexts = floatingTexts.filter((f) => f.life > 0);
  }

  function updateHUD() {
    scoreVal.textContent = Math.floor(score).toLocaleString();
    coinVal.textContent = coins.toLocaleString();
    const zIdx = Math.floor(distance / 130) % ZONES.length;
    zoneBadge.textContent = ZONES[zIdx].name;

    const chips = [];
    if (shieldActive) chips.push('<span class="pu-chip">🛡 Shield Ready</span>');
    if (magnetTimer > 0) chips.push(`<span class="pu-chip magnet">🧲 Magnet ${Math.ceil(magnetTimer)}s</span>`);
    if (chaiTimer > 0) chips.push(`<span class="pu-chip chai">☕ 2× Chai ${Math.ceil(chaiTimer)}s</span>`);
    powerupBar.innerHTML = chips.join('');
  }

  // =========================================================================
  // RENDERING: 5-Scene Automatic Computer Lab Heist Intro (~5.4s)
  // =========================================================================
  function drawLabIntro(t) {
    ctx.save();
    const wallGrad = ctx.createLinearGradient(0, 0, 0, H);
    wallGrad.addColorStop(0, '#dbeafe'); wallGrad.addColorStop(1, '#bfdbfe');
    ctx.fillStyle = wallGrad; ctx.fillRect(0, 0, W, H);

    ctx.fillStyle = '#94a3b8'; ctx.fillRect(0, 385, W, 155);
    ctx.strokeStyle = 'rgba(255,255,255,0.28)'; ctx.lineWidth = 2;
    for (let x = 0; x < W; x += 72) { ctx.beginPath(); ctx.moveTo(x, 385); ctx.lineTo(x - 60, H); ctx.stroke(); }
    for (let y = 385; y < H; y += 36) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }

    for (let i = 0; i < 3; i++) {
      const wx = 70 + i * 240;
      ctx.fillStyle = '#7dd3fc'; ctx.fillRect(wx, 70, 150, 120);
      ctx.fillStyle = '#4ade80'; ctx.fillRect(wx, 160, 150, 30);
      ctx.strokeStyle = '#334155'; ctx.lineWidth = 6; ctx.strokeRect(wx, 70, 150, 120);
      ctx.beginPath(); ctx.moveTo(wx + 75, 70); ctx.lineTo(wx + 75, 190); ctx.moveTo(wx, 130); ctx.lineTo(wx + 150, 130); ctx.stroke();
    }

    ctx.fillStyle = '#1e293b'; roundRect(ctx, 290, 14, 380, 44, 10, true, false);
    ctx.strokeStyle = '#00e5ff'; ctx.lineWidth = 2.5; roundRect(ctx, 290, 14, 380, 44, 10, false, true);
    ctx.fillStyle = '#f8fafc'; ctx.font = 'bold 20px "Segoe UI", sans-serif'; ctx.textAlign = 'center';
    ctx.fillText('COMPUTER LAB — BLOCK C', W / 2, 43);

    ctx.fillStyle = '#0f172a'; ctx.fillRect(830, 195, 95, 195);
    ctx.fillStyle = '#16a34a'; roundRect(ctx, 840, 158, 76, 28, 6, true, false);
    ctx.fillStyle = '#fff'; ctx.font = 'bold 14px "Segoe UI", sans-serif'; ctx.fillText('EXIT →', 878, 177);

    [90, 290, 500].forEach((dx, idx) => {
      ctx.fillStyle = '#8b5a2b'; ctx.fillRect(dx, 305, 160, 18);
      ctx.fillStyle = '#475569'; ctx.fillRect(dx + 12, 323, 12, 70); ctx.fillRect(dx + 136, 323, 12, 70);
      ctx.fillStyle = '#1e293b'; ctx.fillRect(dx + 46, 297, 68, 8);
      ctx.fillStyle = '#334155'; ctx.fillRect(dx + 58, 340, 44, 10); ctx.fillRect(dx + 76, 350, 8, 42);
      if (!(idx === 1 && t >= 1.35)) drawMiniMonitor(dx + 80, 274, 62, 44, false);
    });

    // Synchronized audio cues
    if (t >= 1.35 && !introPickupPlayed) { introPickupPlayed = true; SFX.pickup(); }
    if (t >= 2.3 && !introStingPlayed) { introStingPlayed = true; SFX.sting(); }
    if (t >= 2.65 && !introWhistlePlayed) { introWhistlePlayed = true; SFX.whistle(); }

    let studentX = 365, hasMonitor = false, panic = false, runAmt = 0;
    if (t < 1.2) { studentX = 200 + (t / 1.2) * 165; runAmt = Math.sin(t * 10); }
    else if (t < 2.3) { studentX = 365; hasMonitor = t >= 1.35; }
    else if (t < 3.65) { studentX = 365 + Math.sin(t * 32) * 3; hasMonitor = true; panic = true; }
    else { const p = (t - 3.65) / 1.15; studentX = 365 + p * 560; hasMonitor = true; panic = true; runAmt = Math.sin(t * 22); }

    drawIntroStudent(studentX, 390, hasMonitor, panic, runAmt, t);

    if (t >= 2.3) {
      const enter = Math.min(1, (t - 2.3) / 0.3);
      const chase = t > 3.65 ? (t - 3.65) / 1.15 * 520 : 0;
      const p1x = -40 + enter * 195 + chase;
      const p2x = -120 + enter * 190 + chase * 0.92;
      drawIntroProctor(p2x, 392, false, t, Math.sin(t * 18 + 1));
      drawIntroProctor(p1x, 396, true, t, t > 3.65 ? Math.sin(t * 20) : 0);

      if (t >= 2.55 && t < 3.85) {
        ctx.fillStyle = '#fef08a'; ctx.strokeStyle = '#dc2626'; ctx.lineWidth = 3;
        roundRect(ctx, p1x + 28, 210, 146, 42, 12, true, true);
        ctx.fillStyle = '#991b1b'; ctx.font = 'bold 18px "Segoe UI", sans-serif';
        ctx.fillText('TWEEET! HEY!', p1x + 101, 237);
        for (let r = 0; r < 3; r++) {
          const rad = 14 + ((t * 95 + r * 20) % 58);
          ctx.strokeStyle = `rgba(250, 204, 21, ${Math.max(0, 1 - rad / 72)})`;
          ctx.lineWidth = 3;
          ctx.beginPath(); ctx.arc(p1x + 36, 290, rad, -0.7, 0.7); ctx.stroke();
        }
      }
    }

    if (t >= 1.4 && t < 2.25) {
      ctx.fillStyle = '#0f172a'; roundRect(ctx, studentX - 88, 175, 176, 36, 10, true, false);
      ctx.fillStyle = '#facc15'; ctx.font = 'bold 15px "Segoe UI", sans-serif'; ctx.fillText('Just borrowing this...', studentX, 198);
    }
    if (panic && t < 3.75) {
      ctx.fillStyle = '#7f1d1d'; roundRect(ctx, studentX - 66, 175, 132, 34, 10, true, false);
      ctx.fillStyle = '#fff'; ctx.font = 'bold 16px "Segoe UI", sans-serif'; ctx.fillText('OH NO!! RUN!', studentX, 197);
    }

    let caption = 'Scene 1: A quiet day in the university computer lab...';
    if (t >= 1.2 && t < 2.3) caption = 'Scene 2: Our hero spots a shiny desktop monitor!';
    else if (t >= 2.3 && t < 3.65) caption = 'Scene 3: Two proctors blow the whistle!';
    else if (t >= 3.65) caption = 'Scene 4: Dash for the campus courtyard!';

    ctx.fillStyle = 'rgba(7, 11, 26, 0.8)'; roundRect(ctx, 20, H - 52, Math.min(620, W - 180), 36, 10, true, false);
    ctx.fillStyle = '#f8fafc'; ctx.textAlign = 'left'; ctx.font = '600 14px "Segoe UI", sans-serif';
    ctx.fillText(caption, 36, H - 29);

    if (t > 4.75) {
      const wipe = Math.min(1, (t - 4.75) / 0.6);
      ctx.fillStyle = '#070b1a'; ctx.fillRect(0, 0, W * wipe, H);
    }
    ctx.restore();
  }

  function drawMiniMonitor(cx, cy, mw, mh, glowing) {
    ctx.fillStyle = '#1e293b'; roundRect(ctx, cx - mw / 2, cy - mh / 2, mw, mh, 5, true, false);
    ctx.fillStyle = glowing ? '#00e5ff' : '#38bdf8';
    ctx.fillRect(cx - mw / 2 + 5, cy - mh / 2 + 5, mw - 10, mh - 12);
    ctx.fillStyle = '#475569';
    ctx.fillRect(cx - 5, cy + mh / 2, 10, 10);
    ctx.fillRect(cx - 16, cy + mh / 2 + 8, 32, 5);
  }

  function drawIntroStudent(x, y, hasMonitor, panic, runAmt, t) {
    ctx.save(); ctx.translate(x, y);
    ctx.fillStyle = 'rgba(0,0,0,0.22)'; ctx.beginPath(); ctx.ellipse(0, 0, 28, 8, 0, 0, Math.PI * 2); ctx.fill();
    const swing = runAmt * 20;
    ctx.lineCap = 'round'; ctx.strokeStyle = '#334155'; ctx.lineWidth = 13;
    ctx.beginPath(); ctx.moveTo(-6, -48); ctx.lineTo(-10 - swing, -8); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(6, -48); ctx.lineTo(10 + swing, -8); ctx.stroke();
    ctx.fillStyle = '#f8fafc';
    roundRect(ctx, -20 - swing, -10, 24, 10, 4, true, false);
    roundRect(ctx, 2 + swing, -10, 24, 10, 4, true, false);
    ctx.fillStyle = '#5c4b3c'; roundRect(ctx, -28, -94, 18, 42, 6, true, false);
    ctx.fillStyle = '#1e293b'; roundRect(ctx, -20, -98, 40, 54, 12, true, false);
    ctx.fillStyle = '#0f172a'; roundRect(ctx, -18, -102, 36, 12, 6, true, false);
    ctx.fillStyle = '#f1c29b'; ctx.beginPath(); ctx.arc(2, -120, 21, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#181414'; ctx.beginPath(); ctx.arc(0, -127, 21, Math.PI, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.moveTo(-21, -126); ctx.lineTo(-14, -142); ctx.lineTo(12, -144); ctx.lineTo(22, -127); ctx.fill();
    ctx.fillStyle = '#261e1d'; ctx.beginPath(); ctx.arc(3, -113, 18, 0.25, Math.PI - 0.25); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(10, -122, panic ? 5 : 3.5, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#0f172a'; ctx.beginPath(); ctx.arc(11, -122, 2, 0, Math.PI * 2); ctx.fill();
    if (panic) {
      ctx.fillStyle = '#38bdf8';
      ctx.beginPath(); ctx.arc(-20, -138 + ((t * 45) % 14), 4, 0, Math.PI * 2); ctx.fill();
    }
    if (hasMonitor) {
      ctx.strokeStyle = '#1e293b'; ctx.lineWidth = 10;
      ctx.beginPath(); ctx.moveTo(-12, -90); ctx.lineTo(-18, -142); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(14, -90); ctx.lineTo(22, -142); ctx.stroke();
      drawMiniMonitor(2, -166, 62, 42, true);
    } else {
      ctx.strokeStyle = '#1e293b'; ctx.lineWidth = 10;
      ctx.beginPath(); ctx.moveTo(12, -88); ctx.lineTo(26, -64 + swing * 0.4); ctx.stroke();
    }
    ctx.restore();
  }

  function drawIntroProctor(x, y, main, t, runAmt) {
    ctx.save(); ctx.translate(x, y);
    ctx.fillStyle = 'rgba(0,0,0,0.22)'; ctx.beginPath(); ctx.ellipse(0, 0, 28, 8, 0, 0, Math.PI * 2); ctx.fill();
    const swing = runAmt * 18;
    ctx.strokeStyle = '#d6c3a5'; ctx.lineWidth = 15; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(-7, -48); ctx.lineTo(-12 - swing, -8); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(7, -48); ctx.lineTo(12 + swing, -8); ctx.stroke();
    ctx.fillStyle = '#3f2e21';
    roundRect(ctx, -20 - swing, -10, 22, 10, 4, true, false);
    roundRect(ctx, 2 + swing, -10, 22, 10, 4, true, false);
    ctx.fillStyle = '#e6d5b8'; roundRect(ctx, -22, -100, 44, 62, 10, true, false);
    ctx.fillStyle = main ? '#1e3a8a' : '#334155'; roundRect(ctx, -21, -98, 42, 44, 9, true, false);
    ctx.strokeStyle = '#ef4444'; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.moveTo(-8, -98); ctx.lineTo(0, -76); ctx.lineTo(8, -98); ctx.stroke();
    ctx.fillStyle = '#fff'; ctx.fillRect(-7, -76, 14, 16);
    ctx.fillStyle = '#38bdf8'; ctx.fillRect(-5, -74, 10, 6);
    ctx.fillStyle = '#e8b38c'; ctx.beginPath(); ctx.arc(2, -120, main ? 22 : 19, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#0f172a'; ctx.lineWidth = 2.5; ctx.strokeRect(2, -128, 12, 9);
    ctx.fillStyle = '#1f1612'; ctx.fillRect(-2, -112, 18, 6);
    ctx.fillStyle = '#1e293b'; roundRect(ctx, -20, -144, 42, 16, 6, true, false);
    ctx.fillRect(-10, -132, 36, 5);
    ctx.fillStyle = '#facc15'; ctx.beginPath(); ctx.arc(2, -137, 4, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#e6d5b8'; ctx.lineWidth = 10;
    ctx.beginPath(); ctx.moveTo(14, -88); ctx.lineTo(36, -104 + Math.sin(t * 14) * 5); ctx.stroke();
    ctx.restore();
  }

  // =========================================================================
  // RENDERING: Elevated Pseudo-3D Campus Runner
  // =========================================================================
  function renderGame() {
    const zIdx = Math.floor(distance / 130) % ZONES.length;
    const zone = ZONES[zIdx];

    ctx.save();
    if (shakeTimer > 0) ctx.translate((Math.random() - 0.5) * 10, (Math.random() - 0.5) * 8);

    // Sky
    const sky = ctx.createLinearGradient(0, 0, 0, HORIZON_Y + camBobY + 4);
    sky.addColorStop(0, zone.skyTop); sky.addColorStop(0.55, zone.skyMid); sky.addColorStop(1, zone.skyBot);
    ctx.fillStyle = sky; ctx.fillRect(0, 0, W, HORIZON_Y + camBobY + 6);

    // Sun glow
    ctx.fillStyle = 'rgba(255, 248, 200, 0.88)';
    ctx.beginPath(); ctx.arc(760, 62, 28, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(255, 248, 200, 0.22)';
    ctx.beginPath(); ctx.arc(760, 62, 54, 0, Math.PI * 2); ctx.fill();

    // Clouds
    ctx.fillStyle = 'rgba(255,255,255,0.68)';
    for (let i = 0; i < 4; i++) {
      const cx = ((i * 290 + scrollZ * 0.35) % (W + 180)) - 90;
      const cy = 42 + (i % 2) * 26;
      ctx.beginPath(); ctx.arc(cx, cy, 20, 0, Math.PI * 2); ctx.arc(cx + 22, cy - 6, 24, 0, Math.PI * 2); ctx.arc(cx + 44, cy, 18, 0, Math.PI * 2); ctx.fill();
    }

    const hz = HORIZON_Y + camBobY;
    // Distant mountains
    ctx.fillStyle = zone.mtn1;
    ctx.beginPath(); ctx.moveTo(0, hz);
    ctx.lineTo(130, hz - 66); ctx.lineTo(250, hz - 34); ctx.lineTo(410, hz - 78);
    ctx.lineTo(580, hz - 40); ctx.lineTo(740, hz - 72); ctx.lineTo(900, hz - 38);
    ctx.lineTo(W, hz - 56); ctx.lineTo(W, hz); ctx.closePath(); ctx.fill();

    ctx.fillStyle = zone.mtn2;
    ctx.beginPath(); ctx.moveTo(0, hz);
    ctx.lineTo(95, hz - 36); ctx.lineTo(220, hz - 20); ctx.lineTo(360, hz - 48);
    ctx.lineTo(520, hz - 22); ctx.lineTo(690, hz - 44); ctx.lineTo(845, hz - 24);
    ctx.lineTo(W, hz - 36); ctx.lineTo(W, hz); ctx.closePath(); ctx.fill();

    // Distant university clock tower
    const towerX = W / 2 - camX * 14;
    ctx.fillStyle = zone.bldg;
    ctx.fillRect(towerX - 20, hz - 62, 40, 62);
    ctx.beginPath(); ctx.moveTo(towerX - 25, hz - 62); ctx.lineTo(towerX, hz - 86); ctx.lineTo(towerX + 25, hz - 62); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#fef3c7'; ctx.beginPath(); ctx.arc(towerX, hz - 42, 7, 0, Math.PI * 2); ctx.fill();

    // Ground stripes & wide perspective road
    for (let i = 28; i >= 1; i--) {
      const zNear = (i * 2) - (scrollZ % 2);
      const zFar = zNear + 2;
      if (zFar < 1.2) continue;
      const p1 = project(0, 0, Math.max(1.2, zNear));
      const p2 = project(0, 0, zFar);
      const stripe = (Math.floor(scrollZ / 2) + i) % 2 === 0;
      ctx.fillStyle = stripe ? zone.grass1 : zone.grass2;
      ctx.fillRect(0, p2.groundY, W, p1.groundY - p2.groundY + 2);

      const rwNear = 1.9 * p1.scale, rwFar = 1.9 * p2.scale;
      ctx.fillStyle = stripe ? zone.road1 : zone.road2;
      ctx.beginPath();
      ctx.moveTo(p2.x - rwFar, p2.groundY); ctx.lineTo(p2.x + rwFar, p2.groundY);
      ctx.lineTo(p1.x + rwNear, p1.groundY + 2); ctx.lineTo(p1.x - rwNear, p1.groundY + 2);
      ctx.closePath(); ctx.fill();

      // Curb edges
      const cNear = 0.13 * p1.scale, cFar = 0.13 * p2.scale;
      ctx.fillStyle = stripe ? '#f5efe6' : '#d6cdc0';
      ctx.beginPath(); ctx.moveTo(p2.x - rwFar - cFar, p2.groundY); ctx.lineTo(p2.x - rwFar, p2.groundY); ctx.lineTo(p1.x - rwNear, p1.groundY + 2); ctx.lineTo(p1.x - rwNear - cNear, p1.groundY + 2); ctx.fill();
      ctx.beginPath(); ctx.moveTo(p2.x + rwFar, p2.groundY); ctx.lineTo(p2.x + rwFar + cFar, p2.groundY); ctx.lineTo(p1.x + rwNear + cNear, p1.groundY + 2); ctx.lineTo(p1.x + rwNear, p1.groundY + 2); ctx.fill();
    }

    // Clear 3-lane guide dividers
    ctx.strokeStyle = 'rgba(255,255,255,0.48)';
    ctx.setLineDash([14, 16]);
    for (const divX of [-LANE_SPACING * 0.5, LANE_SPACING * 0.5]) {
      const a = project(divX, 0, MAX_Z);
      const b = project(divX, 0, 1.8);
      ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
    }
    ctx.setLineDash([]);

    // Depth-sorted entities
    const drawList = [];
    for (const p of sideProps) drawList.push({ z: p.z, kind: 'prop', obj: p });
    for (const o of obstacles) drawList.push({ z: o.z, kind: 'obs', obj: o });
    for (const c of collectibles) if (!c.collected) drawList.push({ z: c.z, kind: 'col', obj: c });
    drawList.sort((a, b) => b.z - a.z);

    let playerDrawn = false;
    for (const item of drawList) {
      if (!playerDrawn && item.z < PLAYER_Z) {
        drawRunnerCharacter();
        playerDrawn = true;
      }
      if (item.kind === 'prop') drawSideProp(item.obj, zone);
      else if (item.kind === 'obs') drawObstacle(item.obj);
      else drawCollectible(item.obj);
    }
    if (!playerDrawn) drawRunnerCharacter();

    // Chasing proctor in foreground (low & cleanly framed behind runner)
    drawChasingProctor();

    // Particles
    for (const p of particles) {
      ctx.globalAlpha = Math.max(0, p.life);
      ctx.fillStyle = p.color;
      ctx.beginPath(); ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2); ctx.fill();
    }
    ctx.globalAlpha = 1;

    // Floating text
    ctx.textAlign = 'center';
    for (const f of floatingTexts) {
      ctx.globalAlpha = Math.min(1, f.life * 1.4);
      ctx.font = 'bold 19px "Segoe UI", sans-serif';
      ctx.strokeStyle = '#070b1a'; ctx.lineWidth = 4;
      ctx.strokeText(f.text, f.x, f.y);
      ctx.fillStyle = f.color; ctx.fillText(f.text, f.x, f.y);
    }
    ctx.globalAlpha = 1;

    if (mode === 'caught') {
      ctx.fillStyle = 'rgba(244, 63, 94, 0.24)'; ctx.fillRect(0, 0, W, H);
      ctx.font = '900 54px "Segoe UI", sans-serif';
      ctx.strokeStyle = '#070b1a'; ctx.lineWidth = 8;
      ctx.strokeText('CAUGHT!', W / 2, H / 2 - 20);
      ctx.fillStyle = '#fff'; ctx.fillText('CAUGHT!', W / 2, H / 2 - 20);
    }
    ctx.restore();
  }

  function drawSideProp(p, zone) {
    // Pushed further outside road edges so buildings never cover lanes or runner
    const worldX = p.side * 3.95;
    const pr = project(worldX, 0, p.z);
    const s = pr.scale;
    if (s < 5) return;

    ctx.save(); ctx.translate(pr.x, pr.groundY);
    if (p.type === 'tree') {
      ctx.fillStyle = '#6b4226'; ctx.fillRect(-0.14 * s, -1.25 * s, 0.28 * s, 1.25 * s);
      ctx.fillStyle = '#2e7d32'; ctx.beginPath(); ctx.arc(0, -1.6 * s, 0.72 * s, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#4caf50'; ctx.beginPath(); ctx.arc(-0.18 * s, -1.82 * s, 0.44 * s, 0, Math.PI * 2); ctx.fill();
    } else if (p.type === 'building') {
      const bw = 2.4 * s, bh = 2.6 * s;
      ctx.fillStyle = zone.bldg; ctx.fillRect(-bw / 2, -bh, bw, bh);
      ctx.fillStyle = zone.bldgTrim; ctx.fillRect(-bw / 2, -bh, bw, 0.2 * s);
      ctx.fillStyle = '#bae6fd';
      for (let row = 0; row < 2; row++) {
        for (let col = -1; col <= 1; col++) {
          ctx.fillRect(col * 0.65 * s - 0.16 * s, -bh + (0.55 + row * 0.9) * s, 0.34 * s, 0.5 * s);
        }
      }
      ctx.fillStyle = '#7e22ce';
      ctx.fillRect(p.side < 0 ? bw / 2 - 0.32 * s : -bw / 2, -1.85 * s, 0.28 * s, 0.85 * s);
    } else if (p.type === 'lamp') {
      ctx.fillStyle = '#1e293b'; ctx.fillRect(-0.06 * s, -2.0 * s, 0.12 * s, 2.0 * s);
      ctx.fillStyle = '#fef08a'; ctx.beginPath(); ctx.arc(0, -2.05 * s, 0.2 * s, 0, Math.PI * 2); ctx.fill();
    } else if (p.type === 'cafe') {
      ctx.fillStyle = '#78350f'; ctx.fillRect(-0.05 * s, -1.3 * s, 0.1 * s, 1.3 * s);
      ctx.fillStyle = p.side < 0 ? '#ef4444' : '#0284c7';
      ctx.beginPath(); ctx.moveTo(-0.9 * s, -1.1 * s); ctx.lineTo(0, -1.65 * s); ctx.lineTo(0.9 * s, -1.1 * s); ctx.closePath(); ctx.fill();
    } else if (p.type === 'sign') {
      ctx.fillStyle = '#334155'; ctx.fillRect(-0.06 * s, -1.35 * s, 0.12 * s, 1.35 * s);
      ctx.fillStyle = '#1e3a8a'; roundRect(ctx, -0.58 * s, -1.55 * s, 1.16 * s, 0.55 * s, 0.08 * s, true, false);
      ctx.fillStyle = '#facc15'; ctx.fillRect(-0.42 * s, -1.34 * s, 0.84 * s, 0.12 * s);
    } else {
      ctx.fillStyle = '#b45309'; ctx.fillRect(-0.55 * s, -0.52 * s, 1.1 * s, 0.2 * s);
      ctx.fillStyle = '#1f2937'; ctx.fillRect(-0.45 * s, -0.32 * s, 0.12 * s, 0.32 * s); ctx.fillRect(0.33 * s, -0.32 * s, 0.12 * s, 0.32 * s);
    }
    ctx.restore();
  }

  function drawObstacle(o) {
    const worldX = (o.lane - 1) * LANE_SPACING;
    const pr = project(worldX, 0, o.z);
    const s = pr.scale;
    if (s < 4) return;
    ctx.save(); ctx.translate(pr.x, pr.groundY);
    ctx.fillStyle = 'rgba(0,0,0,0.28)'; ctx.beginPath(); ctx.ellipse(0, 0, 0.45 * s, 0.1 * s, 0, 0, Math.PI * 2); ctx.fill();

    if (o.type === 'bench') {
      ctx.fillStyle = '#1f2937'; ctx.fillRect(-0.42 * s, -0.36 * s, 0.09 * s, 0.36 * s); ctx.fillRect(0.33 * s, -0.36 * s, 0.09 * s, 0.36 * s);
      ctx.fillStyle = '#d97706'; ctx.fillRect(-0.48 * s, -0.44 * s, 0.96 * s, 0.16 * s);
      ctx.fillStyle = '#b45309'; ctx.fillRect(-0.48 * s, -0.7 * s, 0.96 * s, 0.22 * s);
    } else if (o.type === 'barrier') {
      ctx.fillStyle = '#475569'; ctx.fillRect(-0.42 * s, -0.5 * s, 0.09 * s, 0.5 * s); ctx.fillRect(0.33 * s, -0.5 * s, 0.09 * s, 0.5 * s);
      ctx.fillStyle = '#ffffff'; ctx.fillRect(-0.48 * s, -0.74 * s, 0.96 * s, 0.32 * s);
      ctx.fillStyle = '#dc2626';
      for (let i = -2; i <= 1; i++) ctx.fillRect((i * 0.23) * s, -0.74 * s, 0.12 * s, 0.32 * s);
    } else if (o.type === 'dustbin') {
      ctx.fillStyle = '#15803d'; roundRect(ctx, -0.34 * s, -1.14 * s, 0.68 * s, 1.14 * s, 0.08 * s, true, false);
      ctx.fillStyle = '#22c55e'; roundRect(ctx, -0.38 * s, -1.28 * s, 0.76 * s, 0.2 * s, 0.06 * s, true, false);
      ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(0, -0.6 * s, 0.14 * s, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#15803d'; ctx.beginPath(); ctx.arc(0, -0.6 * s, 0.07 * s, 0, Math.PI * 2); ctx.fill();
    } else if (o.type === 'noticeboard') {
      ctx.fillStyle = '#334155'; ctx.fillRect(-0.48 * s, -1.55 * s, 0.1 * s, 1.55 * s); ctx.fillRect(0.38 * s, -1.55 * s, 0.1 * s, 1.55 * s);
      ctx.fillStyle = '#7c2d12'; ctx.fillRect(-0.5 * s, -1.55 * s, 1.0 * s, 0.78 * s);
      ctx.fillStyle = '#fef3c7'; ctx.fillRect(-0.42 * s, -1.45 * s, 0.84 * s, 0.56 * s);
      ctx.fillStyle = '#dc2626'; ctx.font = `bold ${Math.max(8, Math.floor(0.24 * s))}px sans-serif`; ctx.textAlign = 'center';
      ctx.fillText('SLIDE ↓', 0, -1.1 * s);
    } else if (o.type === 'bicycle') {
      ctx.strokeStyle = '#0284c7'; ctx.lineWidth = Math.max(2, 0.06 * s);
      ctx.beginPath(); ctx.arc(-0.26 * s, -0.22 * s, 0.2 * s, 0, Math.PI * 2); ctx.stroke();
      ctx.beginPath(); ctx.arc(0.26 * s, -0.22 * s, 0.2 * s, 0, Math.PI * 2); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(-0.26 * s, -0.22 * s); ctx.lineTo(0, -0.52 * s); ctx.lineTo(0.26 * s, -0.22 * s); ctx.moveTo(0, -0.52 * s); ctx.lineTo(-0.18 * s, -0.68 * s); ctx.stroke();
    } else {
      ctx.fillStyle = '#92400e'; ctx.fillRect(-0.38 * s, -0.64 * s, 0.76 * s, 0.64 * s);
      ctx.strokeStyle = '#fbbf24'; ctx.lineWidth = Math.max(1.5, 0.05 * s); ctx.strokeRect(-0.34 * s, -0.6 * s, 0.68 * s, 0.56 * s);
    }
    ctx.restore();
  }

  function drawCollectible(c) {
    const worldX = (c.lane - 1) * LANE_SPACING;
    const bob = Math.sin(animPhase * 0.7 + c.z) * 0.08;
    const pr = project(worldX, c.y + bob, c.z);
    const s = pr.scale;
    if (s < 3.5) return;
    ctx.save(); ctx.translate(pr.x, pr.y);
    if (c.type === 'coin') {
      const spin = Math.abs(Math.cos(animPhase * 0.65 + c.z * 0.5));
      ctx.fillStyle = '#facc15'; ctx.strokeStyle = '#ca8a04'; ctx.lineWidth = Math.max(1.5, 0.04 * s);
      ctx.beginPath(); ctx.ellipse(0, 0, Math.max(2, 0.22 * s * spin), 0.22 * s, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      if (spin > 0.45) { ctx.fillStyle = '#fef9c3'; ctx.beginPath(); ctx.ellipse(-0.04 * s * spin, -0.05 * s, 0.06 * s * spin, 0.06 * s, 0, 0, Math.PI * 2); ctx.fill(); }
    } else if (c.type === 'shield') {
      ctx.fillStyle = 'rgba(56, 189, 248, 0.35)'; ctx.beginPath(); ctx.arc(0, 0, 0.36 * s, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#0284c7'; ctx.strokeStyle = '#7dd3fc'; ctx.lineWidth = Math.max(2, 0.05 * s);
      ctx.beginPath(); ctx.moveTo(0, -0.26 * s); ctx.lineTo(0.22 * s, -0.14 * s); ctx.lineTo(0.16 * s, 0.14 * s); ctx.lineTo(0, 0.28 * s); ctx.lineTo(-0.16 * s, 0.14 * s); ctx.lineTo(-0.22 * s, -0.14 * s); ctx.closePath(); ctx.fill(); ctx.stroke();
    } else if (c.type === 'magnet') {
      ctx.fillStyle = 'rgba(251, 113, 133, 0.32)'; ctx.beginPath(); ctx.arc(0, 0, 0.36 * s, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#ef4444'; ctx.lineWidth = Math.max(3, 0.12 * s);
      ctx.beginPath(); ctx.arc(0, -0.04 * s, 0.17 * s, Math.PI, 0, true); ctx.stroke();
      ctx.fillStyle = '#e2e8f0'; ctx.fillRect(-0.22 * s, -0.22 * s, 0.12 * s, 0.14 * s); ctx.fillRect(0.1 * s, -0.22 * s, 0.12 * s, 0.14 * s);
    } else if (c.type === 'chai') {
      ctx.fillStyle = 'rgba(250, 204, 21, 0.32)'; ctx.beginPath(); ctx.arc(0, 0, 0.36 * s, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#f8fafc'; roundRect(ctx, -0.18 * s, -0.14 * s, 0.34 * s, 0.32 * s, 0.06 * s, true, false);
      ctx.fillStyle = '#92400e'; ctx.fillRect(-0.14 * s, -0.1 * s, 0.26 * s, 0.09 * s);
    }
    ctx.restore();
  }

  function drawRunnerCharacter() {
    const worldX = (laneX - 1) * LANE_SPACING;
    const pr = project(worldX, jumpY, PLAYER_Z);
    const groundPr = project(worldX, 0, PLAYER_Z);
    const s = pr.scale * 0.92; // compact, clearly framed character scale

    const shadowScale = Math.max(0.42, 1 - jumpY * 0.3);
    ctx.fillStyle = 'rgba(0,0,0,0.34)';
    ctx.beginPath(); ctx.ellipse(groundPr.x, groundPr.groundY, 0.36 * s * shadowScale, 0.09 * s * shadowScale, 0, 0, Math.PI * 2); ctx.fill();

    if (invulnTimer > 0 && Math.floor(invulnTimer * 16) % 2 === 0) return;

    ctx.save(); ctx.translate(pr.x, pr.y);
    ctx.rotate((lane - laneX) * 0.25);

    const sliding = slideTimer > 0;
    const stride = Math.sin(animPhase);
    if (sliding) {
      ctx.fillStyle = '#334155'; roundRect(ctx, -0.34 * s, -0.32 * s, 0.68 * s, 0.24 * s, 0.1 * s, true, false);
      ctx.fillStyle = '#1e293b'; roundRect(ctx, -0.26 * s, -0.62 * s, 0.52 * s, 0.36 * s, 0.1 * s, true, false);
      drawMiniMonitor(0, -0.78 * s, 0.42 * s, 0.28 * s, true);
      ctx.fillStyle = '#181414'; ctx.beginPath(); ctx.arc(0, -0.68 * s, 0.2 * s, 0, Math.PI * 2); ctx.fill();
    } else {
      const bob = Math.abs(stride) * 0.055 * s;
      ctx.strokeStyle = '#334155'; ctx.lineWidth = Math.max(4, 0.14 * s); ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(-0.12 * s, -0.52 * s - bob); ctx.lineTo(-0.15 * s, -0.1 * s + stride * 0.18 * s); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0.12 * s, -0.52 * s - bob); ctx.lineTo(0.15 * s, -0.1 * s - stride * 0.18 * s); ctx.stroke();
      ctx.fillStyle = '#f8fafc';
      ctx.beginPath(); ctx.ellipse(-0.15 * s, -0.06 * s + stride * 0.18 * s, 0.1 * s, 0.055 * s, 0, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.ellipse(0.15 * s, -0.06 * s - stride * 0.18 * s, 0.1 * s, 0.055 * s, 0, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#1e293b'; ctx.lineWidth = Math.max(3.5, 0.11 * s);
      ctx.beginPath(); ctx.moveTo(-0.24 * s, -0.92 * s - bob); ctx.lineTo(-0.32 * s, -0.6 * s - stride * 0.14 * s); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0.24 * s, -0.92 * s - bob); ctx.lineTo(0.32 * s, -0.6 * s + stride * 0.14 * s); ctx.stroke();
      ctx.fillStyle = '#1e293b'; roundRect(ctx, -0.26 * s, -1.04 * s - bob, 0.52 * s, 0.56 * s, 0.12 * s, true, false);
      ctx.fillStyle = '#5c4b3c'; roundRect(ctx, -0.2 * s, -0.98 * s - bob, 0.4 * s, 0.42 * s, 0.09 * s, true, false);
      ctx.save(); ctx.translate(0.16 * s, -1.06 * s - bob); ctx.rotate(0.14); drawMiniMonitor(0, 0, 0.44 * s, 0.3 * s, true); ctx.restore();
      ctx.fillStyle = '#0f172a'; roundRect(ctx, -0.22 * s, -1.1 * s - bob, 0.44 * s, 0.12 * s, 0.06 * s, true, false);
      ctx.fillStyle = '#181414'; ctx.beginPath(); ctx.arc(0, -1.26 * s - bob, 0.21 * s, 0, Math.PI * 2); ctx.fill();
    }

    if (shieldActive) {
      ctx.strokeStyle = '#38bdf8'; ctx.fillStyle = 'rgba(56, 189, 248, 0.18)'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(0, -0.78 * s, 0.72 * s, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    }
    if (chaiTimer > 0) {
      ctx.strokeStyle = 'rgba(250, 204, 21, 0.7)'; ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.arc(0, -0.78 * s, 0.62 * s, 0, Math.PI * 2); ctx.stroke();
    }
    ctx.restore();
  }

  function drawChasingProctor() {
    // Frame proctor behind player cleanly in bottom edge without blocking lanes
    const closeness = Math.max(0, Math.min(1, (2.3 - proctorGap) / 1.9));
    if (closeness <= 0.05 && mode !== 'caught') return;
    const worldX = (laneX - 1) * LANE_SPACING;
    const pZ = Math.max(3.15, PLAYER_Z - 0.85 - (1 - closeness) * 0.75);
    const pr = project(worldX, 0, pZ);
    const sc = (0.48 + closeness * 0.28);

    ctx.save();
    ctx.translate(pr.x + Math.sin(animPhase * 0.5) * 5, Math.min(H + 14, pr.groundY + 48 - closeness * 24));
    ctx.scale(sc, sc);
    ctx.fillStyle = '#e6d5b8'; roundRect(ctx, -32, -80, 64, 82, 14, true, false);
    ctx.fillStyle = '#1e3a8a'; roundRect(ctx, -28, -78, 56, 54, 10, true, false);
    ctx.strokeStyle = '#ef4444'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(-10, -78); ctx.lineTo(0, -54); ctx.lineTo(10, -78); ctx.stroke();
    ctx.fillStyle = '#e8b38c'; ctx.beginPath(); ctx.arc(0, -100, 22, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#1e293b'; roundRect(ctx, -24, -124, 48, 16, 7, true, false);
    ctx.fillStyle = '#facc15'; ctx.beginPath(); ctx.arc(0, -116, 4.5, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }

  function roundRect(c, x, y, w, h, r, fill, stroke) {
    c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath();
    if (fill) c.fill(); if (stroke) c.stroke();
  }

  // ---------- Main Loop (Single rAF, Delta-Time) ----------
  function loop(ts) {
    const dt = Math.min(0.05, Math.max(0.001, (ts - (lastTs || ts)) / 1000));
    lastTs = ts;

    if (mode === 'title') {
      scrollZ += dt * 6; animPhase += dt * 6;
      if (sideProps.length < 12) sideProps.push(makeSideProp(MAX_Z, Math.random() < 0.5 ? -1 : 1));
      for (const p of sideProps) p.z -= dt * 6;
      sideProps = sideProps.filter((p) => p.z > 1);
      renderGame();
    } else if (mode === 'intro') {
      introTime += dt;
      drawLabIntro(introTime);
      if (introTime >= 5.35) beginRunning();
    } else if (mode === 'playing') {
      updatePlaying(dt);
      renderGame();
    } else if (mode === 'paused') {
      renderGame();
    } else if (mode === 'caught') {
      caughtTimer += dt;
      if (shakeTimer > 0) shakeTimer -= dt;
      updateParticles(dt);
      renderGame();
      if (caughtTimer >= 1.25) showGameOver();
    } else if (mode === 'gameover') {
      renderGame();
    }
    requestAnimationFrame(loop);
  }

  // ---------- Input ----------
  window.addEventListener('keydown', (e) => {
    if (document.activeElement === playerNameInput) return;
    if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Space'].includes(e.code)) e.preventDefault();
    if (e.code === 'ArrowLeft' || e.code === 'KeyA') moveLeft();
    else if (e.code === 'ArrowRight' || e.code === 'KeyD') moveRight();
    else if (e.code === 'ArrowUp' || e.code === 'KeyW' || e.code === 'Space') doJump();
    else if (e.code === 'ArrowDown' || e.code === 'KeyS') doSlide();
    else if (e.code === 'KeyP' || e.code === 'Escape') togglePause();
    else if (e.code === 'Enter' && mode === 'intro') beginRunning();
  }, { passive: false });

  let touchStartX = 0, touchStartY = 0;
  canvas.addEventListener('touchstart', (e) => {
    const t = e.touches[0]; if (!t) return; touchStartX = t.clientX; touchStartY = t.clientY;
  }, { passive: true });
  canvas.addEventListener('touchend', (e) => {
    const t = e.changedTouches[0]; if (!t) return;
    const dx = t.clientX - touchStartX, dy = t.clientY - touchStartY;
    if (Math.max(Math.abs(dx), Math.abs(dy)) < 26) return;
    if (Math.abs(dx) > Math.abs(dy)) { if (dx < 0) moveLeft(); else moveRight(); }
    else { if (dy < 0) doJump(); else doSlide(); }
  }, { passive: true });

  touchControls.querySelectorAll('button[data-action]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const a = btn.dataset.action;
      if (a === 'left') moveLeft(); else if (a === 'right') moveRight();
      else if (a === 'jump') doJump(); else if (a === 'slide') doSlide();
    });
  });

  // EVERY start / replay / restart button automatically triggers the heist intro!
  document.getElementById('playBtn').addEventListener('click', startNewRun);
  skipIntroBtn.addEventListener('click', beginRunning);
  document.getElementById('resumeBtn').addEventListener('click', togglePause);
  document.getElementById('restartPauseBtn').addEventListener('click', startNewRun);
  document.getElementById('replayBtn').addEventListener('click', startNewRun);
  pauseBtn.addEventListener('click', togglePause);

  submitForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const player = playerNameInput.value.trim();
    if (player.length < 2) return;
    try { localStorage.setItem(PLAYER_KEY, player); } catch {}
    submitBtn.disabled = true;
    submitStatus.className = 'submit-status';
    submitStatus.textContent = 'Submitting score...';
    try {
      const res = await fetch('/api/leaderboard', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ player, game: GAME_ID, score: Math.floor(score) })
      });
      if (!res.ok) throw new Error('Failed');
      const data = await res.json();
      submitStatus.textContent = `Saved! You are #${data.entry?.rank || 1} on Campus Escape!`;
    } catch {
      submitStatus.className = 'submit-status err';
      submitStatus.textContent = 'Leaderboard offline — your local best is still saved.';
      submitBtn.disabled = false;
    }
  });

  resetWorld();
  readBest();
  requestAnimationFrame(loop);
})();
