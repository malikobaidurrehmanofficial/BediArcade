#!/usr/bin/env bash
set -euo pipefail

# Deploy BediArcade to Kubernetes K3s using immutable published image tags.
# Records previous live images first so rollback-k8s.sh can restore them safely.
NS="${KUBERNETES_NAMESPACE:-bediarcade}"
MAP_FILE="${MAP_FILE:-build/published-images.txt}"
PREV_FILE="${PREV_FILE:-build/prev-images.txt}"
SERVICES=(gateway campusescape snake flappy shooter brickbreaker skystack leaderboard)

command -v kubectl >/dev/null || { echo "ERROR: kubectl not found"; exit 1; }
[ -f "${MAP_FILE}" ] || { echo "ERROR: Image map not found: ${MAP_FILE}"; exit 1; }

mkdir -p "$(dirname "${PREV_FILE}")"

echo "Applying base K3s manifests into namespace '${NS}'..."
kubectl apply -f k8s/namespace.yaml
kubectl apply -f k8s/leaderboard-pvc.yaml
kubectl apply -f k8s/gateway-configmap.yaml
kubectl apply -f k8s/services.yaml

# Record previously running image versions for safe automatic rollback
: > "${PREV_FILE}"
for svc in "${SERVICES[@]}"; do
  prev_img=$(kubectl -n "${NS}" get deployment "${svc}" -o jsonpath='{.spec.template.spec.containers[0].image}' 2>/dev/null || true)
  if [ -n "${prev_img}" ]; then
    echo "${svc}=${prev_img}" >> "${PREV_FILE}"
  fi
done
echo "Saved previous production images to ${PREV_FILE}"

# Ensure deployments exist before updating images
kubectl apply -f k8s/deployments.yaml

# Refresh ECR imagePullSecret if ECR is in use (prevents 12-hour token expiry)
if [ "${REGISTRY_TYPE:-ecr}" = "ecr" ] && command -v aws >/dev/null; then
  AWS_REGION="${AWS_REGION:-us-east-1}"
  AWS_ACCOUNT_ID="${AWS_ACCOUNT_ID:-$(aws sts get-caller-identity --query Account --output text)}"
  ECR_REGISTRY="${ECR_REGISTRY:-${AWS_ACCOUNT_ID}.dkr.ecr.${AWS_REGION}.amazonaws.com}"
  echo "Refreshing renewable ECR pull secret 'ecr-cred' in namespace '${NS}'..."
  TOKEN=$(aws ecr get-login-password --region "${AWS_REGION}")
  kubectl -n "${NS}" create secret docker-registry ecr-cred \
    --docker-server="${ECR_REGISTRY}" \
    --docker-username=AWS \
    --docker-password="${TOKEN}" \
    --dry-run=client -o yaml | kubectl apply -f -
  kubectl -n "${NS}" patch serviceaccount default -p '{"imagePullSecrets":[{"name":"ecr-cred"}]}' >/dev/null
fi

# Update each deployment to its immutable Git-SHA image
while IFS='=' read -r svc img; do
  [ -z "${svc}" ] && continue
  echo "  -> Setting ${svc} image to ${img}"
  kubectl -n "${NS}" set image "deployment/${svc}" "${svc}=${img}"
done < "${MAP_FILE}"

# Wait for rollout of all 8 deployments
for svc in "${SERVICES[@]}"; do
  echo "Waiting for rollout: ${svc}"
  kubectl -n "${NS}" rollout status "deployment/${svc}" --timeout=120s
done

echo "All 8 BediArcade deployments rolled out cleanly in namespace '${NS}'!"
kubectl -n "${NS}" get pods,svc
