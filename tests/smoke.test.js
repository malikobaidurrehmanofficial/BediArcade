'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createDevServer } = require('../scripts/dev-server');

const ROOT = path.resolve(__dirname, '..');

test('all required image & SVG assets exist in gateway/assets', () => {
  const required = [
    'gateway/assets/logo/logo.png',
    'gateway/assets/logo/logo.webp',
    'gateway/assets/thumbnails/runner.png',
    'gateway/assets/thumbnails/runner.webp',
    'gateway/assets/thumbnails/snake.png',
    'gateway/assets/thumbnails/snake.webp',
    'gateway/assets/thumbnails/flappy.png',
    'gateway/assets/thumbnails/flappy.webp',
    'gateway/assets/thumbnails/plane.png',
    'gateway/assets/thumbnails/plane.webp',
    'gateway/assets/thumbnails/brickbreaker.svg',
    'gateway/assets/thumbnails/skystack.svg'
  ];
  for (const rel of required) {
    const full = path.join(ROOT, rel);
    assert.ok(fs.existsSync(full), `Missing asset: ${rel}`);
    assert.ok(fs.statSync(full).size > 500, `Asset unexpectedly empty: ${rel}`);
  }
});

test('all 8 microservice Dockerfiles, Nginx configs, and audio engines exist', () => {
  const dirs = [
    'gateway',
    'services/leaderboard',
    'services/campus-escape',
    'services/neon-snake',
    'services/flappy-dash',
    'services/space-shooter',
    'services/brick-breaker',
    'games/skystack'
  ];
  for (const dir of dirs) {
    assert.ok(fs.existsSync(path.join(ROOT, dir, 'Dockerfile')), `Missing Dockerfile in ${dir}`);
    if (dir !== 'services/leaderboard') {
      assert.ok(fs.existsSync(path.join(ROOT, dir, 'nginx.conf')), `Missing nginx.conf in ${dir}`);
    }
    if (dir !== 'gateway' && dir !== 'services/leaderboard') {
      assert.ok(fs.existsSync(path.join(ROOT, dir, 'audio.js')), `Missing audio.js in ${dir}`);
    }
  }
  const compose = fs.readFileSync(path.join(ROOT, 'docker-compose.yml'), 'utf8');
  for (const svc of ['gateway', 'campusescape', 'snake', 'flappy', 'shooter', 'brickbreaker', 'skystack', 'leaderboard']) {
    assert.match(compose, new RegExp(`^  ${svc}:`, 'm'), `Missing compose service: ${svc}`);
  }
});

test('Campus Escape enforces automatic lab heist intro (no bypass button)', () => {
  const html = fs.readFileSync(path.join(ROOT, 'services/campus-escape/index.html'), 'utf8');
  assert.doesNotMatch(html, /Jump Straight In/i);
  assert.match(html, /Start Heist/i);
  assert.match(html, /audio\.js/);
});

test('gateway serves portal, assets, all 6 games, SkyStack, and all health endpoints', async (t) => {
  const server = createDevServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;
  t.after(() => server.close());

  const home = await fetch(`${baseUrl}/`);
  assert.equal(home.status, 200);
  const homeHtml = await home.text();
  assert.match(homeHtml, /BediArcade/i);
  assert.match(homeHtml, /musicToggle/);
  assert.match(homeHtml, /data-game="skystack"/);

  const appJs = await (await fetch(`${baseUrl}/js/app.js`)).text();
  assert.match(appJs, /skystack\.svg/);
  assert.match(appJs, /\/skystack\//);

  for (const asset of [
    '/assets/logo/logo.webp',
    '/assets/thumbnails/runner.webp',
    '/assets/thumbnails/snake.webp',
    '/assets/thumbnails/flappy.webp',
    '/assets/thumbnails/plane.webp',
    '/assets/thumbnails/brickbreaker.svg',
    '/assets/thumbnails/skystack.svg'
  ]) {
    assert.equal((await fetch(`${baseUrl}${asset}`)).status, 200, `Asset failed: ${asset}`);
  }

  const legacyGames = ['campus-escape', 'neon-snake', 'flappy-dash', 'space-shooter', 'brick-breaker'];
  for (const g of legacyGames) {
    const res = await fetch(`${baseUrl}/games/${g}/`);
    assert.equal(res.status, 200, `Game failed: ${g}`);
    const html = await res.text();
    assert.match(html, /audio\.js/, `Game missing audio.js: ${g}`);
    assert.equal((await fetch(`${baseUrl}/games/${g}/audio.js`)).status, 200);
  }

  // SkyStack official route & health
  const skyHtml = await (await fetch(`${baseUrl}/skystack/`)).text();
  assert.match(skyHtml, /SkyStack/i);
  assert.match(skyHtml, /audio\.js/);
  assert.equal((await fetch(`${baseUrl}/skystack/audio.js`)).status, 200);
  const skyHealth = await (await fetch(`${baseUrl}/skystack/health`)).json();
  assert.equal(skyHealth.status, 'ok');
  assert.equal(skyHealth.service, 'skystack');

  for (const svc of ['gateway', 'leaderboard', 'skystack', ...legacyGames]) {
    const res = await fetch(`${baseUrl}/api/health/${svc}`);
    assert.equal(res.status, 200, `Health failed: ${svc}`);
    const json = await res.json();
    assert.equal(json.status, 'ok');
  }
});
