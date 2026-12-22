'use strict';

// Comprehensive isolated API & gateway routing test suite (Node.js built-in test runner)
// Uses a temporary JSON storage file — never touches production leaderboard data.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bedi-api-test-'));
const testDataFile = path.join(tmpDir, 'scores.json');
process.env.DATA_FILE = testDataFile;

const { createDevServer } = require('../scripts/dev-server');

const ALL_GAMES = [
  'campus-escape',
  'neon-snake',
  'flappy-dash',
  'space-shooter',
  'brick-breaker',
  'skystack'
];

function startIsolatedGateway() {
  const server = createDevServer();
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      resolve({ server, baseUrl: `http://127.0.0.1:${server.address().port}` });
    });
  });
}

test('leaderboard API rejects invalid player, game, score, and JSON', async (t) => {
  const { server, baseUrl } = await startIsolatedGateway();
  t.after(() => server.close());

  const badCases = [
    { label: 'short player', body: { player: 'A', game: 'skystack', score: 100 } },
    { label: 'empty player', body: { player: '   ', game: 'skystack', score: 100 } },
    { label: 'unknown game', body: { player: 'Hamza', game: 'fake-game', score: 100 } },
    { label: 'negative score', body: { player: 'Hamza', game: 'neon-snake', score: -1 } },
    { label: 'float score', body: { player: 'Hamza', game: 'neon-snake', score: 12.5 } },
    { label: 'huge score', body: { player: 'Hamza', game: 'neon-snake', score: 99_000_000 } }
  ];

  for (const tc of badCases) {
    const res = await fetch(`${baseUrl}/api/leaderboard`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(tc.body)
    });
    assert.equal(res.status, 400, `Expected 400 for ${tc.label}`);
  }

  const badJson = await fetch(`${baseUrl}/api/leaderboard`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: '{invalid-json'
  });
  assert.equal(badJson.status, 400);

  const badFilter = await fetch(`${baseUrl}/api/leaderboard?game=nonexistent`);
  assert.equal(badFilter.status, 400);
});

test('leaderboard submit, filter, rank, best & restore persistence cleanly', async (t) => {
  const { server, baseUrl } = await startIsolatedGateway();

  t.after(() => {
    server.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  // Ensure isolated clean slate during test
  fs.writeFileSync(testDataFile, '[]\n', 'utf8');

  for (let i = 0; i < ALL_GAMES.length; i++) {
    const g = ALL_GAMES[i];
    const res = await fetch(`${baseUrl}/api/leaderboard`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ player: `CI_Tester_${i}`, game: g, score: (i + 1) * 500 })
    });
    assert.equal(res.status, 201, `Submit failed for ${g}`);
    const body = await res.json();
    assert.equal(body.entry.rank, 1);
  }

  // Verify persistence on disk in isolated temp storage
  const persisted = JSON.parse(fs.readFileSync(testDataFile, 'utf8'));
  assert.equal(persisted.length, ALL_GAMES.length);

  // Verify global ordering (descending)
  const all = await (await fetch(`${baseUrl}/api/leaderboard?limit=10`)).json();
  assert.equal(all.count, ALL_GAMES.length);
  assert.ok(all.scores[0].score >= all.scores[all.scores.length - 1].score);

  // Verify game-specific filter
  for (const g of ALL_GAMES) {
    const filtered = await (await fetch(`${baseUrl}/api/leaderboard?game=${g}`)).json();
    assert.equal(filtered.count, 1);
    assert.equal(filtered.scores[0].game, g);
  }

  // Verify best endpoint
  const best = await (await fetch(`${baseUrl}/api/leaderboard/best`)).json();
  assert.equal(best.best.skystack, 3000);
});

test('all 6 game routes and 8 service health endpoints respond OK', async (t) => {
  const { server, baseUrl } = await startIsolatedGateway();
  t.after(() => server.close());

  const routes = [
    '/',
    '/games/campus-escape/',
    '/games/neon-snake/',
    '/games/flappy-dash/',
    '/games/space-shooter/',
    '/games/brick-breaker/',
    '/skystack/'
  ];
  for (const route of routes) {
    const res = await fetch(`${baseUrl}${route}`);
    assert.equal(res.status, 200, `Route unavailable: ${route}`);
  }

  const healthPaths = [
    '/api/health/gateway',
    '/api/health/leaderboard',
    '/api/health/campus-escape',
    '/api/health/neon-snake',
    '/api/health/flappy-dash',
    '/api/health/space-shooter',
    '/api/health/brick-breaker',
    '/api/health/skystack',
    '/skystack/health'
  ];
  for (const hp of healthPaths) {
    const res = await fetch(`${baseUrl}${hp}`);
    assert.equal(res.status, 200, `Health failed: ${hp}`);
    const data = await res.json();
    assert.equal(data.status, 'ok');
  }
});
