#!/usr/bin/env bash
set -euo pipefail

# BediArcade AWS EC2 Deployment Helper
APP_DIR="${APP_DIR:-/opt/bediarcade}"
APP_PORT="${APP_PORT:-8080}"

echo "Deploying BediArcade in ${APP_DIR} on port ${APP_PORT}..."
cd "${APP_DIR}"

if [ ! -f .env ] && [ -f .env.example ]; then
  cp .env.example .env
fi

docker compose build --parallel
docker compose up -d --remove-orphans
chmod +x scripts/health-check.sh
./scripts/health-check.sh "http://127.0.0.1:${APP_PORT}"
