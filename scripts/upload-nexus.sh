#!/usr/bin/env bash
set -euo pipefail

# Upload & verify immutable release artifact in Nexus raw hosted repository.
: "${NEXUS_URL:?NEXUS_URL is required (e.g. http://nexus-ip:8081)}"
: "${NEXUS_USER:?NEXUS_USER is required}"
: "${NEXUS_PASS:?NEXUS_PASS is required}"

NEXUS_REPO="${NEXUS_REPOSITORY:-bediarcade-releases}"
OUT_DIR="${OUT_DIR:-build}"
ARTIFACT_NAME="${1:?Usage: upload-nexus.sh <artifact-filename.tar.gz>}"
ARTIFACT_PATH="${OUT_DIR}/${ARTIFACT_NAME}"
CHECKSUM_PATH="${ARTIFACT_PATH}.sha256"

[ -f "${ARTIFACT_PATH}" ] || { echo "ERROR: Artifact missing: ${ARTIFACT_PATH}"; exit 1; }
[ -f "${CHECKSUM_PATH}" ] || { echo "ERROR: Checksum missing: ${CHECKSUM_PATH}"; exit 1; }

BASE_URL="${NEXUS_URL%/}/repository/${NEXUS_REPO}/bediarcade/${ARTIFACT_NAME}"

# Prevent overwriting an existing immutable artifact
HTTP_EXISTS=$(curl -s -o /dev/null -w "%{http_code}" -u "${NEXUS_USER}:${NEXUS_PASS}" --head "${BASE_URL}")
if [ "${HTTP_EXISTS}" = "200" ]; then
  echo "ERROR: Refusing to overwrite immutable artifact already in Nexus: ${BASE_URL}"
  exit 1
fi

echo "Uploading ${ARTIFACT_NAME} to ${BASE_URL}"
curl -fsS -u "${NEXUS_USER}:${NEXUS_PASS}" --upload-file "${ARTIFACT_PATH}" "${BASE_URL}"
curl -fsS -u "${NEXUS_USER}:${NEXUS_PASS}" --upload-file "${CHECKSUM_PATH}" "${BASE_URL}.sha256"

# Verify upload by downloading back and matching SHA-256 checksum
VERIFY_DIR="$(mktemp -d)"
trap 'rm -rf "${VERIFY_DIR}"' EXIT

curl -fsS -u "${NEXUS_USER}:${NEXUS_PASS}" -o "${VERIFY_DIR}/${ARTIFACT_NAME}" "${BASE_URL}"
EXPECTED_HASH=$(awk '{print $1}' "${CHECKSUM_PATH}")
ACTUAL_HASH=$(sha256sum "${VERIFY_DIR}/${ARTIFACT_NAME}" | awk '{print $1}')

if [ "${EXPECTED_HASH}" != "${ACTUAL_HASH}" ]; then
  echo "ERROR: Nexus checksum verification FAILED! expected=${EXPECTED_HASH} actual=${ACTUAL_HASH}"
  exit 1
fi

echo "Nexus upload & SHA-256 verification PASSED: ${BASE_URL}"
echo "${BASE_URL}" > "${OUT_DIR}/nexus-artifact-url.txt"
