'use strict';

(function () {
  const GAME_ID = 'flappy-dash';
  const BEST_KEY = 'bediarcade_best_flappy-dash';
  const PLAYER_KEY = 'bediarcade_player';
  const Audio = window.BediGameAudio;

  const canvas = document.getElementById('gameCanvas');
  const ctx = canvas.getContext('2d');
  const W = canvas.width, H = canvas.height;

  const scoreVal = document.getElementById('scoreVal');
  const coinVal = document.getElementById('coinVal');
  const bestVal = document.getElementById('bestVal');
  const startOverlay = document.getElementById('startOverlay');
  const pauseOverlay = document.getElementById('pauseOverlay');
  const gameOverOverlay = document.getElementById('gameOverOverlay');
  const submitForm = document.getElementById('submitScoreForm');
  const submitBtn = document.getElementById('submitScoreBtn');
  const submitStatus = document.getElementById('submitStatus');
  const playerInput = document.getElementById('playerNameInput');

  Audio?.mountControls(document.getElementById('topActions'));

  let mode = 'title'; // title | ready | playing | paused | gameover
  let readyTimer = 0;
  let hero, pipes, coins, particles, score, coinCount, scroll, nextSpawnDist, lastGapCenter, lastTs, shakeTimer;
  let best = Number.parseInt(localStorage.getItem(BEST_KEY) || '0', 10) || 0;
  bestVal.textContent = best.toLocaleString();

  function getDifficulty(sc) {
    if (sc <= 10) return { gap: 192 - sc * 1.1, speed: 195 + sc * 2.2, minDist: 335, maxDist: 390, movingChance: 0, moveAmp: 0 };
    if (sc <= 25) return { gap: 178 - (sc - 10) * 0.9, speed: 218 + (sc - 10) * 2.0, minDist: 300, maxDist: 365, movingChance: 0, moveAmp: 0 };
    if (sc <= 50) return { gap: 164 - (sc - 25) * 0.6, speed: 248 + (sc - 25) * 1.3, minDist: 270, maxDist: 345, movingChance: 0.25, moveAmp: 22 };
    if (sc <= 100) return { gap: 148 - (sc - 50) * 0.25, speed: 280 + (sc - 50) * 0.55, minDist: 255, maxDist: 330, movingChance: 0.5, moveAmp: 34 };
    return { gap: 132, speed: 312, minDist: 245, maxDist: 320, movingChance: 0.68, moveAmp: 40 };
  }

  function reset() {
    hero = { x: 220, y: H * 0.44, vy: 0, r: 19 };
    pipes = []; coins = []; particles = [];
    score = 0; coinCount = 0; scroll = 0;
    nextSpawnDist = 280;
    lastGapCenter = H * 0.44;
    shakeTimer = 0;
    readyTimer = 0;
    updateHUD();
  }

  function updateHUD() {
    scoreVal.textContent = score.toLocaleString();
    coinVal.textContent = coinCount.toLocaleString();
    bestVal.textContent = best.toLocaleString();
  }

  function burst(x, y, color, count = 8) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = 55 + Math.random() * 140;
      particles.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: 0.4 + Math.random() * 0.25, color, r: 3 + Math.random() * 3 });
    }
  }

  function flap() {
    if (mode === 'ready') {
      mode = 'playing';
      readyTimer = 0;
    }
    if (mode !== 'playing') return;
    hero.vy = -375;
    Audio?.playTone(340, 0.1, 'triangle', 0.11, 640);
    for (let i = 0; i < 4; i++) {
      particles.push({ x: hero.x - 18, y: hero.y + 8, vx: -85 - Math.random() * 55, vy: (Math.random() - 0.5) * 60, life: 0.34, color: '#ffffff', r: 3.5 });
    }
  }

  function start() {
    Audio?.unlock();
    reset();
    mode = 'ready';
    readyTimer = 1.6;
    startOverlay.classList.add('hidden');
    pauseOverlay.classList.add('hidden');
    gameOverOverlay.classList.add('hidden');
    Audio?.playMusic('flappy-dash', { restart: true, intensity: 0 });
    lastTs = performance.now();
  }

  function togglePause() {
    if (mode === 'playing' || mode === 'ready') {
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

  function spawnPipe() {
    const diff = getDifficulty(score);
    const gap = Math.max(130, diff.gap + (Math.random() - 0.5) * 14);
    const minCenter = 80 + gap / 2;
    const maxCenter = H - 68 - 65 - gap / 2;
    // Physically reachable vertical shift from previous pipe gap
    const maxDelta = 148;
    const rawCenter = minCenter + Math.random() * Math.max(20, maxCenter - minCenter);
    const center = Math.max(minCenter, Math.min(maxCenter, lastGapCenter + Math.max(-maxDelta, Math.min(maxDelta, rawCenter - lastGapCenter))));
    lastGapCenter = center;

    const moving = Math.random() < diff.movingChance;
    const baseTopH = center - gap / 2;
    const amp = moving ? Math.min(diff.moveAmp, Math.max(0, Math.min(baseTopH - 60, (H - 68 - 55) - (baseTopH + gap)))) : 0;

    pipes.push({
      x: W + 60, w: 78,
      baseTopH, topH: baseTopH, gap,
      moving: amp > 8, amp, phase: Math.random() * Math.PI * 2,
      passed: false
    });
    coins.push({ x: W + 99, y: center, collected: false });
    nextSpawnDist = diff.minDist + Math.random() * (diff.maxDist - diff.minDist);
  }

  function gameOver() {
    mode = 'gameover';
    shakeTimer = 0.4;
    Audio?.stopMusic();
    Audio?.playTone(210, 0.28, 'sawtooth', 0.14, 65);
    Audio?.playNoise(0.18, 420, 0.13);
    burst(hero.x, hero.y, '#ef4444', 16);
    const total = score + coinCount * 2;
    if (total > best) {
      best = total;
      try { localStorage.setItem(BEST_KEY, String(best)); } catch {}
    }
    updateHUD();
    document.getElementById('finalScore').textContent = total.toLocaleString();
    document.getElementById('finalCoins').textContent = coinCount.toLocaleString();
    document.getElementById('finalBest').textContent = best.toLocaleString();
    try { playerInput.value = localStorage.getItem(PLAYER_KEY) || ''; } catch {}
    submitBtn.disabled = false;
    submitStatus.textContent = '';
    submitStatus.className = 'status';
    gameOverOverlay.classList.remove('hidden');
  }

  function drawHero(ts) {
    ctx.save();
    ctx.translate(hero.x, hero.y);
    ctx.rotate(Math.max(-0.45, Math.min(0.68, hero.vy / 560)));
    const wave = Math.sin(ts / 70) * 8;
    ctx.fillStyle = '#ef4444';
    ctx.beginPath();
    ctx.moveTo(-8, -4); ctx.quadraticCurveTo(-36, -16 + wave, -64, -6 - wave * 0.6);
    ctx.quadraticCurveTo(-38, 12 + wave * 0.5, -8, 6); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#334155'; ctx.fillRect(-30, 0, 22, 11);
    ctx.fillStyle = '#f8fafc'; ctx.beginPath(); ctx.ellipse(-32, 8, 9, 5, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#1e293b'; ctx.beginPath(); ctx.ellipse(-4, 2, 18, 12, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#1e293b'; ctx.lineWidth = 7; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(4, -2); ctx.lineTo(24, -12 + wave * 0.35); ctx.stroke();
    ctx.fillStyle = '#f1c29b'; ctx.beginPath(); ctx.arc(10, -8, 15, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#181414'; ctx.beginPath(); ctx.arc(8, -14, 15, Math.PI * 0.9, Math.PI * 2.1); ctx.fill();
    ctx.fillStyle = '#261e1d'; ctx.beginPath(); ctx.arc(12, -3, 12, 0.2, Math.PI - 0.3); ctx.fill();
    ctx.fillStyle = '#0f172a'; ctx.beginPath(); ctx.arc(16, -9, 2.5, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }

  function render(ts) {
    ctx.save();
    if (shakeTimer > 0) ctx.translate((Math.random() - 0.5) * 10, (Math.random() - 0.5) * 8);

    const sky = ctx.createLinearGradient(0, 0, 0, H);
    sky.addColorStop(0, '#0ea5e9'); sky.addColorStop(0.6, '#7dd3fc'); sky.addColorStop(1, '#e0f2fe');
    ctx.fillStyle = sky; ctx.fillRect(0, 0, W, H);

    ctx.fillStyle = 'rgba(255,255,255,0.78)';
    for (let i = 0; i < 5; i++) {
      const cx = ((i * 230 - scroll * 0.25) % (W + 180) + (W + 180)) % (W + 180) - 90;
      const cy = 65 + (i % 3) * 48;
      ctx.beginPath(); ctx.arc(cx, cy, 24, 0, Math.PI * 2); ctx.arc(cx + 24, cy - 8, 30, 0, Math.PI * 2); ctx.arc(cx + 52, cy, 22, 0, Math.PI * 2); ctx.fill();
    }

    ctx.fillStyle = '#60a5fa';
    ctx.beginPath(); ctx.moveTo(0, H - 68);
    ctx.lineTo(140, 340); ctx.lineTo(290, 400); ctx.lineTo(480, 315);
    ctx.lineTo(660, 395); ctx.lineTo(820, 340); ctx.lineTo(W, 385);
    ctx.lineTo(W, H - 68); ctx.closePath(); ctx.fill();

    for (let i = 0; i < 8; i++) {
      const bx = ((i * 150 - scroll * 0.45) % (W + 240) + (W + 240)) % (W + 240) - 120;
      const bh = 62 + (i % 3) * 24;
      ctx.fillStyle = i % 2 === 0 ? '#c67d63' : '#b86c52';
      ctx.fillRect(bx, H - 68 - bh, 96, bh);
      ctx.fillStyle = '#e0f2fe';
      for (let r = 0; r < 2; r++) for (let c = 0; c < 3; c++) ctx.fillRect(bx + 12 + c * 26, H - 56 - bh + r * 24, 16, 14);
    }

    for (const p of pipes) {
      const grad = ctx.createLinearGradient(p.x, 0, p.x + p.w, 0);
      grad.addColorStop(0, p.moving ? '#0284c7' : '#16a34a');
      grad.addColorStop(0.35, p.moving ? '#38bdf8' : '#84cc16');
      grad.addColorStop(1, p.moving ? '#0369a1' : '#15803d');
      ctx.fillStyle = grad; ctx.strokeStyle = '#052e16'; ctx.lineWidth = 3;
      ctx.fillRect(p.x, 0, p.w, p.topH); ctx.strokeRect(p.x, -4, p.w, p.topH + 4);
      ctx.fillRect(p.x - 6, p.topH - 28, p.w + 12, 28); ctx.strokeRect(p.x - 6, p.topH - 28, p.w + 12, 28);
      const botY = p.topH + p.gap;
      ctx.fillRect(p.x, botY, p.w, H - botY); ctx.strokeRect(p.x, botY, p.w, H - botY + 4);
      ctx.fillRect(p.x - 6, botY, p.w + 12, 28); ctx.strokeRect(p.x - 6, botY, p.w + 12, 28);
    }

    for (const c of coins) {
      if (c.collected) continue;
      const bob = Math.sin(ts / 180 + c.x * 0.05) * 6;
      ctx.fillStyle = '#facc15'; ctx.strokeStyle = '#ca8a04'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(c.x, c.y + bob, 16, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#fef9c3'; ctx.font = 'bold 16px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('★', c.x, c.y + bob + 1);
    }

    ctx.fillStyle = '#22c55e'; ctx.fillRect(0, H - 68, W, 18);
    ctx.fillStyle = '#166534'; ctx.fillRect(0, H - 50, W, 50);

    for (const pt of particles) {
      ctx.globalAlpha = Math.max(0, pt.life * 2.2);
      ctx.fillStyle = pt.color;
      ctx.beginPath(); ctx.arc(pt.x, pt.y, pt.r || 4, 0, Math.PI * 2); ctx.fill();
    }
    ctx.globalAlpha = 1;

    drawHero(ts);

    if (mode === 'ready') {
      ctx.fillStyle = 'rgba(7, 11, 26, 0.45)';
      ctx.fillRect(W / 2 - 150, H / 2 - 58, 300, 96);
      ctx.fillStyle = '#facc15';
      ctx.font = '900 32px "Segoe UI", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('GET READY!', W / 2, H / 2 - 12);
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 16px "Segoe UI", sans-serif';
      ctx.fillText(`Tap or Space — ${Math.max(1, Math.ceil(readyTimer))}`, W / 2, H / 2 + 20);
    }

    ctx.restore();
  }

  function loop(ts) {
    const dt = Math.min(0.05, Math.max(0.001, (ts - (lastTs || ts)) / 1000));
    lastTs = ts;

    if (shakeTimer > 0) shakeTimer = Math.max(0, shakeTimer - dt);

    if (mode === 'title') {
      scroll += dt * 95;
      hero.y = H * 0.45 + Math.sin(ts / 280) * 18;
    } else if (mode === 'ready') {
      scroll += dt * 110;
      hero.y = H * 0.44 + Math.sin(ts / 210) * 12;
      readyTimer -= dt;
      if (readyTimer <= 0) { mode = 'playing'; flap(); }
    } else if (mode === 'playing') {
      const diff = getDifficulty(score);
      Audio?.setIntensity(Math.min(1, score / 85));
      scroll += dt * diff.speed;
      hero.vy += 1080 * dt;
      hero.y += hero.vy * dt;

      nextSpawnDist -= diff.speed * dt;
      if (nextSpawnDist <= 0) spawnPipe();

      for (const p of pipes) {
        p.x -= diff.speed * dt;
        if (p.moving) {
          p.phase += dt * 2.1;
          p.topH = p.baseTopH + Math.sin(p.phase) * p.amp;
        }
        if (!p.passed && p.x + p.w < hero.x) {
          p.passed = true;
          score += 1;
          Audio?.playTone(760, 0.08, 'sine', 0.09, 1020);
          updateHUD();
        }
        if (hero.x + hero.r - 4 > p.x && hero.x - hero.r + 4 < p.x + p.w) {
          if (hero.y - hero.r + 4 < p.topH || hero.y + hero.r - 4 > p.topH + p.gap) {
            gameOver(); break;
          }
        }
      }
      pipes = pipes.filter((p) => p.x + p.w > -20);

      for (const c of coins) {
        c.x -= diff.speed * dt;
        if (!c.collected && Math.hypot(c.x - hero.x, c.y - hero.y) < hero.r + 20) {
          c.collected = true; coinCount += 1;
          Audio?.playTone(980, 0.09, 'triangle', 0.1, 1380);
          burst(c.x, c.y, '#facc15', 8);
          updateHUD();
        }
      }
      coins = coins.filter((c) => !c.collected && c.x > -30);

      if (hero.y + hero.r >= H - 68 || hero.y - hero.r <= 0) gameOver();
    }

    for (const pt of particles) { pt.x += pt.vx * dt; pt.y += pt.vy * dt; pt.life -= dt; }
    particles = particles.filter((pt) => pt.life > 0);

    render(ts);
    requestAnimationFrame(loop);
  }

  window.addEventListener('keydown', (e) => {
    if (document.activeElement === playerInput) return;
    if (e.code === 'Space' || e.code === 'ArrowUp' || e.code === 'KeyW') {
      e.preventDefault();
      if (mode === 'playing' || mode === 'ready') flap();
    } else if (e.code === 'KeyP' || e.code === 'Escape') togglePause();
  }, { passive: false });

  canvas.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    if (mode === 'playing' || mode === 'ready') flap();
  });

  document.getElementById('playBtn').addEventListener('click', start);
  document.getElementById('replayBtn').addEventListener('click', start);
  document.getElementById('resumeBtn').addEventListener('click', togglePause);
  document.getElementById('pauseBtn').addEventListener('click', togglePause);

  submitForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const player = playerInput.value.trim();
    if (player.length < 2) return;
    try { localStorage.setItem(PLAYER_KEY, player); } catch {}
    submitBtn.disabled = true;
    submitStatus.className = 'status';
    submitStatus.textContent = 'Posting...';
    const total = score + coinCount * 2;
    try {
      const res = await fetch('/api/leaderboard', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ player, game: GAME_ID, score: total })
      });
      if (!res.ok) throw new Error();
      const data = await res.json();
      submitStatus.textContent = `Saved! Rank #${data.entry?.rank || 1}`;
    } catch {
      submitStatus.className = 'status err';
      submitStatus.textContent = 'Leaderboard offline — local best saved.';
      submitBtn.disabled = false;
    }
  });

  reset();
  requestAnimationFrame(loop);
})();
