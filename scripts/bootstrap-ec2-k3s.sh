#!/usr/bin/env bash
set -euo pipefail

# Bootstrap Ubuntu EC2 application host for BediArcade K3s deployment.
# Installs: curl, git, Docker, AWS CLI v2 (optional), single-node K3s, and
# a cron-scheduled ECR token refresher so private pulls never expire after 12h.
echo "=== Bootstrapping Ubuntu EC2 for BediArcade K3s ==="
sudo apt-get update -y
sudo apt-get install -y curl git jq ca-certificates unzip

if ! command -v docker >/dev/null; then
  curl -fsSL https://get.docker.com | sudo sh
  sudo usermod -aG docker "$USER" || true
fi

if ! command -v aws >/dev/null; then
  echo "Installing AWS CLI v2..."
  curl -fsSL "https://awscli.amazonaws.com/awscli-exe-linux-x86_64.zip" -o /tmp/awscliv2.zip
  unzip -qo /tmp/awscliv2.zip -d /tmp
  sudo /tmp/aws/install
  rm -rf /tmp/aws /tmp/awscliv2.zip
fi

if ! command -v k3s >/dev/null; then
  echo "Installing single-node K3s..."
  curl -fsSL https://get.k3s.io | sudo sh -s - --write-kubeconfig-mode 644
fi

mkdir -p "$HOME/.kube"
sudo cp /etc/rancher/k3s/k3s.yaml "$HOME/.kube/config"
sudo chown "$USER:$USER" "$HOME/.kube/config"

# Install renewable ECR token refresh cron script (runs every 6 hours)
sudo tee /usr/local/bin/refresh-ecr-secret.sh >/dev/null <<'EOF'
#!/usr/bin/env bash
set -euo pipefail
NS="${KUBERNETES_NAMESPACE:-bediarcade}"
REGION="${AWS_REGION:-us-east-1}"
ACCOUNT_ID=$(aws sts get-caller-identity --query Account --output text)
REG="${ACCOUNT_ID}.dkr.ecr.${REGION}.amazonaws.com"
TOKEN=$(aws ecr get-login-password --region "${REGION}")
kubectl get ns "${NS}" >/dev/null 2>&1 || kubectl create ns "${NS}"
kubectl -n "${NS}" create secret docker-registry ecr-cred \
  --docker-server="${REG}" --docker-username=AWS --docker-password="${TOKEN}" \
  --dry-run=client -o yaml | kubectl apply -f -
kubectl -n "${NS}" patch serviceaccount default -p '{"imagePullSecrets":[{"name":"ecr-cred"}]}' >/dev/null
EOF
sudo chmod +x /usr/local/bin/refresh-ecr-secret.sh

(crontab -l 2>/dev/null | grep -v refresh-ecr-secret.sh; echo "0 */6 * * * KUBECONFIG=/etc/rancher/k3s/k3s.yaml AWS_REGION=${AWS_REGION:-us-east-1} /usr/local/bin/refresh-ecr-secret.sh >/var/log/ecr-refresh.log 2>&1") | crontab -

echo "=== Bootstrap complete! Node status: ==="
kubectl get nodes -o wide
echo "Open EC2 Security Group inbound TCP port 30080 for BediArcade public access."
