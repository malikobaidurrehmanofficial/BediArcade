# BediArcade — Live Presentation & Viva Demonstration Guide

## 1. End-to-End Automated CD Demo (Main Branch)
1. Show BediArcade live at `http://<EC2_K3S_IP>:30080` (all 7 status cards green: 6 games + leaderboard).
2. Edit a visible homepage heading in `gateway/index.html` (e.g., tagline text).
3. Push to GitHub:
   ```powershell
   git add gateway/index.html
   git commit -m "Demo: update homepage heading via automated CI/CD"
   git push origin main
   ```
4. Watch **Jenkins** trigger automatically via webhook (or fallback SCM poll):
   - Unit/API/Smoke tests → SonarQube Quality Gate → 8 Docker images built → Integration Compose on `:18080` → Headless Selenium tests → `bediarcade-<BUILD>-<SHA>.tar.gz` uploaded & checksum-verified in **Nexus** → 8 immutable images pushed to **AWS ECR** → **K3s** rolling update → Production smoke checks → **Slack** notification.
5. Refresh `http://<EC2_K3S_IP>:30080` to show the updated heading live with zero manual SSH/Docker commands!

## 2. Failed-Test Gate Demo (Proves Bad Code Never Reaches Production)
1. Create a branch `git checkout -b demo/fail-test` or temporarily make a test assertion fail in `tests/api.test.js`.
2. Push → Jenkins stops at **Stage 4 (Unit and API Testing)**; Stages 12–16 (Nexus, ECR, K3s Deploy) are skipped and Slack sends a red failure alert.
3. Production remains untouched on the last known good release. Revert the intentional break after the demo.

## 3. Fault Isolation, Scaling & Self-Healing Demo
On the K3s EC2 host:
```bash
./scripts/demo-fault-isolation.sh http://127.0.0.1:30080 skystack
```
Or run individually:
```bash
# Scale down SkyStack — gateway & other 5 games stay 200 OK
kubectl -n bediarcade scale deployment skystack --replicas=0
# Refresh Service Status dashboard -> SkyStack shows Offline

# Scale SkyStack to 2 replicas (NEVER scale leaderboard past 1 while using JSON storage)
kubectl -n bediarcade scale deployment skystack --replicas=2

# Self-healing: delete a pod and watch Kubernetes recreate it automatically
kubectl -n bediarcade delete pod -l app=skystack
kubectl -n bediarcade get pods -w
```

## 4. Recommended Viva Screenshots
1. GitHub repository & webhook delivery (`200 OK`).
2. Jenkins 16-stage green pipeline view + JUnit test results.
3. SonarQube `bediarcade` Quality Gate **PASSED**.
4. Nexus `bediarcade-releases` showing versioned `.tar.gz` and `.sha256`.
5. AWS ECR showing all 8 immutable Git-SHA repositories.
6. `kubectl -n bediarcade get pods,svc` showing all 8 services running.
7. Live homepage, Service Status fault isolation (one game offline, others green), and Slack deployment alert.
