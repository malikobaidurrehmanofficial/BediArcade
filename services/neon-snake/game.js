'use strict';

(function () {
  const GAME_ID = 'neon-snake';
  const BEST_KEY = 'bediarcade_best_neon-snake';
  const PLAYER_KEY = 'bediarcade_player';
  const Audio = window.BediGameAudio;

  const canvas = document.getElementById('gameCanvas');
  const ctx = canvas.getContext('2d');
  const GRID = 20;
  const CELL = canvas.width / GRID;

  const scoreVal = document.getElementById('scoreVal');
  const bestVal = document.getElementById('bestVal');
  const levelVal = document.getElementById('levelVal');
  const startOverlay = document.getElementById('startOverlay');
  const pauseOverlay = document.getElementById('pauseOverlay');
  const gameOverOverlay = document.getElementById('gameOverOverlay');
  const dpad = document.querySelector('.dpad');
  const submitForm = document.getElementById('submitScoreForm');
  const submitBtn = document.getElementById('submitScoreBtn');
  const submitStatus = document.getElementById('submitStatus');
  const playerInput = document.getElementById('playerNameInput');

  Audio?.mountControls(document.getElementById('topActions'));

  let snake, prevSnake, dir, dirQueue, apple, coin, multOrb, particles, floats, score, applesEaten, multTimer, best, running, paused, tickTimer, tickInterval, lastTs, beatHigh;
  best = Number.parseInt(localStorage.getItem(BEST_KEY) || '0', 10) || 0;
  bestVal.textContent = best.toLocaleString();

  function randEmpty() {
    let pos;
    do {
      pos = { x: Math.floor(Math.random() * GRID), y: Math.floor(Math.random() * GRID) };
    } while (
      snake.some((s) => s.x === pos.x && s.y === pos.y) ||
      (apple && apple.x === pos.x && apple.y === pos.y) ||
      (coin && coin.x === pos.x && coin.y === pos.y) ||
      (multOrb && multOrb.x === pos.x && multOrb.y === pos.y)
    );
    return pos;
  }

  function reset() {
    snake = [{ x: 10, y: 10 }, { x: 9, y: 10 }, { x: 8, y: 10 }];
    prevSnake = snake.map((s) => ({ ...s }));
    dir = { x: 1, y: 0 };
    dirQueue = [];
    score = 0; applesEaten = 0; multTimer = 0; beatHigh = false;
    particles = []; floats = [];
    coin = null; multOrb = null;
    apple = randEmpty();
    tickTimer = 0; tickInterval = 0.155;
    updateHUD();
  }

  function getLevel() {
    return 1 + Math.floor(applesEaten / 4);
  }

  function updateHUD() {
    scoreVal.textContent = score.toLocaleString() + (multTimer > 0 ? ' (2×)' : '');
    levelVal.textContent = String(getLevel());
    bestVal.textContent = best.toLocaleString();
  }

  function burst(gx, gy, color, count = 12) {
    const cx = (gx + 0.5) * CELL, cy = (gy + 0.5) * CELL;
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2, sp = 55 + Math.random() * 165;
      particles.push({ x: cx, y: cy, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: 0.45 + Math.random() * 0.2, color });
    }
  }
  function floatTxt(gx, gy, txt, color = '#facc15') {
    floats.push({ x: (gx + 0.5) * CELL, y: (gy + 0.2) * CELL, txt, color, life: 0.9 });
  }

  function queueDir(nx, ny) {
    if (!running || paused) return;
    const last = dirQueue.length ? dirQueue[dirQueue.length - 1] : dir;
    if ((nx === -last.x && ny === -last.y) || (nx === last.x && ny === last.y)) return;
    if (dirQueue.length < 3) dirQueue.push({ x: nx, y: ny });
  }

  function step() {
    if (dirQueue.length) dir = dirQueue.shift();
    prevSnake = snake.map((s) => ({ ...s }));
    const head = { x: snake[0].x + dir.x, y: snake[0].y + dir.y };

    if (head.x < 0 || head.y < 0 || head.x >= GRID || head.y >= GRID || snake.some((s) => s.x === head.x && s.y === head.y)) {
      gameOver(); return;
    }

    snake.unshift(head);
    const mult = multTimer > 0 ? 2 : 1;

    if (head.x === apple.x && head.y === apple.y) {
      applesEaten += 1;
      const pts = (10 + (getLevel() - 1) * 5) * mult;
      score += pts;
      burst(apple.x, apple.y, '#ef4444', 12);
      floatTxt(apple.x, apple.y, `+${pts}`, mult > 1 ? '#00e5ff' : '#4ade80');
      Audio?.playTone(520, 0.09, 'triangle', 0.11, 900);
      apple = randEmpty();
      if (!coin && Math.random() < 0.45) coin = { ...randEmpty(), ttl: 9 };
      if (!multOrb && applesEaten >= 5 && Math.random() < 0.28) multOrb = { ...randEmpty(), ttl: 8 };
    } else if (coin && head.x === coin.x && head.y === coin.y) {
      const pts = 35 * mult;
      score += pts;
      burst(coin.x, coin.y, '#facc15', 16);
      floatTxt(coin.x, coin.y, `+${pts}!`, '#facc15');
      Audio?.playFanfare([784, 1046], 0.06, 0.1);
      coin = null;
    } else if (multOrb && head.x === multOrb.x && head.y === multOrb.y) {
      multTimer = 10;
      burst(multOrb.x, multOrb.y, '#00e5ff', 16);
      floatTxt(multOrb.x, multOrb.y, '2× SCORE!', '#00e5ff');
      Audio?.playFanfare([523, 659, 784, 1046], 0.05, 0.1);
      multOrb = null;
    } else {
      snake.pop();
    }

    // Celebrate new high score mid-run!
    if (best > 0 && score > best && !beatHigh) {
      beatHigh = true;
      floatTxt(head.x, head.y - 0.6, 'NEW HIGH SCORE!', '#facc15');
      Audio?.playFanfare([587, 740, 880, 1175], 0.07, 0.11);
    }

    const lvl = getLevel();
    tickInterval = Math.max(0.066, 0.155 - (lvl - 1) * 0.011);
    Audio?.setIntensity(Math.min(1, (lvl - 1) / 8));
    updateHUD();
  }

  function start() {
    Audio?.unlock();
    reset();
    running = true; paused = false;
    startOverlay.classList.add('hidden');
    pauseOverlay.classList.add('hidden');
    gameOverOverlay.classList.add('hidden');
    dpad.classList.add('active');
    lastTs = performance.now();
    Audio?.playMusic('neon-snake', { restart: true, intensity: 0 });
    Audio?.playTone(440, 0.08, 'triangle', 0.1, 660);
  }

  function togglePause() {
    if (!running) return;
    paused = !paused;
    if (paused) Audio?.pauseMusic(); else Audio?.resumeMusic();
    pauseOverlay.classList.toggle('hidden', !paused);
    lastTs = performance.now();
  }

  function gameOver() {
    running = false;
    dpad.classList.remove('active');
    Audio?.stopMusic();
    Audio?.playTone(220, 0.28, 'sawtooth', 0.14, 70);
    if (score > best) { best = score; try { localStorage.setItem(BEST_KEY, String(best)); } catch {} }
    updateHUD();
    document.getElementById('finalScore').textContent = score.toLocaleString();
    document.getElementById('finalBest').textContent = best.toLocaleString();
    document.getElementById('finalLen').textContent = String(snake.length);
    try { playerInput.value = localStorage.getItem(PLAYER_KEY) || ''; } catch {}
    submitBtn.disabled = false;
    submitStatus.textContent = '';
    submitStatus.className = 'status';
    gameOverOverlay.classList.remove('hidden');
  }

  function draw(ts) {
    ctx.fillStyle = '#070b1a'; ctx.fillRect(0, 0, canvas.width, canvas.height);

    ctx.strokeStyle = multTimer > 0 ? 'rgba(0, 229, 255, 0.2)' : 'rgba(0, 229, 255, 0.09)';
    ctx.lineWidth = 1;
    for (let i = 1; i < GRID; i++) {
      ctx.beginPath(); ctx.moveTo(i * CELL, 0); ctx.lineTo(i * CELL, canvas.height); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, i * CELL); ctx.lineTo(canvas.width, i * CELL); ctx.stroke();
    }

    if (apple) {
      const ax = (apple.x + 0.5) * CELL, ay = (apple.y + 0.5) * CELL;
      ctx.shadowColor = '#ef4444'; ctx.shadowBlur = 14; ctx.fillStyle = '#ef4444';
      ctx.beginPath(); ctx.arc(ax, ay + 1, CELL * 0.36, 0, Math.PI * 2); ctx.fill();
      ctx.shadowBlur = 0; ctx.fillStyle = '#4ade80';
      ctx.beginPath(); ctx.ellipse(ax + 4, ay - 9, 5, 2.8, -0.5, 0, Math.PI * 2); ctx.fill();
    }

    if (coin) {
      const pulse = 0.85 + Math.sin(ts / 120) * 0.15;
      const cx = (coin.x + 0.5) * CELL, cy = (coin.y + 0.5) * CELL;
      ctx.shadowColor = '#facc15'; ctx.shadowBlur = 16; ctx.fillStyle = '#facc15';
      ctx.beginPath(); ctx.arc(cx, cy, CELL * 0.34 * pulse, 0, Math.PI * 2); ctx.fill();
      ctx.shadowBlur = 0; ctx.fillStyle = '#fef9c3'; ctx.font = 'bold 14px sans-serif';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('★', cx, cy + 1);
    }

    if (multOrb) {
      const pulse = 0.86 + Math.sin(ts / 100) * 0.14;
      const mx = (multOrb.x + 0.5) * CELL, my = (multOrb.y + 0.5) * CELL;
      ctx.shadowColor = '#00e5ff'; ctx.shadowBlur = 18; ctx.fillStyle = '#00e5ff';
      ctx.beginPath(); ctx.arc(mx, my, CELL * 0.35 * pulse, 0, Math.PI * 2); ctx.fill();
      ctx.shadowBlur = 0; ctx.fillStyle = '#04101c'; ctx.font = '900 11px sans-serif';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('2×', mx, my + 1);
    }

    // Smoothly interpolated snake segments between grid cells!
    const alpha = running && !paused ? Math.min(1, tickTimer / Math.max(0.01, tickInterval)) : 1;
    for (let i = snake.length - 1; i >= 0; i--) {
      const cur = snake[i];
      const prev = prevSnake[Math.min(i, prevSnake.length - 1)] || cur;
      const gx = prev.x + (cur.x - prev.x) * alpha;
      const gy = prev.y + (cur.y - prev.y) * alpha;
      const cx = (gx + 0.5) * CELL, cy = (gy + 0.5) * CELL;
      const ratio = 1 - i / Math.max(8, snake.length + 3);
      ctx.shadowColor = multTimer > 0 ? '#00e5ff' : '#22c55e';
      ctx.shadowBlur = i === 0 ? 18 : 9;
      ctx.fillStyle = i === 0
        ? (multTimer > 0 ? '#7df9ff' : '#4ade80')
        : (multTimer > 0 ? `rgba(0, 229, 255, ${Math.max(0.42, ratio)})` : `rgba(34, 197, 94, ${Math.max(0.42, ratio)})`);
      ctx.beginPath(); ctx.arc(cx, cy, i === 0 ? CELL * 0.44 : CELL * 0.39, 0, Math.PI * 2); ctx.fill();
      ctx.shadowBlur = 0;

      if (i === 0) {
        const ex = dir.x * 5, ey = dir.y * 5;
        ctx.fillStyle = '#fff';
        ctx.beginPath(); ctx.arc(cx + ex - dir.y * 4, cy + ey + dir.x * 4, 4, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.arc(cx + ex + dir.y * 4, cy + ey - dir.x * 4, 4, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#070b1a';
        ctx.beginPath(); ctx.arc(cx + ex - dir.y * 4 + dir.x, cy + ey + dir.x * 4 + dir.y, 2, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.arc(cx + ex + dir.y * 4 + dir.x, cy + ey - dir.x * 4 + dir.y, 2, 0, Math.PI * 2); ctx.fill();
      }
    }

    for (const p of particles) {
      ctx.globalAlpha = Math.max(0, p.life * 2); ctx.fillStyle = p.color;
      ctx.beginPath(); ctx.arc(p.x, p.y, 3.5, 0, Math.PI * 2); ctx.fill();
    }
    ctx.globalAlpha = 1;

    ctx.textAlign = 'center';
    for (const f of floats) {
      ctx.globalAlpha = Math.min(1, f.life * 1.3);
      ctx.font = 'bold 17px "Segoe UI", sans-serif';
      ctx.fillStyle = f.color;
      ctx.fillText(f.txt, f.x, f.y);
    }
    ctx.globalAlpha = 1;
  }

  function loop(ts) {
    const dt = Math.min(0.05, Math.max(0.001, (ts - (lastTs || ts)) / 1000));
    lastTs = ts;

    if (running && !paused) {
      tickTimer += dt;
      if (tickTimer >= tickInterval) {
        tickTimer -= tickInterval;
        step();
      }
      if (coin) { coin.ttl -= dt; if (coin.ttl <= 0) coin = null; }
      if (multOrb) { multOrb.ttl -= dt; if (multOrb.ttl <= 0) multOrb = null; }
      if (multTimer > 0) {
        multTimer = Math.max(0, multTimer - dt);
        if (multTimer === 0) updateHUD();
      }
    }

    for (const p of particles) { p.x += p.vx * dt; p.y += p.vy * dt; p.life -= dt; }
    particles = particles.filter((p) => p.life > 0);
    for (const f of floats) { f.y -= 34 * dt; f.life -= dt; }
    floats = floats.filter((f) => f.life > 0);

    draw(ts);
    requestAnimationFrame(loop);
  }

  window.addEventListener('keydown', (e) => {
    if (document.activeElement === playerInput) return;
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
    if (e.code === 'ArrowUp' || e.code === 'KeyW') queueDir(0, -1);
    else if (e.code === 'ArrowDown' || e.code === 'KeyS') queueDir(0, 1);
    else if (e.code === 'ArrowLeft' || e.code === 'KeyA') queueDir(-1, 0);
    else if (e.code === 'ArrowRight' || e.code === 'KeyD') queueDir(1, 0);
    else if (e.code === 'KeyP' || e.code === 'Escape') togglePause();
  }, { passive: false });

  let sx = 0, sy = 0;
  canvas.addEventListener('touchstart', (e) => { sx = e.touches[0].clientX; sy = e.touches[0].clientY; }, { passive: true });
  canvas.addEventListener('touchend', (e) => {
    const dx = e.changedTouches[0].clientX - sx, dy = e.changedTouches[0].clientY - sy;
    if (Math.max(Math.abs(dx), Math.abs(dy)) < 24) return;
    if (Math.abs(dx) > Math.abs(dy)) queueDir(dx > 0 ? 1 : -1, 0);
    else queueDir(0, dy > 0 ? 1 : -1);
  }, { passive: true });

  dpad.querySelectorAll('button').forEach((b) => {
    b.addEventListener('click', () => {
      const d = b.dataset.dir;
      if (d === 'up') queueDir(0, -1); else if (d === 'down') queueDir(0, 1);
      else if (d === 'left') queueDir(-1, 0); else if (d === 'right') queueDir(1, 0);
    });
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
    try {
      const res = await fetch('/api/leaderboard', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ player, game: GAME_ID, score })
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
