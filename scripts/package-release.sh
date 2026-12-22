#!/usr/bin/env bash
set -euo pipefail

# Package versioned immutable release artifact for Nexus raw hosted repo:
#   bediarcade-BUILD_NUMBER-GIT_SHA.tar.gz (+ .sha256 checksum)
BUILD_NUM="${BUILD_NUMBER:-local}"
GIT_SHA="${GIT_SHA:-$(git rev-parse --short=12 HEAD 2>/dev/null || echo unknown)}"
GIT_BRANCH="${GIT_BRANCH:-$(git rev-parse --abbrev-ref HEAD 2>/dev/null || echo main)}"
OUT_DIR="${OUT_DIR:-build}"
ARTIFACT_NAME="bediarcade-${BUILD_NUM}-${GIT_SHA}.tar.gz"
ARTIFACT_PATH="${OUT_DIR}/${ARTIFACT_NAME}"
STAGE_DIR="$(mktemp -d)"

trap 'rm -rf "${STAGE_DIR}"' EXIT
mkdir -p "${OUT_DIR}"

echo "Staging release artifact: ${ARTIFACT_NAME}"

# Copy project source, assets, Dockerfiles, Compose, k8s, scripts, tests (excluding secrets/git/node_modules)
tar \
  --exclude='.git' \
  --exclude='node_modules' \
  --exclude='.env' \
  --exclude='*.pem' \
  --exclude='*.key' \
  --exclude='*kubeconfig*' \
  --exclude='build' \
  --exclude='coverage' \
  --exclude='services/leaderboard/data/*.tmp' \
  -cf - . | tar -xf - -C "${STAGE_DIR}"

# Include generated reports & image metadata if present
mkdir -p "${STAGE_DIR}/release-metadata"
[ -f "${OUT_DIR}/images.json" ] && cp "${OUT_DIR}/images.json" "${STAGE_DIR}/release-metadata/"
[ -f "${OUT_DIR}/published-images.txt" ] && cp "${OUT_DIR}/published-images.txt" "${STAGE_DIR}/release-metadata/"
[ -d "reports" ] && cp -r reports "${STAGE_DIR}/release-metadata/"
[ -d "coverage" ] && cp -r coverage "${STAGE_DIR}/release-metadata/"

cat > "${STAGE_DIR}/release-metadata/release-manifest.json" <<EOF
{
  "project": "BediArcade",
  "artifact": "${ARTIFACT_NAME}",
  "buildNumber": "${BUILD_NUM}",
  "gitSha": "${GIT_SHA}",
  "gitBranch": "${GIT_BRANCH}",
  "builtAt": "$(date -u +"%Y-%m-%dT%H:%M:%SZ")",
  "services": ["gateway", "campusescape", "snake", "flappy", "shooter", "brickbreaker", "skystack", "leaderboard"]
}
EOF

tar -czf "${ARTIFACT_PATH}" -C "${STAGE_DIR}" .

# Generate SHA-256 checksum
if command -v sha256sum >/dev/null 2>&1; then
  (cd "${OUT_DIR}" && sha256sum "${ARTIFACT_NAME}" > "${ARTIFACT_NAME}.sha256")
else
  (cd "${OUT_DIR}" && shasum -a 256 "${ARTIFACT_NAME}" > "${ARTIFACT_NAME}.sha256")
fi

echo "Created ${ARTIFACT_PATH}"
cat "${ARTIFACT_PATH}.sha256"
