'use strict';

(function () {
  const GAME_ID = 'brick-breaker';
  const BEST_KEY = 'bediarcade_best_brick-breaker';
  const PLAYER_KEY = 'bediarcade_player';
  const Audio = window.BediGameAudio;

  const canvas = document.getElementById('gameCanvas');
  const ctx = canvas.getContext('2d');
  const W = canvas.width, H = canvas.height;

  const scoreVal = document.getElementById('scoreVal');
  const levelVal = document.getElementById('levelVal');
  const bestVal = document.getElementById('bestVal');
  const livesVal = document.getElementById('livesVal');
  const startOverlay = document.getElementById('startOverlay');
  const pauseOverlay = document.getElementById('pauseOverlay');
  const gameOverOverlay = document.getElementById('gameOverOverlay');
  const submitForm = document.getElementById('submitScoreForm');
  const submitBtn = document.getElementById('submitScoreBtn');
  const submitStatus = document.getElementById('submitStatus');
  const playerInput = document.getElementById('playerNameInput');

  Audio?.mountControls(document.getElementById('topActions'));

  const ROW_COLORS = ['#ec4899', '#a855f7', '#38bdf8', '#4ade80', '#facc15'];
  let mode = 'title';
  let paddle, balls, bricks, drops, particles, keys, score, level, lives, wideTimer, multTimer, bannerTimer, lastTs;
  let best = Number.parseInt(localStorage.getItem(BEST_KEY) || '0', 10) || 0;
  bestVal.textContent = best.toLocaleString();
  keys = {};

  function buildBricks(lvl) {
    bricks = [];
    const cols = 9, rows = Math.min(6, 4 + Math.floor(lvl / 2));
    const bw = 82, bh = 28, pad = 10;
    const offX = (W - (cols * bw + (cols - 1) * pad)) / 2;
    const offY = 74;
    const pattern = (lvl - 1) % 4; // 0: full, 1: checkerboard, 2: pyramid, 3: fortress
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        if (pattern === 1 && (r + c) % 2 === 1 && r > 0) continue;
        if (pattern === 2 && (c < Math.floor(r / 2) || c >= cols - Math.floor(r / 2))) continue;
        if (pattern === 3 && r >= 1 && r <= rows - 2 && c >= 3 && c <= 5) continue;
        const hp = (r === 0 && lvl >= 2) || (r === 1 && lvl >= 4) ? 2 : 1;
        bricks.push({ x: offX + c * (bw + pad), y: offY + r * (bh + pad), w: bw, h: bh, color: ROW_COLORS[r % ROW_COLORS.length], hp, maxHp: hp });
      }
    }
  }

  function baseBallSpeed(lvl) {
    return Math.min(540, 360 + (lvl - 1) * 28);
  }
  function basePaddleWidth(lvl) {
    return Math.max(96, 152 - (lvl - 1) * 9);
  }

  function spawnBall(x, y, vx, vy) {
    balls.push({ x, y, vx, vy, r: 10, trail: [] });
  }

  function reset() {
    score = 0; level = 1; lives = 3; wideTimer = 0; multTimer = 0; bannerTimer = 0;
    paddle = { x: W / 2 - 76, y: H - 46, w: basePaddleWidth(1), h: 18 };
    balls = []; drops = []; particles = [];
    spawnBall(W / 2, H - 72, 220, -320);
    buildBricks(level);
    updateHUD();
  }

  function updateHUD() {
    scoreVal.textContent = score.toLocaleString() + (multTimer > 0 ? ' (2×)' : '');
    levelVal.textContent = String(level);
    bestVal.textContent = best.toLocaleString();
    livesVal.textContent = '❤️'.repeat(Math.max(0, lives)) || '0';
  }

  function shatter(x, y, color) {
    for (let i = 0; i < 10; i++) {
      const a = Math.random() * Math.PI * 2, sp = 60 + Math.random() * 170;
      particles.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: 0.45, color });
    }
  }

  function start() {
    Audio?.unlock();
    reset();
    mode = 'playing';
    startOverlay.classList.add('hidden');
    pauseOverlay.classList.add('hidden');
    gameOverOverlay.classList.add('hidden');
    Audio?.playMusic('brick-breaker', { restart: true, intensity: 0 });
    lastTs = performance.now();
  }

  function togglePause() {
    if (mode === 'playing') { mode = 'paused'; Audio?.pauseMusic(); pauseOverlay.classList.remove('hidden'); }
    else if (mode === 'paused') { mode = 'playing'; Audio?.resumeMusic(); pauseOverlay.classList.add('hidden'); lastTs = performance.now(); }
  }

  function gameOver() {
    mode = 'gameover';
    Audio?.stopMusic();
    Audio?.playTone(190, 0.3, 'sawtooth', 0.13, 65);
    if (score > best) { best = score; try { localStorage.setItem(BEST_KEY, String(best)); } catch {} }
    updateHUD();
    document.getElementById('finalScore').textContent = score.toLocaleString();
    document.getElementById('finalLevel').textContent = String(level);
    document.getElementById('finalBest').textContent = best.toLocaleString();
    try { playerInput.value = localStorage.getItem(PLAYER_KEY) || ''; } catch {}
    submitBtn.disabled = false; submitStatus.textContent = ''; submitStatus.className = 'status';
    gameOverOverlay.classList.remove('hidden');
  }

  function preventFlatLoop(b) {
    const spd = Math.hypot(b.vx, b.vy);
    const minVy = spd * 0.24;
    if (Math.abs(b.vy) < minVy) {
      b.vy = (b.vy < 0 ? -1 : 1) * minVy;
      const nx = Math.sqrt(Math.max(1, spd * spd - b.vy * b.vy));
      b.vx = (b.vx < 0 ? -1 : 1) * nx;
    }
  }

  function stepBall(b, subDt) {
    b.x += b.vx * subDt;
    b.y += b.vy * subDt;

    if (b.x - b.r < 10) { b.x = 10 + b.r; b.vx = Math.abs(b.vx); Audio?.playTone(320, 0.04, 'sine', 0.07); }
    if (b.x + b.r > W - 10) { b.x = W - 10 - b.r; b.vx = -Math.abs(b.vx); Audio?.playTone(320, 0.04, 'sine', 0.07); }
    if (b.y - b.r < 10) { b.y = 10 + b.r; b.vy = Math.abs(b.vy); Audio?.playTone(360, 0.04, 'sine', 0.07); }

    // Paddle bounce
    if (b.vy > 0 && b.y + b.r >= paddle.y && b.y - b.r <= paddle.y + paddle.h && b.x >= paddle.x - 4 && b.x <= paddle.x + paddle.w + 4) {
      const hitPos = (b.x - (paddle.x + paddle.w / 2)) / (paddle.w / 2);
      const speed = Math.min(580, Math.max(baseBallSpeed(level), Math.hypot(b.vx, b.vy) + 5));
      const ang = hitPos * 1.05;
      b.vx = Math.sin(ang) * speed;
      b.vy = -Math.cos(ang) * speed;
      b.y = paddle.y - b.r - 1;
      preventFlatLoop(b);
      Audio?.playTone(440, 0.06, 'sine', 0.1, 580);
    }

    // Brick collision
    for (const br of bricks) {
      if (br.hp <= 0) continue;
      if (b.x + b.r > br.x && b.x - b.r < br.x + br.w && b.y + b.r > br.y && b.y - b.r < br.y + br.h) {
        br.hp -= 1;
        const ovL = b.x + b.r - br.x, ovR = br.x + br.w - (b.x - b.r);
        const ovT = b.y + b.r - br.y, ovB = br.y + br.h - (b.y - b.r);
        if (Math.min(ovL, ovR) < Math.min(ovT, ovB)) b.vx *= -1; else b.vy *= -1;
        preventFlatLoop(b);

        if (br.hp <= 0) {
          const mult = multTimer > 0 ? 2 : 1;
          score += 25 * level * mult;
          shatter(br.x + br.w / 2, br.y + br.h / 2, br.color);
          Audio?.playTone(500 + Math.random() * 260, 0.08, 'triangle', 0.11);
          if (Math.random() < 0.2) {
            const r = Math.random();
            drops.push({ x: br.x + br.w / 2, y: br.y + br.h / 2, type: r < 0.45 ? 'multi' : (r < 0.8 ? 'wide' : 'mult') });
          }
        } else {
          Audio?.playTone(280, 0.06, 'square', 0.08);
        }
        updateHUD();
        break;
      }
    }
  }

  function update(dt) {
    if (mode !== 'playing') return;

    if (bannerTimer > 0) bannerTimer = Math.max(0, bannerTimer - dt);
    if (wideTimer > 0) wideTimer = Math.max(0, wideTimer - dt);
    if (multTimer > 0) { multTimer = Math.max(0, multTimer - dt); if (multTimer === 0) updateHUD(); }

    const targetW = wideTimer > 0 ? Math.min(230, basePaddleWidth(level) + 64) : basePaddleWidth(level);
    paddle.w += (targetW - paddle.w) * Math.min(1, dt * 10);

    const pSp = 540;
    if (keys.ArrowLeft || keys.KeyA) paddle.x -= pSp * dt;
    if (keys.ArrowRight || keys.KeyD) paddle.x += pSp * dt;
    paddle.x = Math.max(12, Math.min(W - 12 - paddle.w, paddle.x));

    // Sub-stepped physics prevents tunneling at high ball speeds
    const SUBSTEPS = 3;
    const subDt = dt / SUBSTEPS;
    for (const b of balls) {
      b.trail.push({ x: b.x, y: b.y });
      if (b.trail.length > 8) b.trail.shift();
      for (let s = 0; s < SUBSTEPS; s++) stepBall(b, subDt);
    }

    bricks = bricks.filter((br) => br.hp > 0);
    balls = balls.filter((b) => b.y < H + 30);

    if (balls.length === 0) {
      lives -= 1; updateHUD();
      if (lives <= 0) { gameOver(); return; }
      Audio?.playTone(190, 0.2, 'sawtooth', 0.1, 90);
      const sp = baseBallSpeed(level);
      spawnBall(paddle.x + paddle.w / 2, paddle.y - 26, (Math.random() < 0.5 ? -1 : 1) * sp * 0.55, -sp * 0.85);
    }

    for (const d of drops) {
      d.y += 170 * dt;
      if (d.y + 12 >= paddle.y && d.y - 12 <= paddle.y + paddle.h && d.x >= paddle.x && d.x <= paddle.x + paddle.w) {
        d.y = H + 99;
        Audio?.playFanfare([660, 880, 1046], 0.05, 0.1);
        if (d.type === 'wide') wideTimer = 10;
        else if (d.type === 'mult') { multTimer = 10; updateHUD(); }
        else if (balls.length < 6) {
          const src = balls[0] || { x: paddle.x + paddle.w / 2, y: paddle.y - 30 };
          spawnBall(src.x, src.y, -260, -330);
          spawnBall(src.x, src.y, 260, -330);
        }
      }
    }
    drops = drops.filter((d) => d.y < H + 30);

    if (bricks.length === 0) {
      level += 1; score += 150; bannerTimer = 1.6;
      buildBricks(level);
      balls = [];
      const sp = baseBallSpeed(level);
      spawnBall(paddle.x + paddle.w / 2, paddle.y - 28, sp * 0.55, -sp * 0.88);
      Audio?.playFanfare([523, 659, 784, 1046, 1318], 0.08, 0.13);
      Audio?.setIntensity(Math.min(1, (level - 1) / 6));
      updateHUD();
    }

    for (const p of particles) { p.x += p.vx * dt; p.y += p.vy * dt; p.life -= dt; }
    particles = particles.filter((p) => p.life > 0);
  }

  function render() {
    const bg = ctx.createLinearGradient(0, 0, W, H);
    bg.addColorStop(0, '#070b1e'); bg.addColorStop(1, '#1a0b36');
    ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);

    ctx.strokeStyle = 'rgba(56, 189, 248, 0.08)'; ctx.lineWidth = 1;
    for (let x = 0; x < W; x += 48) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke(); }
    for (let y = 0; y < H; y += 48) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }

    ctx.fillStyle = 'rgba(0, 229, 255, 0.55)'; ctx.fillRect(0, 0, 8, H);
    ctx.fillStyle = 'rgba(168, 85, 247, 0.55)'; ctx.fillRect(W - 8, 0, 8, H);

    for (const br of bricks) {
      ctx.fillStyle = br.color;
      ctx.beginPath(); ctx.roundRect(br.x, br.y, br.w, br.h, 6); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.28)';
      ctx.fillRect(br.x + 5, br.y + 4, br.w - 10, 6);
      if (br.hp > 1) { ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.roundRect(br.x, br.y, br.w, br.h, 6); ctx.stroke(); }
    }

    for (const d of drops) {
      const col = d.type === 'multi' ? '#00e5ff' : (d.type === 'wide' ? '#facc15' : '#4ade80');
      ctx.fillStyle = '#1e1b4b'; ctx.strokeStyle = col; ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.roundRect(d.x - 24, d.y - 11, 48, 22, 11); ctx.fill(); ctx.stroke();
      ctx.fillStyle = col; ctx.font = 'bold 12px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(d.type === 'multi' ? '×3' : (d.type === 'wide' ? 'WIDE' : '2×'), d.x, d.y + 1);
    }

    const pg = ctx.createLinearGradient(paddle.x, 0, paddle.x + paddle.w, 0);
    pg.addColorStop(0, '#00e5ff'); pg.addColorStop(0.5, '#38bdf8'); pg.addColorStop(1, '#a855f7');
    ctx.shadowColor = '#00e5ff'; ctx.shadowBlur = 16; ctx.fillStyle = pg;
    ctx.beginPath(); ctx.roundRect(paddle.x, paddle.y, paddle.w, paddle.h, 9); ctx.fill(); ctx.shadowBlur = 0;

    for (const b of balls) {
      b.trail.forEach((pt, idx) => {
        ctx.globalAlpha = (idx / b.trail.length) * 0.4; ctx.fillStyle = '#00e5ff';
        ctx.beginPath(); ctx.arc(pt.x, pt.y, b.r * (idx / b.trail.length), 0, Math.PI * 2); ctx.fill();
      });
      ctx.globalAlpha = 1; ctx.shadowColor = '#00e5ff'; ctx.shadowBlur = 18; ctx.fillStyle = '#ffffff';
      ctx.beginPath(); ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2); ctx.fill(); ctx.shadowBlur = 0;
    }

    for (const p of particles) { ctx.globalAlpha = Math.max(0, p.life * 2); ctx.fillStyle = p.color; ctx.fillRect(p.x - 3, p.y - 3, 6, 6); }
    ctx.globalAlpha = 1;

    if (bannerTimer > 0) {
      ctx.textAlign = 'center'; ctx.fillStyle = '#facc15'; ctx.font = '900 38px "Segoe UI", sans-serif';
      ctx.fillText(`LEVEL ${level}!`, W / 2, H / 2);
    }
  }

  function loop(ts) {
    const dt = Math.min(0.04, Math.max(0.001, (ts - (lastTs || ts)) / 1000));
    lastTs = ts;
    update(dt); render();
    requestAnimationFrame(loop);
  }

  window.addEventListener('keydown', (e) => {
    if (document.activeElement === playerInput) return;
    if (['ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
    keys[e.code] = true;
    if (e.code === 'KeyP' || e.code === 'Escape') togglePause();
  }, { passive: false });
  window.addEventListener('keyup', (e) => { keys[e.code] = false; });

  canvas.addEventListener('pointermove', (e) => {
    if (mode !== 'playing') return;
    const rect = canvas.getBoundingClientRect();
    const cx = ((e.clientX - rect.left) / rect.width) * W;
    paddle.x = Math.max(12, Math.min(W - 12 - paddle.w, cx - paddle.w / 2));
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
