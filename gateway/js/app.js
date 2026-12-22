'use strict';

(function () {
  const PLAYER_KEY = 'bediarcade_player';
  const HEALTH_REFRESH_MS = 15000;

  const GAMES = [
    {
      id: 'campus-escape',
      name: 'Campus Escape',
      subtitle: 'The Monitor Heist',
      genre: '3D Endless Runner',
      description: 'Sprint through a Pakistani university campus with a stolen lab monitor while dodging obstacles and outrunning whistle-blowing proctors.',
      route: '/games/campus-escape/',
      healthUrl: '/api/health/campus-escape',
      thumbWebp: '/assets/thumbnails/runner.webp',
      thumbFallback: '/assets/thumbnails/runner.png',
      icon: '🏃',
      featured: true,
      bestKey: 'bediarcade_best_campus-escape'
    },
    {
      id: 'neon-snake',
      name: 'Neon Snake',
      genre: 'Arcade Classic',
      description: 'Guide a glowing cyber-snake across a dark neon grid, snag bonus coins, chase speed combos, and never bite your own tail.',
      route: '/games/neon-snake/',
      healthUrl: '/api/health/neon-snake',
      thumbWebp: '/assets/thumbnails/snake.webp',
      thumbFallback: '/assets/thumbnails/snake.png',
      icon: '🐍',
      featured: false,
      bestKey: 'bediarcade_best_neon-snake'
    },
    {
      id: 'flappy-dash',
      name: 'Flappy Dash',
      genre: 'Reflex Flyer',
      description: 'Soar above campus rooftops with your red scarf fluttering in the breeze. Thread green pipes, grab golden stars, and beat your streak.',
      route: '/games/flappy-dash/',
      healthUrl: '/api/health/flappy-dash',
      thumbWebp: '/assets/thumbnails/flappy.webp',
      thumbFallback: '/assets/thumbnails/flappy.png',
      icon: '🪽',
      featured: false,
      bestKey: 'bediarcade_best_flappy-dash'
    },
    {
      id: 'space-shooter',
      name: 'Space Shooter',
      genre: 'Galactic Shooter',
      description: 'Pilot your star-fighter through asteroid belts and pixel alien waves. Collect rapid-fire shields and survive escalating boss formations.',
      route: '/games/space-shooter/',
      healthUrl: '/api/health/space-shooter',
      thumbWebp: '/assets/thumbnails/plane.webp',
      thumbFallback: '/assets/thumbnails/plane.png',
      icon: '🚀',
      featured: false,
      bestKey: 'bediarcade_best_space-shooter'
    },
    {
      id: 'brick-breaker',
      name: 'Brick Breaker',
      genre: 'Retro Action',
      description: 'Shatter vibrant neon brick walls with an electrified energy ball, multi-ball power-ups, wide paddles, and combo multipliers.',
      route: '/games/brick-breaker/',
      healthUrl: '/api/health/brick-breaker',
      thumbWebp: null,
      thumbFallback: '/assets/thumbnails/brickbreaker.svg',
      icon: '🧱',
      featured: false,
      bestKey: 'bediarcade_best_brick-breaker'
    },
    {
      id: 'skystack',
      name: 'SkyStack',
      subtitle: 'Build Beyond the Clouds',
      genre: 'Tower Builder',
      description: 'Drop swinging building blocks from a construction crane to stack the tallest skyscraper beyond the clouds while keeping it steady.',
      route: '/skystack/',
      healthUrl: '/skystack/health',
      thumbWebp: null,
      thumbFallback: '/assets/thumbnails/skystack.svg',
      icon: '🏗️',
      featured: false,
      bestKey: 'bediarcade_best_skystack'
    }
  ];

  const ALL_SERVICES = [
    ...GAMES.map((g) => ({
      id: g.id,
      name: g.name,
      route: g.route,
      role: 'Game Microservice',
      healthUrl: g.healthUrl
    })),
    {
      id: 'leaderboard',
      name: 'Leaderboard API',
      route: '/api/leaderboard',
      role: 'Express + JSON Volume',
      healthUrl: '/api/health/leaderboard'
    }
  ];

  const GAME_NAME_MAP = Object.fromEntries(GAMES.map((g) => [g.id, g.name]));

  const state = {
    serviceStatus: {},
    activeFilter: 'all',
    remoteBest: {},
    healthTimer: null
  };

  // ---------- Helpers ----------
  function escapeHtml(value) {
    return String(value).replace(/[&<>"']/g, (ch) => ({
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;'
    }[ch]));
  }

  function formatNumber(n) {
    return Number(n || 0).toLocaleString();
  }

  function formatRelativeDate(iso) {
    if (!iso) return '—';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '—';
    return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
  }

  function getLocalBest(game) {
    try {
      const local = Number.parseInt(localStorage.getItem(game.bestKey) || '0', 10) || 0;
      const remote = Number(state.remoteBest[game.id] || 0);
      return Math.max(local, remote);
    } catch {
      return Number(state.remoteBest[game.id] || 0);
    }
  }

  function getPlayerName() {
    try {
      return localStorage.getItem(PLAYER_KEY) || 'Player';
    } catch {
      return 'Player';
    }
  }

  function setPlayerName(name) {
    const clean = String(name || '').replace(/[^\p{L}\p{N}\s._-]/gu, '').trim().slice(0, 24) || 'Player';
    try {
      localStorage.setItem(PLAYER_KEY, clean);
    } catch {
      // Ignore storage error
    }
    const el = document.getElementById('playerChipName');
    if (el) el.textContent = clean;
    return clean;
  }

  // ---------- Render Games ----------
  function renderGames() {
    const grid = document.getElementById('gamesGrid');
    if (!grid) return;

    grid.innerHTML = GAMES.map((game) => {
      const st = state.serviceStatus[game.id];
      const isChecked = Boolean(st);
      const isOnline = st ? st.online : null;
      const pillClass = isOnline === true ? 'online' : isOnline === false ? 'offline' : 'checking';
      const pillLabel = isOnline === true ? 'Online' : isOnline === false ? 'Offline' : 'Checking';
      const best = getLocalBest(game);

      const mediaHtml = game.thumbWebp
        ? `<picture>
            <source srcset="${game.thumbWebp}" type="image/webp">
            <img src="${game.thumbFallback}" alt="${escapeHtml(game.name)} thumbnail" class="game-thumb" loading="lazy" decoding="async" data-fallback-title="${escapeHtml(game.name)}" data-fallback-icon="${game.icon}">
          </picture>`
        : `<img src="${game.thumbFallback}" alt="${escapeHtml(game.name)} thumbnail" class="game-thumb" loading="lazy" decoding="async" data-fallback-title="${escapeHtml(game.name)}" data-fallback-icon="${game.icon}">`;

      const actionBtn = isOnline === false
        ? `<span class="btn btn-disabled" aria-disabled="true">Service Unavailable</span>`
        : `<a href="${game.route}" class="btn btn-primary" data-play-link="true">
            <svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor" aria-hidden="true"><polygon points="6 4 20 12 6 20 6 4"/></svg>
            Play ${escapeHtml(game.name)}
          </a>`;

      return `
        <article class="game-card" data-game-id="${game.id}">
          <div class="game-thumb-wrap">
            ${mediaHtml}
            ${game.featured ? '<span class="card-featured-tag">★ Featured</span>' : ''}
            <span class="status-pill card-status-badge ${pillClass}">
              <span class="dot"></span>
              <span>${pillLabel}</span>
            </span>
          </div>
          <div class="game-body">
            <div class="game-meta-row">
              <span class="genre-pill">${escapeHtml(game.genre)}</span>
              <span class="game-best" title="Personal Best">Best: ${formatNumber(best)}</span>
            </div>
            <h3 class="game-title">${escapeHtml(game.name)}</h3>
            <p class="game-desc">${escapeHtml(game.description)}</p>
            <div class="game-actions">
              ${actionBtn}
            </div>
          </div>
        </article>
      `;
    }).join('');

    // Wire image error fallback safely (no broken image icons)
    grid.querySelectorAll('img.game-thumb').forEach((img) => {
      img.addEventListener('error', function onErr() {
        const wrap = this.closest('.game-thumb-wrap');
        if (!wrap) return;
        const icon = this.dataset.fallbackIcon || '🎮';
        const title = this.dataset.fallbackTitle || 'BediArcade Game';
        const pic = this.closest('picture') || this;
        const fb = document.createElement('div');
        fb.className = 'thumb-fallback';
        fb.innerHTML = `<span>${escapeHtml(icon)}</span><div>${escapeHtml(title)}</div>`;
        pic.replaceWith(fb);
      }, { once: true });
    });

    // Sound feedback on play click
    grid.querySelectorAll('[data-play-link="true"]').forEach((link) => {
      link.addEventListener('click', () => window.BediAudio && window.BediAudio.playClick());
    });

    // Sync featured hero stats
    const campus = GAMES[0];
    const heroBest = document.getElementById('heroPersonalBest');
    if (heroBest) heroBest.textContent = formatNumber(getLocalBest(campus));

    const heroStatus = document.getElementById('heroServiceStatus');
    const heroPlayBtn = document.getElementById('heroPlayBtn');
    const campusSt = state.serviceStatus['campus-escape'];
    if (heroStatus && isCheckedAny(campusSt)) {
      heroStatus.className = `status-pill ${campusSt.online ? 'online' : 'offline'}`;
      heroStatus.querySelector('.status-text').textContent = campusSt.online ? 'Service Online' : 'Service Offline';
    }
    if (heroPlayBtn && campusSt) {
      if (campusSt.online) {
        heroPlayBtn.classList.remove('btn-disabled');
        heroPlayBtn.removeAttribute('aria-disabled');
      } else {
        heroPlayBtn.classList.add('btn-disabled');
        heroPlayBtn.setAttribute('aria-disabled', 'true');
      }
    }
  }

  function isCheckedAny(val) {
    return Boolean(val && typeof val.online === 'boolean');
  }

  // ---------- Health Monitoring ----------
  async function pingService(svc) {
    const start = performance.now();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3500);
    try {
      const res = await fetch(svc.healthUrl, { cache: 'no-store', signal: controller.signal });
      const latency = Math.round(performance.now() - start);
      let ok = res.ok;
      if (ok) {
        try {
          const data = await res.json();
          if (data && data.status && data.status !== 'ok') ok = false;
        } catch {
          // Non-JSON 200 still treated as healthy
        }
      }
      return { online: ok, latency, code: res.status };
    } catch {
      return { online: false, latency: null, code: 0 };
    } finally {
      clearTimeout(timer);
    }
  }

  async function checkAllServices() {
    const results = await Promise.all(
      ALL_SERVICES.map(async (svc) => [svc.id, await pingService(svc)])
    );
    for (const [id, result] of results) {
      state.serviceStatus[id] = result;
    }

    // Gateway self-check
    const gw = await pingService({ healthUrl: '/api/health/gateway' });
    const gwEl = document.getElementById('gatewayStatusText');
    if (gwEl) {
      gwEl.textContent = gw.online ? 'Online' : 'Degraded';
      gwEl.className = `summary-value ${gw.online ? 'summary-ok' : 'summary-bad'}`;
    }

    const nowLabel = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    const lastCheckedEl = document.getElementById('statusLastChecked');
    if (lastCheckedEl) lastCheckedEl.textContent = `Last checked: ${nowLabel}`;

    renderGames();
    renderStatusDashboard();
  }

  function renderStatusDashboard() {
    const grid = document.getElementById('statusGrid');
    const onlineCountEl = document.getElementById('servicesOnlineCount');
    const totalCountEl = document.getElementById('servicesTotalCount');
    const faultAlert = document.getElementById('faultAlert');
    const faultAlertText = document.getElementById('faultAlertText');
    if (!grid) return;

    let onlineCount = 0;
    const offlineNames = [];

    grid.innerHTML = ALL_SERVICES.map((svc) => {
      const st = state.serviceStatus[svc.id];
      const online = st ? st.online : null;
      if (online === true) onlineCount += 1;
      if (online === false) offlineNames.push(svc.name);

      const cardClass = online === true ? 'is-online' : online === false ? 'is-offline' : '';
      const pillClass = online === true ? 'online' : online === false ? 'offline' : 'checking';
      const label = online === true ? 'Online' : online === false ? 'Offline' : 'Checking';
      const latencyText = st && st.latency !== null ? `${st.latency} ms` : (online === false ? 'Unreachable' : '—');

      return `
        <div class="service-card ${cardClass}">
          <div class="service-top">
            <span class="service-name">${escapeHtml(svc.name)}</span>
            <span class="status-pill ${pillClass}">
              <span class="dot"></span>
              <span>${label}</span>
            </span>
          </div>
          <div class="service-route">${escapeHtml(svc.route)}</div>
          <div class="service-bottom">
            <span>${escapeHtml(svc.role)}</span>
            <span class="service-latency">${escapeHtml(latencyText)}</span>
          </div>
        </div>
      `;
    }).join('');

    if (onlineCountEl) {
      onlineCountEl.textContent = String(onlineCount);
      onlineCountEl.className = onlineCount === ALL_SERVICES.length ? 'summary-ok' : (onlineCount === 0 ? 'summary-bad' : 'summary-warn');
    }
    if (totalCountEl) totalCountEl.textContent = String(ALL_SERVICES.length);

    if (faultAlert && faultAlertText) {
      if (offlineNames.length > 0) {
        faultAlertText.textContent = `${offlineNames.join(', ')} ${offlineNames.length === 1 ? 'is' : 'are'} currently unavailable.`;
        faultAlert.classList.remove('hidden');
      } else {
        faultAlert.classList.add('hidden');
      }
    }
  }

  // ---------- Leaderboard ----------
  async function loadLeaderboard(gameFilter = state.activeFilter) {
    state.activeFilter = gameFilter;
    const body = document.getElementById('leaderboardBody');
    const wrap = document.getElementById('leaderboardTableWrap');
    const empty = document.getElementById('leaderboardEmpty');
    const offline = document.getElementById('leaderboardOffline');
    if (!body || !wrap || !empty || !offline) return;

    const query = gameFilter && gameFilter !== 'all' ? `?game=${encodeURIComponent(gameFilter)}&limit=15` : '?limit=15';

    try {
      const res = await fetch(`/api/leaderboard${query}`, { cache: 'no-store' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      offline.classList.add('hidden');

      const scores = Array.isArray(data.scores) ? data.scores : [];
      if (scores.length === 0) {
        wrap.classList.add('hidden');
        empty.classList.remove('hidden');
        body.innerHTML = '';
      } else {
        empty.classList.add('hidden');
        wrap.classList.remove('hidden');
        body.innerHTML = scores.map((entry) => {
          const rankClass = entry.rank <= 3 ? `rank-${entry.rank}` : '';
          const gameLabel = GAME_NAME_MAP[entry.game] || entry.game;
          return `
            <tr>
              <td class="col-rank"><span class="rank-badge ${rankClass}">#${entry.rank}</span></td>
              <td><strong>${escapeHtml(entry.player)}</strong></td>
              <td><span class="genre-pill">${escapeHtml(gameLabel)}</span></td>
              <td class="col-score">${formatNumber(entry.score)}</td>
              <td class="col-date">${escapeHtml(formatRelativeDate(entry.createdAt))}</td>
            </tr>
          `;
        }).join('');
      }
    } catch {
      wrap.classList.add('hidden');
      empty.classList.add('hidden');
      offline.classList.remove('hidden');
    }
  }

  async function syncRemoteBest() {
    try {
      const player = getPlayerName();
      const res = await fetch(`/api/leaderboard/best?player=${encodeURIComponent(player)}`, { cache: 'no-store' });
      if (!res.ok) return;
      const data = await res.json();
      if (data && data.best) {
        state.remoteBest = data.best;
        renderGames();
      }
    } catch {
      // Non-fatal
    }
  }

  // ---------- UI Controls ----------
  function syncAudioUI() {
    const audio = window.BediAudio;
    if (!audio) return;
    const muted = audio.isMuted();
    const musicOn = audio.isMusicEnabled();
    const sfxOn = audio.isSfxEnabled();
    const mVol = Math.round(audio.getMusicVolume() * 100);
    const sVol = Math.round(audio.getSfxVolume() * 100);

    const soundBtn = document.getElementById('soundToggle');
    if (soundBtn) {
      soundBtn.classList.toggle('muted', muted || (!musicOn && !sfxOn));
    }
    const musicBtn = document.getElementById('musicToggle');
    if (musicBtn) {
      musicBtn.classList.toggle('muted', muted || !musicOn);
      musicBtn.setAttribute('aria-pressed', String(musicOn && !muted));
      const lbl = musicBtn.querySelector('.sound-label');
      if (lbl) lbl.textContent = (musicOn && !muted) ? 'Music On' : 'Music Off';
    }
    const muteAllBtn = document.getElementById('muteAllBtn');
    if (muteAllBtn) {
      muteAllBtn.classList.toggle('active', muted);
      muteAllBtn.setAttribute('aria-pressed', String(muted));
      muteAllBtn.textContent = muted ? 'Unmute All' : 'Mute All';
    }
    const chkM = document.getElementById('chkMusicOn');
    const chkS = document.getElementById('chkSfxOn');
    const slM = document.getElementById('musicVolSlider');
    const slS = document.getElementById('sfxVolSlider');
    const vM = document.getElementById('musicVolVal');
    const vS = document.getElementById('sfxVolVal');
    if (chkM) chkM.checked = musicOn;
    if (chkS) chkS.checked = sfxOn;
    if (slM) slM.value = String(mVol);
    if (slS) slS.value = String(sVol);
    if (vM) vM.textContent = `${mVol}%`;
    if (vS) vS.textContent = `${sVol}%`;
  }

  function init() {
    setPlayerName(getPlayerName());
    syncAudioUI();
    renderGames();
    renderStatusDashboard();

    // Audio mixer popover & separate Music/SFX controls
    const soundBtn = document.getElementById('soundToggle');
    const musicBtn = document.getElementById('musicToggle');
    const popover = document.getElementById('audioPopover');
    const muteAllBtn = document.getElementById('muteAllBtn');
    const chkM = document.getElementById('chkMusicOn');
    const chkS = document.getElementById('chkSfxOn');
    const slM = document.getElementById('musicVolSlider');
    const slS = document.getElementById('sfxVolSlider');

    musicBtn?.addEventListener('click', () => {
      const a = window.BediAudio;
      if (!a) return;
      a.unlockAndAutoStart();
      if (a.isMuted()) {
        a.setMuted(false);
        a.setMusicEnabled(true);
      } else {
        a.setMusicEnabled(!a.isMusicEnabled());
      }
      syncAudioUI();
    });

    soundBtn?.addEventListener('click', (e) => {
      e.stopPropagation();
      if (!popover) return;
      window.BediAudio?.unlockAndAutoStart();
      const willOpen = popover.classList.contains('hidden');
      popover.classList.toggle('hidden', !willOpen);
      soundBtn.setAttribute('aria-expanded', String(willOpen));
    });

    document.addEventListener('click', (e) => {
      if (popover && !popover.classList.contains('hidden') && !popover.contains(e.target) && e.target !== soundBtn) {
        popover.classList.add('hidden');
        soundBtn?.setAttribute('aria-expanded', 'false');
      }
    });

    muteAllBtn?.addEventListener('click', () => { window.BediAudio?.toggle(); syncAudioUI(); });
    chkM?.addEventListener('change', () => { window.BediAudio?.setMusicEnabled(chkM.checked); syncAudioUI(); });
    chkS?.addEventListener('change', () => { window.BediAudio?.setSfxEnabled(chkS.checked); syncAudioUI(); });
    slM?.addEventListener('input', () => { window.BediAudio?.setMusicVolume(Number(slM.value) / 100); syncAudioUI(); });
    slS?.addEventListener('input', () => { window.BediAudio?.setSfxVolume(Number(slS.value) / 100); syncAudioUI(); });

    window.addEventListener('bediarcade:audiochange', syncAudioUI);

    // Mobile nav toggle
    const navToggle = document.getElementById('navToggle');
    const mainNav = document.getElementById('mainNav');
    if (navToggle && mainNav) {
      navToggle.addEventListener('click', () => {
        const open = mainNav.classList.toggle('open');
        navToggle.setAttribute('aria-expanded', String(open));
      });
      mainNav.querySelectorAll('a').forEach((link) => {
        link.addEventListener('click', () => {
          mainNav.classList.remove('open');
          navToggle.setAttribute('aria-expanded', 'false');
        });
      });
    }

    // Active nav highlight on scroll
    const navLinks = Array.from(document.querySelectorAll('.main-nav .nav-link'));
    const sections = ['home', 'games', 'leaderboard', 'status'].map((id) => document.getElementById(id)).filter(Boolean);
    if ('IntersectionObserver' in window) {
      const obs = new IntersectionObserver((entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            const targetHref = `#${entry.target.id}`;
            navLinks.forEach((a) => a.classList.toggle('active', a.getAttribute('href') === targetHref));
          }
        }
      }, { rootMargin: '-40% 0px -45% 0px' });
      sections.forEach((s) => obs.observe(s));
    }

    // Leaderboard filters
    document.querySelectorAll('#leaderboardFilters .filter-chip').forEach((chip) => {
      chip.addEventListener('click', () => {
        document.querySelectorAll('#leaderboardFilters .filter-chip').forEach((c) => {
          c.classList.remove('active');
          c.setAttribute('aria-selected', 'false');
        });
        chip.classList.add('active');
        chip.setAttribute('aria-selected', 'true');
        window.BediAudio && window.BediAudio.playClick();
        loadLeaderboard(chip.dataset.game || 'all');
      });
    });

    // Refresh buttons
    document.getElementById('refreshLeaderboardBtn')?.addEventListener('click', () => {
      window.BediAudio && window.BediAudio.playClick();
      loadLeaderboard(state.activeFilter);
    });
    document.getElementById('refreshStatusBtn')?.addEventListener('click', () => {
      window.BediAudio && window.BediAudio.playClick();
      checkAllServices();
    });

    // Player name modal
    const modal = document.getElementById('playerModal');
    const chip = document.getElementById('playerChip');
    const form = document.getElementById('playerForm');
    const input = document.getElementById('playerNameInput');
    const cancelBtn = document.getElementById('playerModalCancel');

    function closeModal() {
      modal?.classList.add('hidden');
    }

    chip?.addEventListener('click', () => {
      if (!modal || !input) return;
      input.value = getPlayerName();
      modal.classList.remove('hidden');
      setTimeout(() => input.focus(), 20);
    });
    cancelBtn?.addEventListener('click', closeModal);
    modal?.addEventListener('click', (e) => {
      if (e.target === modal) closeModal();
    });
    form?.addEventListener('submit', (e) => {
      e.preventDefault();
      if (!input) return;
      const saved = setPlayerName(input.value);
      if (saved) {
        window.BediAudio && window.BediAudio.playClick();
        syncRemoteBest();
      }
      closeModal();
    });

    // Initial live checks
    checkAllServices();
    loadLeaderboard('all');
    syncRemoteBest();
    state.healthTimer = setInterval(checkAllServices, HEALTH_REFRESH_MS);
  }

  document.addEventListener('DOMContentLoaded', init);
})();
