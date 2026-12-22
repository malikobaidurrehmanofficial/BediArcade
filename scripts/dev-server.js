'use strict';

// ============================================================================
// BediArcade — Zero-dependency local dev gateway server
// Mirrors Nginx reverse-proxy routes so the entire platform can be run and
// tested locally even on machines without Docker Desktop installed.
// Usage: node scripts/dev-server.js [port]
// ============================================================================

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const ROOT = path.resolve(__dirname, '..');
const GATEWAY_DIR = path.join(ROOT, 'gateway');
const SERVICES_DIR = path.join(ROOT, 'services');
const DATA_FILE = process.env.DATA_FILE || path.join(SERVICES_DIR, 'leaderboard', 'data', 'scores.json');

const GAME_SERVICES = [
  'campus-escape',
  'neon-snake',
  'flappy-dash',
  'space-shooter',
  'brick-breaker',
  'skystack'
];
const SKYSTACK_DIR = path.join(ROOT, 'games', 'skystack');
const VALID_GAMES = new Set(GAME_SERVICES);

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon'
};

function ensureData() {
  const dir = path.dirname(DATA_FILE);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  if (!fs.existsSync(DATA_FILE)) fs.writeFileSync(DATA_FILE, '[]\n', 'utf8');
}

function readScores() {
  ensureData();
  try {
    const parsed = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeScores(scores) {
  ensureData();
  const tmp = `${DATA_FILE}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(scores, null, 2) + '\n', 'utf8');
  fs.renameSync(tmp, DATA_FILE);
}

function sanitizePlayer(name) {
  if (typeof name !== 'string') return '';
  return name.replace(/[^\p{L}\p{N}\s._-]/gu, '').trim().slice(0, 24);
}

function sendJson(res, status, payload) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store'
  });
  res.end(JSON.stringify(payload));
}

function serveFile(res, baseDir, reqSubPath) {
  const safeSub = path.normalize(reqSubPath).replace(/^(\.\.(\/|\\|$))+/, '');
  let target = path.join(baseDir, safeSub);
  if (fs.existsSync(target) && fs.statSync(target).isDirectory()) {
    target = path.join(target, 'index.html');
  }
  if (!target.startsWith(baseDir) || !fs.existsSync(target) || !fs.statSync(target).isFile()) {
    return false;
  }
  const ext = path.extname(target).toLowerCase();
  res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
  fs.createReadStream(target).pipe(res);
  return true;
}

function createDevServer() {
  return http.createServer((req, res) => {
    const parsedUrl = new URL(req.url, 'http://127.0.0.1');
    const pathname = decodeURIComponent(parsedUrl.pathname);

    // Health endpoints
    if (pathname === '/api/health/gateway') {
      return sendJson(res, 200, { status: 'ok', service: 'gateway' });
    }
    if (pathname === '/api/health/leaderboard') {
      return sendJson(res, 200, { status: 'ok', service: 'leaderboard', totalScores: readScores().length });
    }
    if (pathname === '/skystack/health' || pathname === '/api/health/skystack') {
      return sendJson(res, 200, { status: 'ok', service: 'skystack' });
    }
    const healthMatch = pathname.match(/^\/api\/health\/([a-z-]+)$/);
    if (healthMatch && VALID_GAMES.has(healthMatch[1])) {
      return sendJson(res, 200, { status: 'ok', service: healthMatch[1] });
    }

    // Leaderboard API
    if (pathname === '/api/leaderboard/best' && req.method === 'GET') {
      const scores = readScores();
      const player = sanitizePlayer(parsedUrl.searchParams.get('player') || '').toLowerCase();
      const best = {};
      for (const slug of VALID_GAMES) {
        best[slug] = scores.reduce((max, s) => {
          if (s.game !== slug) return max;
          if (player && s.player.toLowerCase() !== player) return max;
          return Math.max(max, s.score);
        }, 0);
      }
      return sendJson(res, 200, { player: player || null, best });
    }

    if (pathname === '/api/leaderboard' && req.method === 'GET') {
      const game = (parsedUrl.searchParams.get('game') || '').trim().toLowerCase();
      const lim = Number.parseInt(parsedUrl.searchParams.get('limit'), 10);
      const limit = Number.isFinite(lim) ? Math.min(Math.max(lim, 1), 100) : 25;
      if (game && game !== 'all' && !VALID_GAMES.has(game)) {
        return sendJson(res, 400, { error: 'Invalid game filter.' });
      }
      const all = readScores();
      const filtered = game && game !== 'all' ? all.filter((s) => s.game === game) : all;
      const sorted = filtered
        .slice()
        .sort((a, b) => (b.score - a.score) || a.createdAt.localeCompare(b.createdAt))
        .slice(0, limit)
        .map((e, i) => ({ ...e, rank: i + 1 }));
      return sendJson(res, 200, { game: game || 'all', count: sorted.length, total: filtered.length, scores: sorted });
    }

    if (pathname === '/api/leaderboard' && req.method === 'POST') {
      let body = '';
      req.on('data', (chunk) => {
        body += chunk;
        if (body.length > 16384) req.destroy();
      });
      req.on('end', () => {
        let data;
        try { data = JSON.parse(body || '{}'); } catch {
          return sendJson(res, 400, { error: 'Invalid JSON body.' });
        }
        const player = sanitizePlayer(data.player);
        const game = typeof data.game === 'string' ? data.game.trim().toLowerCase() : '';
        const score = Number(data.score);
        if (player.length < 2) return sendJson(res, 400, { error: 'Player name must be 2 to 24 characters.' });
        if (!VALID_GAMES.has(game)) return sendJson(res, 400, { error: 'Unknown game identifier.' });
        if (!Number.isFinite(score) || !Number.isInteger(score) || score < 0 || score > 10_000_000) {
          return sendJson(res, 400, { error: 'Score must be an integer between 0 and 10,000,000.' });
        }
        const entry = { id: crypto.randomUUID(), player, game, score, createdAt: new Date().toISOString() };
        const scores = readScores();
        scores.push(entry);
        const trimmed = scores.sort((a, b) => (b.score - a.score) || b.createdAt.localeCompare(a.createdAt)).slice(0, 500);
        writeScores(trimmed);
        const rank = trimmed.filter((s) => s.game === game).sort((a, b) => (b.score - a.score) || a.createdAt.localeCompare(b.createdAt)).findIndex((s) => s.id === entry.id) + 1;
        return sendJson(res, 201, { entry: { ...entry, rank } });
      });
      return;
    }

    // SkyStack independent service route (/skystack/)
    if (pathname === '/skystack' || pathname === '/games/skystack' || pathname === '/games/skystack/') {
      res.writeHead(301, { Location: '/skystack/' });
      return res.end();
    }
    if (pathname.startsWith('/skystack/')) {
      const sub = pathname.slice('/skystack/'.length) || 'index.html';
      if (serveFile(res, SKYSTACK_DIR, sub)) return;
      return sendJson(res, 404, { error: 'Not found' });
    }

    // Game microservice routes
    for (const svc of GAME_SERVICES) {
      if (svc === 'skystack') continue;
      if (pathname === `/games/${svc}`) {
        res.writeHead(301, { Location: `/games/${svc}/` });
        return res.end();
      }
      if (pathname.startsWith(`/games/${svc}/`)) {
        const sub = pathname.slice(`/games/${svc}/`.length) || 'index.html';
        if (serveFile(res, path.join(SERVICES_DIR, svc), sub)) return;
        return sendJson(res, 404, { error: 'Not found' });
      }
    }

    // Portal static files
    const reqPath = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
    if (serveFile(res, GATEWAY_DIR, reqPath)) return;
    if (serveFile(res, GATEWAY_DIR, 'index.html')) return;
    sendJson(res, 404, { error: 'Not found' });
  });
}

if (require.main === module) {
  const port = Number.parseInt(process.argv[2] || process.env.PORT, 10) || 8080;
  const server = createDevServer();
  server.listen(port, '127.0.0.1', () => {
    console.log(`BediArcade local gateway running at http://127.0.0.1:${port}`);
    console.log('Games: /games/campus-escape/  /games/neon-snake/  /games/flappy-dash/  /games/space-shooter/  /games/brick-breaker/');
  });
}

module.exports = { createDevServer };
