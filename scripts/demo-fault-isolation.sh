#!/usr/bin/env bash
set -euo pipefail

# Fault Isolation, Self-Healing & Stateless Scaling Demo for K3s
NS="${KUBERNETES_NAMESPACE:-bediarcade}"
BASE_URL="${1:-http://127.0.0.1:30080}"
TARGET="${2:-skystack}"

echo "=== 1. Baseline: All services healthy ==="
./scripts/health-check.sh "${BASE_URL}"

echo "=== 2. Fault Isolation: Scale '${TARGET}' to 0 ==="
kubectl -n "${NS}" scale deployment "${TARGET}" --replicas=0
sleep 4
echo "Checking '${TARGET}' (expect offline 503):"
curl -s -o /dev/null -w "  ${TARGET}: HTTP %{http_code}\n" "${BASE_URL}/api/health/${TARGET}" || true
echo "Checking gateway & leaderboard (expect 200 OK):"
curl -s -o /dev/null -w "  gateway: HTTP %{http_code}\n" "${BASE_URL}/api/health/gateway"
curl -s -o /dev/null -w "  leaderboard: HTTP %{http_code}\n" "${BASE_URL}/api/health/leaderboard"

echo "=== 3. Restore '${TARGET}' & demonstrate scaling to 2 replicas ==="
kubectl -n "${NS}" scale deployment "${TARGET}" --replicas=2
kubectl -n "${NS}" rollout status "deployment/${TARGET}" --timeout=90s
kubectl -n "${NS}" get pods -l "app=${TARGET}"
# NOTE: NEVER scale 'leaderboard' beyond 1 replica while using JSON file storage.

echo "=== 4. Self-Healing: Delete one '${TARGET}' pod ==="
POD=$(kubectl -n "${NS}" get pods -l "app=${TARGET}" -o jsonpath='{.items[0].metadata.name}')
kubectl -n "${NS}" delete pod "${POD}"
sleep 5
kubectl -n "${NS}" rollout status "deployment/${TARGET}" --timeout=90s
./scripts/health-check.sh "${BASE_URL}"

echo "=== 5. Return '${TARGET}' to 1 replica ==="
kubectl -n "${NS}" scale deployment "${TARGET}" --replicas=1
echo "Demo complete!"
