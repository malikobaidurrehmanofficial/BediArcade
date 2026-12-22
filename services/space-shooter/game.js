'use strict';

(function () {
  const GAME_ID = 'space-shooter';
  const BEST_KEY = 'bediarcade_best_space-shooter';
  const PLAYER_KEY = 'bediarcade_player';
  const Audio = window.BediGameAudio;

  const canvas = document.getElementById('gameCanvas');
  const ctx = canvas.getContext('2d');
  const W = canvas.width, H = canvas.height;

  const scoreVal = document.getElementById('scoreVal');
  const waveVal = document.getElementById('waveVal');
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

  const stars = Array.from({ length: 110 }, () => ({
    x: Math.random() * W, y: Math.random() * H,
    r: 0.8 + Math.random() * 1.9, sp: 25 + Math.random() * 95
  }));

  let mode = 'title'; // title | playing | paused | gameover
  let ship, bullets, eBullets, enemies, boss, asteroids, drops, particles, keys, score, wave, lives, fireCd, rapidTimer, shieldTimer, invuln, astTimer, waveBannerTimer, enemyDir, lastTs;
  let best = Number.parseInt(localStorage.getItem(BEST_KEY) || '0', 10) || 0;
  bestVal.textContent = best.toLocaleString();
  keys = {};

  function reset() {
    ship = { x: W / 2, y: H - 72, w: 46, h: 42 };
    bullets = []; eBullets = []; enemies = []; boss = null; asteroids = []; drops = []; particles = [];
    score = 0; wave = 1; lives = 3; fireCd = 0; rapidTimer = 0; shieldTimer = 0; invuln = 0; astTimer = 2.4;
    waveBannerTimer = 0; enemyDir = 1;
    spawnWave(1);
    updateHUD();
  }

  function spawnWave(num) {
    enemies = []; boss = null;
    if (num % 5 === 0) {
      // Boss every 5th wave!
      boss = {
        x: W / 2, y: 110, dir: 1,
        hp: 18 + num * 4, maxHp: 18 + num * 4,
        fireCd: 1.0, phase: 0
      };
      Audio?.playDramaticSting();
      return;
    }

    const pattern = (num - 1) % 3; // 0: grid, 1: V-formation, 2: diamond
    const colors = ['#a855f7', '#4ade80', '#ef4444'];
    if (pattern === 0) {
      const rows = Math.min(4, 2 + Math.floor(num / 2));
      const cols = Math.min(9, 6 + (num % 3));
      const gx = 76, gy = 56, sx = (W - (cols - 1) * gx) / 2;
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const hp = r === 0 && num >= 2 ? 2 : 1;
          enemies.push({ x: sx + c * gx, y: 78 + r * gy, hp, maxHp: hp, color: colors[r % 3], fireCd: 1.4 + Math.random() * 3.2 });
        }
      }
    } else if (pattern === 1) {
      // V-formation
      for (let i = -4; i <= 4; i++) {
        const hp = Math.abs(i) <= 1 ? 2 : 1;
        enemies.push({ x: W / 2 + i * 74, y: 75 + (4 - Math.abs(i)) * 34, hp, maxHp: hp, color: colors[Math.abs(i) % 3], fireCd: 1.2 + Math.random() * 2.8 });
        if (Math.abs(i) <= 2) {
          enemies.push({ x: W / 2 + i * 74, y: 138 + (2 - Math.abs(i)) * 28, hp: 1, maxHp: 1, color: '#38bdf8', fireCd: 1.8 + Math.random() * 2.5 });
        }
      }
    } else {
      // Diamond swarm
      const counts = [1, 3, 5, 3, 1];
      counts.forEach((cnt, r) => {
        const sx = W / 2 - ((cnt - 1) * 78) / 2;
        for (let c = 0; c < cnt; c++) {
          const hp = r === 2 ? 2 : 1;
          enemies.push({ x: sx + c * 78, y: 66 + r * 42, hp, maxHp: hp, color: colors[r % 3], fireCd: 1.2 + Math.random() * 3.0 });
        }
      });
    }
  }

  function updateHUD() {
    scoreVal.textContent = score.toLocaleString();
    waveVal.textContent = boss ? `${wave} BOSS` : String(wave);
    bestVal.textContent = best.toLocaleString();
    livesVal.textContent = '❤️'.repeat(Math.max(0, lives)) || '0';
  }

  function boom(x, y, color, count = 14) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2, sp = 55 + Math.random() * 195;
      particles.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: 0.42 + Math.random() * 0.25, color });
    }
  }

  function start() {
    Audio?.unlock();
    reset();
    mode = 'playing';
    startOverlay.classList.add('hidden');
    pauseOverlay.classList.add('hidden');
    gameOverOverlay.classList.add('hidden');
    Audio?.playMusic('space-shooter', { restart: true, intensity: 0 });
    lastTs = performance.now();
  }

  function togglePause() {
    if (mode === 'playing') { mode = 'paused'; Audio?.pauseMusic(); pauseOverlay.classList.remove('hidden'); }
    else if (mode === 'paused') { mode = 'playing'; Audio?.resumeMusic(); pauseOverlay.classList.add('hidden'); lastTs = performance.now(); }
  }

  function damagePlayer() {
    if (invuln > 0) return;
    if (shieldTimer > 0) {
      shieldTimer = 0; invuln = 1.0; boom(ship.x, ship.y, '#00e5ff', 14);
      Audio?.playTone(520, 0.2, 'sawtooth', 0.11, 180); return;
    }
    lives -= 1; invuln = 1.4; boom(ship.x, ship.y, '#fb923c', 18);
    Audio?.playTone(180, 0.25, 'sawtooth', 0.15, 55); Audio?.playNoise(0.2, 500, 0.12);
    updateHUD();
    if (lives <= 0) gameOver();
  }

  function gameOver() {
    mode = 'gameover';
    Audio?.stopMusic();
    if (score > best) { best = score; try { localStorage.setItem(BEST_KEY, String(best)); } catch {} }
    updateHUD();
    document.getElementById('finalScore').textContent = score.toLocaleString();
    document.getElementById('finalWave').textContent = String(wave);
    document.getElementById('finalBest').textContent = best.toLocaleString();
    try { playerInput.value = localStorage.getItem(PLAYER_KEY) || ''; } catch {}
    submitBtn.disabled = false; submitStatus.textContent = ''; submitStatus.className = 'status';
    gameOverOverlay.classList.remove('hidden');
  }

  function drawInvader(e) {
    ctx.save(); ctx.translate(e.x, e.y);
    ctx.fillStyle = e.hp > 1 ? '#facc15' : e.color;
    ctx.shadowColor = ctx.fillStyle; ctx.shadowBlur = 10;
    ctx.fillRect(-18, -10, 36, 18); ctx.fillRect(-12, -16, 6, 6); ctx.fillRect(6, -16, 6, 6);
    ctx.fillRect(-22, -2, 6, 10); ctx.fillRect(16, -2, 6, 10);
    ctx.fillRect(-12, 8, 8, 6); ctx.fillRect(4, 8, 8, 6);
    ctx.shadowBlur = 0; ctx.fillStyle = '#070b1a';
    ctx.fillRect(-9, -4, 6, 6); ctx.fillRect(3, -4, 6, 6);
    ctx.restore();
  }

  function drawBoss(b) {
    ctx.save(); ctx.translate(b.x, b.y);
    ctx.shadowColor = '#f43f5e'; ctx.shadowBlur = 22;
    ctx.fillStyle = '#be123c';
    ctx.beginPath(); ctx.roundRect(-78, -32, 156, 64, 16); ctx.fill();
    ctx.fillStyle = '#e11d48';
    ctx.fillRect(-96, -10, 22, 34); ctx.fillRect(74, -10, 22, 34);
    ctx.shadowBlur = 0;
    ctx.fillStyle = '#fef08a';
    ctx.beginPath(); ctx.arc(-28, -4, 12, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(28, -4, 12, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(-32, -8, 8, 8); ctx.fillRect(24, -8, 8, 8);
    // HP bar above boss
    const pct = Math.max(0, b.hp / b.maxHp);
    ctx.fillStyle = 'rgba(0,0,0,0.6)'; ctx.fillRect(-70, -48, 140, 9);
    ctx.fillStyle = '#fb7185'; ctx.fillRect(-70, -48, 140 * pct, 9);
    ctx.restore();
  }

  function drawShip(ts) {
    if (invuln > 0 && Math.floor(invuln * 14) % 2 === 0) return;
    ctx.save(); ctx.translate(ship.x, ship.y);
    const fl = 14 + Math.sin(ts / 35) * 6;
    ctx.fillStyle = '#00e5ff';
    ctx.beginPath(); ctx.moveTo(-12, 16); ctx.lineTo(-7, 16 + fl); ctx.lineTo(-2, 16);
    ctx.moveTo(2, 16); ctx.lineTo(7, 16 + fl); ctx.lineTo(12, 16); ctx.fill();
    ctx.fillStyle = '#e2e8f0';
    ctx.beginPath(); ctx.moveTo(0, -24); ctx.lineTo(28, 16); ctx.lineTo(10, 12); ctx.lineTo(0, 18); ctx.lineTo(-10, 12); ctx.lineTo(-28, 16); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#ef4444';
    ctx.beginPath(); ctx.moveTo(-18, 2); ctx.lineTo(-26, 14); ctx.lineTo(-12, 10); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.moveTo(18, 2); ctx.lineTo(26, 14); ctx.lineTo(12, 10); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#38bdf8'; ctx.beginPath(); ctx.ellipse(0, -4, 8, 12, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#e0f2fe'; ctx.beginPath(); ctx.ellipse(-2, -7, 3, 5, 0, 0, Math.PI * 2); ctx.fill();
    if (shieldTimer > 0) { ctx.strokeStyle = '#00e5ff'; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.arc(0, 0, 34, 0, Math.PI * 2); ctx.stroke(); }
    ctx.restore();
  }

  function render(ts) {
    const bg = ctx.createRadialGradient(W * 0.72, H * 0.25, 30, W * 0.5, H * 0.5, W * 0.8);
    bg.addColorStop(0, '#31105c'); bg.addColorStop(0.5, '#0f0c2e'); bg.addColorStop(1, '#040512');
    ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);

    ctx.fillStyle = 'rgba(168, 85, 247, 0.28)'; ctx.beginPath(); ctx.arc(140, 110, 56, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(56, 189, 248, 0.22)'; ctx.beginPath(); ctx.arc(780, 490, 95, 0, Math.PI * 2); ctx.fill();

    ctx.fillStyle = '#ffffff';
    for (const s of stars) { ctx.globalAlpha = 0.4 + s.r * 0.25; ctx.beginPath(); ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2); ctx.fill(); }
    ctx.globalAlpha = 1;

    for (const a of asteroids) {
      ctx.save(); ctx.translate(a.x, a.y); ctx.rotate(a.rot);
      ctx.fillStyle = '#64748b'; ctx.strokeStyle = '#94a3b8'; ctx.lineWidth = 2;
      ctx.beginPath();
      for (let i = 0; i < 7; i++) {
        const ang = (i / 7) * Math.PI * 2, rad = a.r * (0.82 + (i % 2) * 0.24);
        if (i === 0) ctx.moveTo(Math.cos(ang) * rad, Math.sin(ang) * rad);
        else ctx.lineTo(Math.cos(ang) * rad, Math.sin(ang) * rad);
      }
      ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.restore();
    }

    for (const e of enemies) drawInvader(e);
    if (boss) drawBoss(boss);

    for (const d of drops) {
      ctx.fillStyle = d.type === 'rapid' ? '#facc15' : '#00e5ff';
      ctx.beginPath(); ctx.arc(d.x, d.y, 12, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#070b1a'; ctx.font = 'bold 12px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(d.type === 'rapid' ? '⚡' : '🛡', d.x, d.y + 1);
    }

    // Distinct player lasers (bright cyan/orange vertical bolts)
    ctx.fillStyle = '#00e5ff';
    for (const b of bullets) { ctx.fillRect(b.x - 2.5, b.y - 12, 5, 18); }

    // Distinct enemy projectiles (glowing magenta/red orbs)
    for (const b of eBullets) {
      ctx.fillStyle = '#f43f5e';
      ctx.beginPath(); ctx.arc(b.x, b.y, 5.5, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#fef08a';
      ctx.beginPath(); ctx.arc(b.x, b.y, 2.5, 0, Math.PI * 2); ctx.fill();
    }

    drawShip(ts);

    for (const p of particles) { ctx.globalAlpha = Math.max(0, p.life * 2); ctx.fillStyle = p.color; ctx.beginPath(); ctx.arc(p.x, p.y, 3.5, 0, Math.PI * 2); ctx.fill(); }
    ctx.globalAlpha = 1;

    if (waveBannerTimer > 0) {
      ctx.textAlign = 'center';
      ctx.fillStyle = '#facc15';
      ctx.font = '900 38px "Segoe UI", sans-serif';
      ctx.fillText(wave % 5 === 0 ? `⚠ BOSS WAVE ${wave}` : `WAVE ${wave}`, W / 2, H / 2 - 20);
    }
  }

  function update(dt) {
    for (const s of stars) { s.y += s.sp * dt; if (s.y > H) { s.y = 0; s.x = Math.random() * W; } }
    if (mode !== 'playing') return;

    Audio?.setIntensity(Math.min(1, (wave - 1) / 6 + (boss ? 0.45 : 0)));

    if (waveBannerTimer > 0) {
      waveBannerTimer -= dt;
      if (waveBannerTimer <= 0 && enemies.length === 0 && !boss) {
        spawnWave(wave);
        updateHUD();
      }
    }

    const sp = 400;
    if (keys.ArrowLeft || keys.KeyA) ship.x -= sp * dt;
    if (keys.ArrowRight || keys.KeyD) ship.x += sp * dt;
    if (keys.ArrowUp || keys.KeyW) ship.y -= sp * 0.7 * dt;
    if (keys.ArrowDown || keys.KeyS) ship.y += sp * 0.7 * dt;
    ship.x = Math.max(32, Math.min(W - 32, ship.x));
    ship.y = Math.max(H * 0.5, Math.min(H - 36, ship.y));

    if (invuln > 0) invuln -= dt;
    if (rapidTimer > 0) rapidTimer -= dt;
    if (shieldTimer > 0) shieldTimer -= dt;

    fireCd -= dt;
    if (fireCd <= 0) {
      fireCd = rapidTimer > 0 ? 0.11 : 0.22;
      if (rapidTimer > 0) {
        bullets.push({ x: ship.x - 14, y: ship.y - 12 }, { x: ship.x + 14, y: ship.y - 12 });
      } else {
        bullets.push({ x: ship.x, y: ship.y - 22 });
      }
      Audio?.playTone(690, 0.045, 'triangle', 0.04, 340);
    }

    for (const b of bullets) b.y -= 640 * dt;
    bullets = bullets.filter((b) => b.y > -20);
    for (const b of eBullets) { b.x += (b.vx || 0) * dt; b.y += (b.vy || 290) * dt; }
    eBullets = eBullets.filter((b) => b.y < H + 20 && b.x > -20 && b.x < W + 20);

    // Boss logic
    if (boss) {
      boss.phase += dt * 1.4;
      boss.x = W / 2 + Math.sin(boss.phase) * (W / 2 - 130);
      boss.fireCd -= dt;
      if (boss.fireCd <= 0) {
        boss.fireCd = Math.max(0.65, 1.3 - wave * 0.04);
        // 3-way fan spread
        eBullets.push({ x: boss.x, y: boss.y + 30, vx: -110, vy: 260 });
        eBullets.push({ x: boss.x, y: boss.y + 30, vx: 0, vy: 300 });
        eBullets.push({ x: boss.x, y: boss.y + 30, vx: 110, vy: 260 });
      }
    }

    // Normal formation logic
    const eSpeed = Math.min(160, 48 + wave * 11);
    let flip = false;
    for (const e of enemies) {
      e.x += enemyDir * eSpeed * dt;
      if (e.x < 36 || e.x > W - 36) flip = true;
      e.fireCd -= dt;
      if (e.fireCd <= 0) {
        e.fireCd = Math.max(1.0, 4.0 - wave * 0.22) + Math.random() * 2;
        eBullets.push({ x: e.x, y: e.y + 14, vx: 0, vy: Math.min(390, 260 + wave * 14) });
      }
    }
    if (flip) {
      enemyDir *= -1;
      for (const e of enemies) { e.y += 18; if (e.y > ship.y - 36) { damagePlayer(); e.y -= 48; } }
    }

    // Asteroids
    astTimer -= dt;
    if (astTimer <= 0) {
      astTimer = Math.max(1.0, 2.8 - wave * 0.14);
      asteroids.push({ x: 40 + Math.random() * (W - 80), y: -30, r: 16 + Math.random() * 14, vy: 110 + Math.random() * 90, rot: 0, vr: (Math.random() - 0.5) * 3 });
    }
    for (const a of asteroids) {
      a.y += a.vy * dt; a.rot += a.vr * dt;
      if (Math.hypot(a.x - ship.x, a.y - ship.y) < a.r + 20) { a.y = H + 99; damagePlayer(); }
    }
    asteroids = asteroids.filter((a) => a.y < H + 40);

    // Bullet collisions
    for (const b of bullets) {
      if (boss && Math.abs(b.x - boss.x) < 82 && Math.abs(b.y - boss.y) < 34) {
        b.y = -999; boss.hp -= 1;
        boom(b.x, boss.y + 20, '#fef08a', 4);
        Audio?.playTone(220, 0.05, 'square', 0.05, 140);
        if (boss.hp <= 0) {
          score += 1000 * wave;
          boom(boss.x, boss.y, '#fb7185', 38);
          Audio?.playFanfare([523, 659, 784, 1046, 1318], 0.07, 0.14);
          drops.push({ x: boss.x - 24, y: boss.y, type: 'rapid' }, { x: boss.x + 24, y: boss.y, type: 'shield' });
          boss = null; updateHUD();
        }
        continue;
      }
      for (const e of enemies) {
        if (Math.abs(b.x - e.x) < 22 && Math.abs(b.y - e.y) < 16) {
          b.y = -999; e.hp -= 1;
          if (e.hp <= 0) {
            score += 50 * wave; boom(e.x, e.y, e.color, 12);
            Audio?.playTone(240, 0.11, 'sawtooth', 0.07, 90);
            if (Math.random() < 0.15) drops.push({ x: e.x, y: e.y, type: Math.random() < 0.5 ? 'rapid' : 'shield' });
            updateHUD();
          } else {
            Audio?.playTone(360, 0.05, 'square', 0.05);
          }
          break;
        }
      }
      for (const a of asteroids) {
        if (Math.hypot(b.x - a.x, b.y - a.y) < a.r + 4) {
          b.y = -999; a.y = H + 99; score += 20; boom(a.x, a.y, '#94a3b8', 8); updateHUD();
        }
      }
    }
    enemies = enemies.filter((e) => e.hp > 0);

    for (const b of eBullets) {
      if (Math.abs(b.x - ship.x) < 22 && Math.abs(b.y - ship.y) < 18) { b.y = H + 99; damagePlayer(); }
    }
    for (const d of drops) {
      d.y += 120 * dt;
      if (Math.hypot(d.x - ship.x, d.y - ship.y) < 30) {
        d.y = H + 99;
        if (d.type === 'rapid') rapidTimer = 7.5; else shieldTimer = 9;
        Audio?.playFanfare([660, 990], 0.05, 0.1);
      }
    }
    drops = drops.filter((d) => d.y < H + 30);

    // Wave clear with brief recovery period
    if (enemies.length === 0 && !boss && waveBannerTimer <= 0) {
      wave += 1; score += 200; waveBannerTimer = 1.65;
      updateHUD();
      Audio?.playFanfare([523, 659, 784, 1046], 0.07, 0.11);
    }

    for (const p of particles) { p.x += p.vx * dt; p.y += p.vy * dt; p.life -= dt; }
    particles = particles.filter((p) => p.life > 0);
  }

  function loop(ts) {
    const dt = Math.min(0.05, Math.max(0.001, (ts - (lastTs || ts)) / 1000));
    lastTs = ts;
    update(dt); render(ts);
    requestAnimationFrame(loop);
  }

  window.addEventListener('keydown', (e) => {
    if (document.activeElement === playerInput) return;
    if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Space'].includes(e.code)) e.preventDefault();
    keys[e.code] = true;
    if (e.code === 'KeyP' || e.code === 'Escape') togglePause();
  }, { passive: false });
  window.addEventListener('keyup', (e) => { keys[e.code] = false; });

  canvas.addEventListener('pointermove', (e) => {
    if (mode !== 'playing' || (e.pointerType === 'mouse' && e.buttons === 0)) return;
    const rect = canvas.getBoundingClientRect();
    ship.x = Math.max(32, Math.min(W - 32, ((e.clientX - rect.left) / rect.width) * W));
    ship.y = Math.max(H * 0.5, Math.min(H - 36, ((e.clientY - rect.top) / rect.height) * H));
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
