'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');

const { createLeaderboardApp, sanitizePlayer } = require('../server');

function startServer(dataFile) {
  const app = createLeaderboardApp({ dataFile });
  return new Promise((resolve) => {
    const server = http.createServer(app);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve({ server, baseUrl: `http://127.0.0.1:${addr.port}` });
    });
  });
}

test('sanitizePlayer trims and strips unsafe characters', () => {
  assert.equal(sanitizePlayer('  <Ali_99>!  '), 'Ali_99');
  assert.equal(sanitizePlayer('A'.repeat(40)).length, 24);
});

test('leaderboard CRUD, filtering, validation and persistence', async (t) => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bedi-lb-'));
  const dataFile = path.join(tmpDir, 'scores.json');
  const { server, baseUrl } = await startServer(dataFile);

  t.after(() => {
    server.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  // Health
  const healthRes = await fetch(`${baseUrl}/health`);
  assert.equal(healthRes.status, 200);
  const health = await healthRes.json();
  assert.equal(health.status, 'ok');
  assert.equal(health.service, 'leaderboard');
  assert.equal(health.totalScores, 0);

  // Empty state
  const emptyRes = await fetch(`${baseUrl}/api/leaderboard`);
  const emptyData = await emptyRes.json();
  assert.equal(emptyRes.status, 200);
  assert.equal(emptyData.count, 0);
  assert.deepEqual(emptyData.scores, []);

  // Validation rejects bad inputs
  const badGame = await fetch(`${baseUrl}/api/leaderboard`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ player: 'Hamza', game: 'unknown-game', score: 100 })
  });
  assert.equal(badGame.status, 400);

  const badScore = await fetch(`${baseUrl}/api/leaderboard`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ player: 'Hamza', game: 'neon-snake', score: -5 })
  });
  assert.equal(badScore.status, 400);

  // Submit valid scores
  const s1 = await fetch(`${baseUrl}/api/leaderboard`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ player: 'Usman', game: 'campus-escape', score: 1450 })
  });
  assert.equal(s1.status, 201);
  const d1 = await s1.json();
  assert.equal(d1.entry.rank, 1);

  const s2 = await fetch(`${baseUrl}/api/leaderboard`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ player: 'Bilal', game: 'campus-escape', score: 2100 })
  });
  assert.equal(s2.status, 201);
  const d2 = await s2.json();
  assert.equal(d2.entry.rank, 1);

  await fetch(`${baseUrl}/api/leaderboard`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ player: 'Zain', game: 'neon-snake', score: 340 })
  });

  const skyRes = await fetch(`${baseUrl}/api/leaderboard`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ player: 'Ali', game: 'skystack', score: 1850 })
  });
  assert.equal(skyRes.status, 201);

  // Filtered ranking
  const filteredRes = await fetch(`${baseUrl}/api/leaderboard?game=campus-escape`);
  const filtered = await filteredRes.json();
  assert.equal(filtered.count, 2);
  assert.equal(filtered.scores[0].player, 'Bilal');
  assert.equal(filtered.scores[0].rank, 1);
  assert.equal(filtered.scores[1].player, 'Usman');
  assert.equal(filtered.scores[1].rank, 2);

  // Best scores
  const bestRes = await fetch(`${baseUrl}/api/leaderboard/best`);
  const best = await bestRes.json();
  assert.equal(best.best['campus-escape'], 2100);
  assert.equal(best.best['neon-snake'], 340);
  assert.equal(best.best['brick-breaker'], 0);
  assert.equal(best.best['skystack'], 1850);

  // Verify JSON persisted on disk
  const disk = JSON.parse(fs.readFileSync(dataFile, 'utf8'));
  assert.equal(disk.length, 4);
});
