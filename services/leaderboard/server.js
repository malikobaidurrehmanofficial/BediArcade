'use strict';

const express = require('express');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const VALID_GAMES = new Set([
  'campus-escape',
  'neon-snake',
  'flappy-dash',
  'space-shooter',
  'brick-breaker',
  'skystack'
]);

const MAX_SCORE = 10_000_000;
const MAX_STORED_SCORES = 500;

function sanitizePlayer(name) {
  if (typeof name !== 'string') return '';
  return name.replace(/[^\p{L}\p{N}\s._-]/gu, '').trim().slice(0, 24);
}

function createLeaderboardApp(options = {}) {
  const dataFile = options.dataFile || process.env.DATA_FILE || path.join(__dirname, 'data', 'scores.json');
  const app = express();

  app.disable('x-powered-by');
  app.use(express.json({ limit: '16kb' }));

  // Lightweight CORS & security headers
  app.use((req, res, next) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    if (req.method === 'OPTIONS') return res.sendStatus(204);
    next();
  });

  function ensureStorage() {
    const dir = path.dirname(dataFile);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    if (!fs.existsSync(dataFile)) {
      fs.writeFileSync(dataFile, '[]\n', 'utf8');
    }
  }

  function readScores() {
    ensureStorage();
    try {
      const raw = fs.readFileSync(dataFile, 'utf8');
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  function writeScores(scores) {
    ensureStorage();
    const tmpFile = `${dataFile}.tmp`;
    fs.writeFileSync(tmpFile, JSON.stringify(scores, null, 2) + '\n', 'utf8');
    fs.renameSync(tmpFile, dataFile);
  }

  ensureStorage();

  app.get('/health', (req, res) => {
    const scores = readScores();
    res.json({
      status: 'ok',
      service: 'leaderboard',
      uptime: Math.round(process.uptime()),
      totalScores: scores.length,
      timestamp: new Date().toISOString()
    });
  });

  app.get('/api/leaderboard', (req, res) => {
    const game = typeof req.query.game === 'string' ? req.query.game.trim().toLowerCase() : '';
    const requestedLimit = Number.parseInt(req.query.limit, 10);
    const limit = Number.isFinite(requestedLimit)
      ? Math.min(Math.max(requestedLimit, 1), 100)
      : 25;

    if (game && game !== 'all' && !VALID_GAMES.has(game)) {
      return res.status(400).json({ error: 'Invalid game filter.' });
    }

    const allScores = readScores();
    const filtered = (game && game !== 'all')
      ? allScores.filter((entry) => entry.game === game)
      : allScores;

    const sorted = filtered
      .slice()
      .sort((a, b) => (b.score - a.score) || a.createdAt.localeCompare(b.createdAt))
      .slice(0, limit)
      .map((entry, idx) => ({ ...entry, rank: idx + 1 }));

    res.json({
      game: game || 'all',
      count: sorted.length,
      total: filtered.length,
      scores: sorted
    });
  });

  app.get('/api/leaderboard/best', (req, res) => {
    const scores = readScores();
    const player = sanitizePlayer(req.query.player || '').toLowerCase();
    const best = {};
    for (const slug of VALID_GAMES) {
      let top = 0;
      for (const entry of scores) {
        if (entry.game !== slug) continue;
        if (player && entry.player.toLowerCase() !== player) continue;
        if (entry.score > top) top = entry.score;
      }
      best[slug] = top;
    }
    res.json({ player: player || null, best });
  });

  app.post('/api/leaderboard', (req, res) => {
    const body = req.body || {};
    const player = sanitizePlayer(body.player);
    const game = typeof body.game === 'string' ? body.game.trim().toLowerCase() : '';
    const score = Number(body.score);

    if (player.length < 2) {
      return res.status(400).json({ error: 'Player name must be 2 to 24 characters.' });
    }
    if (!VALID_GAMES.has(game)) {
      return res.status(400).json({ error: 'Unknown game identifier.' });
    }
    if (!Number.isFinite(score) || !Number.isInteger(score) || score < 0 || score > MAX_SCORE) {
      return res.status(400).json({ error: 'Score must be an integer between 0 and 10,000,000.' });
    }

    const entry = {
      id: crypto.randomUUID(),
      player,
      game,
      score,
      createdAt: new Date().toISOString()
    };

    const scores = readScores();
    scores.push(entry);

    // Keep top entries per global cap while keeping recent highs
    const trimmed = scores
      .sort((a, b) => (b.score - a.score) || b.createdAt.localeCompare(a.createdAt))
      .slice(0, MAX_STORED_SCORES);

    writeScores(trimmed);

    const gameRanked = trimmed
      .filter((s) => s.game === game)
      .sort((a, b) => (b.score - a.score) || a.createdAt.localeCompare(b.createdAt));
    const rank = gameRanked.findIndex((s) => s.id === entry.id) + 1;

    res.status(201).json({ entry: { ...entry, rank: rank || null } });
  });

  app.use((err, req, res, _next) => {
    if (err && err.type === 'entity.parse.failed') {
      return res.status(400).json({ error: 'Invalid JSON body.' });
    }
    console.error('[leaderboard] Unexpected error:', err);
    res.status(500).json({ error: 'Internal server error.' });
  });

  app.use((req, res) => {
    res.status(404).json({ error: 'Route not found.' });
  });

  return app;
}

if (require.main === module) {
  const port = Number.parseInt(process.env.PORT, 10) || 3000;
  const app = createLeaderboardApp();
  app.listen(port, '0.0.0.0', () => {
    console.log(`BediArcade Leaderboard API listening on port ${port}`);
  });
}

module.exports = { createLeaderboardApp, VALID_GAMES, sanitizePlayer };
