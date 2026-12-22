#!/usr/bin/env bash
set -euo pipefail

BASE_URL="${1:-http://127.0.0.1:8080}"
SERVICES=(gateway campus-escape neon-snake flappy-dash space-shooter brick-breaker skystack leaderboard)

echo "Checking BediArcade services at ${BASE_URL}..."
FAILED=0

for svc in "${SERVICES[@]}"; do
  url="${BASE_URL}/api/health/${svc}"
  ok=0
  for attempt in 1 2 3 4 5; do
    if body=$(curl -fsS --max-time 3 "${url}" 2>/dev/null) && echo "${body}" | grep -q '"status":"ok"'; then
      echo "  [OK]   ${svc} -> ${body}"
      ok=1
      break
    fi
    sleep 2
  done
  if [ "${ok}" -ne 1 ]; then
    echo "  [FAIL] ${svc} (${url})"
    FAILED=1
  fi
done

if [ "${FAILED}" -ne 0 ]; then
  echo "One or more BediArcade services failed health checks."
  exit 1
fi

echo "All ${#SERVICES[@]} BediArcade services are healthy!"
