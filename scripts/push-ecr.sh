#!/usr/bin/env bash
set -euo pipefail

# Publish all 8 immutable Git-SHA images to AWS ECR (primary) or Docker Hub (fallback).
REGISTRY_TYPE="${REGISTRY_TYPE:-ecr}"
AWS_REGION="${AWS_REGION:-us-east-1}"
IMAGE_PREFIX="${IMAGE_PREFIX:-bediarcade}"
IMAGE_TAG="${IMAGE_TAG:-$(git rev-parse --short=12 HEAD)}"
OUT_DIR="${OUT_DIR:-build}"
SERVICES=(gateway campusescape snake flappy shooter brickbreaker skystack leaderboard)

mkdir -p "${OUT_DIR}"
MAP_FILE="${OUT_DIR}/published-images.txt"
: > "${MAP_FILE}"

if [ "${REGISTRY_TYPE}" = "ecr" ]; then
  command -v aws >/dev/null || { echo "ERROR: aws CLI not found"; exit 1; }
  AWS_ACCOUNT_ID="${AWS_ACCOUNT_ID:-$(aws sts get-caller-identity --query Account --output text)}"
  ECR_REGISTRY="${ECR_REGISTRY:-${AWS_ACCOUNT_ID}.dkr.ecr.${AWS_REGION}.amazonaws.com}"

  echo "Using AWS ECR registry: ${ECR_REGISTRY} (region: ${AWS_REGION})"
  aws ecr get-login-password --region "${AWS_REGION}" | docker login --username AWS --password-stdin "${ECR_REGISTRY}"

  for svc in "${SERVICES[@]}"; do
    repo="bediarcade-${svc}"
    if ! aws ecr describe-repositories --repository-names "${repo}" --region "${AWS_REGION}" >/dev/null 2>&1; then
      echo "  -> Creating ECR repository: ${repo}"
      aws ecr create-repository \
        --repository-name "${repo}" \
        --region "${AWS_REGION}" \
        --image-scanning-configuration scanOnPush=true \
        --image-tag-mutability IMMUTABLE >/dev/null
    else
      echo "  -> Reusing ECR repository: ${repo}"
    fi
    src="${IMAGE_PREFIX}-${svc}:${IMAGE_TAG}"
    dst="${ECR_REGISTRY}/${repo}:${IMAGE_TAG}"
    docker tag "${src}" "${dst}"
    echo "  -> Pushing ${dst}"
    docker push "${dst}"
    echo "${svc}=${dst}" >> "${MAP_FILE}"
  done

elif [ "${REGISTRY_TYPE}" = "dockerhub" ]; then
  : "${IMAGE_NAMESPACE:?IMAGE_NAMESPACE is required for Docker Hub fallback}"
  echo "Using Docker Hub fallback namespace: ${IMAGE_NAMESPACE}"
  for svc in "${SERVICES[@]}"; do
    src="${IMAGE_PREFIX}-${svc}:${IMAGE_TAG}"
    dst="${IMAGE_NAMESPACE}/bediarcade-${svc}:${IMAGE_TAG}"
    docker tag "${src}" "${dst}"
    echo "  -> Pushing ${dst}"
    docker push "${dst}"
    echo "${svc}=${dst}" >> "${MAP_FILE}"
  done
else
  echo "ERROR: Unsupported REGISTRY_TYPE=${REGISTRY_TYPE} (use ecr or dockerhub)"
  exit 1
fi

echo "Published image map saved to ${MAP_FILE}"
cat "${MAP_FILE}"
