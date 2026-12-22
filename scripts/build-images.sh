#!/usr/bin/env bash
set -euo pipefail

# Build & tag all 8 BediArcade Docker images with immutable Git commit SHA tag.
IMAGE_TAG="${IMAGE_TAG:-$(git rev-parse --short=12 HEAD 2>/dev/null || echo dev)}"
IMAGE_PREFIX="${IMAGE_PREFIX:-bediarcade}"
OUT_DIR="${OUT_DIR:-build}"

mkdir -p "${OUT_DIR}"

declare -A CONTEXTS=(
  ["gateway"]="./gateway"
  ["campusescape"]="./services/campus-escape"
  ["snake"]="./services/neon-snake"
  ["flappy"]="./services/flappy-dash"
  ["shooter"]="./services/space-shooter"
  ["brickbreaker"]="./services/brick-breaker"
  ["skystack"]="./games/skystack"
  ["leaderboard"]="./services/leaderboard"
)

SERVICES=(gateway campusescape snake flappy shooter brickbreaker skystack leaderboard)

echo "Building all 8 BediArcade images with tag: ${IMAGE_TAG}"
echo "[" > "${OUT_DIR}/images.json"
FIRST=1
for svc in "${SERVICES[@]}"; do
  ctx="${CONTEXTS[$svc]}"
  img="${IMAGE_PREFIX}-${svc}:${IMAGE_TAG}"
  echo "  -> Building ${img} from ${ctx}"
  docker build --pull=false -t "${img}" "${ctx}"
  if [ "${FIRST}" -eq 0 ]; then echo "," >> "${OUT_DIR}/images.json"; fi
  FIRST=0
  printf '  {"service":"%s","image":"%s","tag":"%s","context":"%s"}' "${svc}" "${img}" "${IMAGE_TAG}" "${ctx}" >> "${OUT_DIR}/images.json"
done
echo "" >> "${OUT_DIR}/images.json"
echo "]" >> "${OUT_DIR}/images.json"

echo "All 8 images built cleanly. Metadata saved to ${OUT_DIR}/images.json"
