#!/usr/bin/env bash
set -euo pipefail

# Safely rollback BediArcade deployments WITHOUT deleting namespace or leaderboard PVC!
NS="${KUBERNETES_NAMESPACE:-bediarcade}"
PREV_FILE="${PREV_FILE:-build/prev-images.txt}"
SERVICES=(gateway campusescape snake flappy shooter brickbreaker skystack leaderboard)

echo "Initiating safe Kubernetes rollback in namespace '${NS}' (preserving PVC)..."

if [ -s "${PREV_FILE}" ]; then
  echo "Restoring previous recorded images from ${PREV_FILE}:"
  while IFS='=' read -r svc img; do
    [ -z "${svc}" ] && continue
    echo "  -> Rolling back ${svc} to ${img}"
    kubectl -n "${NS}" set image "deployment/${svc}" "${svc}=${img}"
  done < "${PREV_FILE}"
else
  echo "No previous image map found — using kubectl rollout undo..."
  for svc in "${SERVICES[@]}"; do
    kubectl -n "${NS}" rollout undo "deployment/${svc}" || true
  done
fi

for svc in "${SERVICES[@]}"; do
  kubectl -n "${NS}" rollout status "deployment/${svc}" --timeout=120s
done

echo "Rollback completed and verified. Leaderboard PVC preserved."
