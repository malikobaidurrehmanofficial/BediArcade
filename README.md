# BediArcade — A Microservices-Based Cloud Gaming Platform with Automated CI/CD

**Play. Compete. Repeat.**

BediArcade is a lightweight, containerized browser gaming platform featuring **6 original arcade games** with **continuous Web Audio multi-track background music**, independent volume controls, progressive difficulty, persistent leaderboards, live service health monitoring, fault isolation, Docker Compose orchestration, and Jenkins CI/CD.

---

## Architecture (8 Containers)

```
Browser
  │
  ▼
[gateway :8080]  ── Nginx Reverse Proxy + Static Portal (Dynamic Docker DNS)
  ├── /                       → Portal UI, supplied artwork, SVG thumbnails & lobby music
  ├── /games/campus-escape/   → [campusescape]  (Nginx) — Flagship 3D Runner
  ├── /games/neon-snake/      → [snake]         (Nginx) — Cyber Grid Snake
  ├── /games/flappy-dash/     → [flappy]        (Nginx) — Skyline Flyer
  ├── /games/space-shooter/   → [shooter]       (Nginx) — Galactic Invaders + Boss Waves
  ├── /games/brick-breaker/   → [brickbreaker]  (Nginx) — Neon Brick Wall
  ├── /skystack/              → [skystack]      (Nginx) — Tower Builder (NEW!)
  ├── /api/leaderboard        → [leaderboard]   (Express + JSON Docker Volume)
  └── /api/health/<service>   → Live health checks (+ /skystack/health)
```

### Included Games & Original Soundtracks
1. **Campus Escape: The Monitor Heist** *(Flagship)* — Automatic 5-scene computer lab heist intro on every run (light suspense music → dramatic sting → whistle → energetic chase soundtrack that intensifies with speed → comedy ending). Elevated third-person camera, 7 campus environments, and fair stage-based difficulty.
2. **Neon Snake** — Smooth cell interpolation, bonus coins, 2× score multiplier orbs, high-score celebration, and retro 8-bit soundtrack that accelerates with level.
3. **Flappy Dash** — GET READY countdown, varied reachable pipe gaps, moving pipes at advanced scores, progressive difficulty tiers, and cheerful upbeat soundtrack.
4. **Space Shooter** — Grid/V/Diamond enemy formations, multi-hit aliens, **boss every 5th wave**, distinct projectiles, wave-clear recovery, and synthwave combat soundtrack.
5. **Brick Breaker** — Sub-stepped collision detection, anti-horizontal-loop protection, 4 brick layouts, multi-hit bricks, narrowing paddle, `×3`/`WIDE`/`2×` drops, and rhythmic arcade music.
6. **SkyStack — Build Beyond the Clouds** *(NEW)* — Crane pendulum physics, inherited horizontal release momentum, tower stability & sway, `PERFECT!`/`GREAT!`/`GOOD!`/`UNSTABLE!` grading, smooth upward camera across 5 sky biomes (city → skyline → clouds → sunset → night stars), wind gusts, fullscreen mode, and cheerful construction soundtrack.

---

## Quick Start & Restart Commands

### Docker Compose (All 8 Microservices)
```bash
cp .env.example .env
docker compose build --parallel
docker compose up -d --remove-orphans
./scripts/health-check.sh http://127.0.0.1:8080
```

To restart after pulling updates:
```bash
docker compose up -d --build
```

To test **fault isolation** (e.g., stopping SkyStack):
```bash
docker compose stop skystack
# All other 5 games + leaderboard stay online; Service Status shows SkyStack Offline
docker compose start skystack
```

### Local Preview Without Docker
```bash
node scripts/dev-server.js 8080
```
Open `http://localhost:8080`.

---

## Automated Tests

```bash
# Smoke tests (all assets, 8 Dockerfiles, Nginx configs, audio.js, SkyStack & health endpoints)
node --test tests/smoke.test.js

# Leaderboard Express unit/integration tests
cd services/leaderboard && npm install && npm test
```

---

## Production DevOps & Automated CI/CD

Full end-to-end pipeline: **Developer → GitHub → Webhook → Jenkins (16 stages) → Tests → SonarQube Quality Gate → Docker Build → Integration Compose (`:18080`) → Headless Selenium → Nexus (`bediarcade-releases`) → AWS ECR → Kubernetes K3s on EC2 (`:30080`) → Production Smoke + Auto-Rollback → Slack**.

- Setup & configuration checklist: [DEVOPS-SETUP.md](./DEVOPS-SETUP.md)
- Live presentation, fault-isolation & failed-test demo guide: [DEMO-GUIDE.md](./DEMO-GUIDE.md)
- Jenkins pipeline: [Jenkinsfile](./Jenkinsfile)
- Kubernetes K3s manifests: [k8s/](./k8s/)
- SonarQube config: [sonar-project.properties](./sonar-project.properties)
- Selenium browser tests: [tests/selenium/test_bediarcade.py](./tests/selenium/test_bediarcade.py)

*Powered by Docker, Nginx, Kubernetes K3s and automated CI/CD.*
