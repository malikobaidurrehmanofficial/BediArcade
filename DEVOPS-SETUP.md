# BediArcade — Production DevOps Setup Guide

## Architecture

```
Developer → GitHub (main) → Webhook → Jenkins
  → 1. Checkout & Validate → 2. Unit/API/Smoke Tests (JUnit + LCOV)
  → 3. SonarQube Analysis → 4. Quality Gate (abort on fail)
  → 5. Docker Build (8 immutable Git-SHA images)
  → 6. Isolated Integration Compose (:18080) → Smoke + Selenium Headless Chrome
  → 7. Package tar.gz + SHA-256 → Upload & Verify in Nexus (bediarcade-releases)
  → 8. Push Immutable Images to AWS ECR
  → 9. Deploy to Kubernetes K3s (namespace: bediarcade, NodePort: 30080)
  → 10. Rollout Verify + Prod Smoke (auto-rollback on fail)
  → 11. Slack Notification
```

## 1. Required Configuration Checklist (Values You Must Supply)

| Variable | Example | Where to Set |
|---|---|---|
| `AWS_REGION` | `us-east-1` | Jenkins parameter / `.env` |
| `AWS_ACCOUNT_ID` | `123456789012` | Auto-detected by AWS CLI |
| `ECR_REGISTRY` | `<acct>.dkr.ecr.<region>.amazonaws.com` | Auto-built by `push-ecr.sh` |
| `NEXUS_URL` | `http://<nexus-ip>:8081` | Jenkins Global Env |
| `NEXUS_REPOSITORY` | `bediarcade-releases` | Jenkins Global Env |
| `SONARQUBE_URL` | `http://<sonar-ip>:9000` | Jenkins System → SonarQube |
| `JENKINS_URL` | `http://<jenkins-ip>:8080` | Jenkins System Location |
| `PRODUCTION_URL` | `http://<ec2-k3s-ip>:30080` | Jenkins Global Env |
| `SLACK_CHANNEL` | `#devops-alerts` | Jenkins Global Env |

## 2. Recommended AWS EC2 K3s Server
- **Instance:** Ubuntu 22.04/24.04, `t3.small` or `t3.medium` (2 vCPU, 2–4 GB RAM), **20 GB gp3**.
- **Security Group Inbound:**
  - TCP `22` — SSH (restrict to your IP + Jenkins IP)
  - TCP `30080` — Public BediArcade Gateway (`NodePort`)
  - TCP `6443` — K3s API (restrict to Jenkins IP only!)
- **Bootstrap:**
  ```bash
  scp scripts/bootstrap-ec2-k3s.sh ubuntu@<EC2_IP>:~/
  ssh ubuntu@<EC2_IP> "chmod +x bootstrap-ec2-k3s.sh && AWS_REGION=us-east-1 ./bootstrap-ec2-k3s.sh"
  ```
- Note: The bootstrap script installs a **6-hour cron job** (`/usr/local/bin/refresh-ecr-secret.sh`) to automatically renew K3s's private ECR pull secret so it never hits the 12-hour token expiry. Attach an EC2 IAM Role with `AmazonEC2ContainerRegistryReadOnly` (and `PowerUser` on Jenkins) instead of static keys wherever possible.

## 3. Jenkins Plugins Required
- Pipeline, Git, GitHub Integration (`github`), Credentials Binding
- AWS Credentials (`aws-credentials`), SonarQube Scanner (`sonar`)
- Slack Notification (`slack`), JUnit (`junit`), Timestamper

## 4. Jenkins Credentials (Exact IDs & Types)

| Credential ID | Jenkins Type | Purpose |
|---|---|---|
| `github-creds` | Username with password / Token | GitHub checkout (if private) |
| `aws-creds` | AWS Credentials | ECR create/push & secret refresh |
| `nexus-creds` | Username with password | Nexus `bediarcade-releases` upload |
| `sonar-token` | Secret text | SonarQube analysis token |
| `kubeconfig` | Secret file | K3s `/etc/rancher/k3s/k3s.yaml` (replace `127.0.0.1` with EC2 private/public IP!) |
| `slack-token` | Secret text | Slack bot/webhook token |
| `dockerhub-creds` | Username with password | Emergency fallback registry only |

## 5. Jenkins Multibranch Pipeline Job
1. **New Item → Multibranch Pipeline** named `bediarcade`.
2. **Branch Sources → GitHub** → enter your repo URL & `github-creds`.
3. **Build Configuration:** by `Jenkinsfile`.
4. **GitHub Webhook:** Repo → *Settings → Webhooks → Add webhook*
   - Payload URL: `http://<JENKINS_IP>:8080/github-webhook/`
   - Content type: `application/json`
   - Events: *Just the push event*.
5. `pollSCM('H/5 * * * *')` in `Jenkinsfile` acts as an automatic fallback if webhooks cannot reach Jenkins.

## 6. Nexus Raw Hosted Repository
1. Open Nexus UI (`http://<NEXUS_IP>:8081`) → *Server administration → Repositories → Create repository*.
2. Choose **`raw (hosted)`**.
3. Name: **`bediarcade-releases`**.
4. Deployment policy: **`Disable redeploy`** (enforces immutable artifacts!).
5. Save and verify credentials match Jenkins `nexus-creds`.

## 7. SonarQube Project & Webhook
1. Open SonarQube (`http://<SONAR_IP>:9000`) → *Create Project → Manually*: key **`bediarcade`**, name **`BediArcade`**.
2. Generate user token → store in Jenkins as `sonar-token`.
3. In Jenkins *Manage Jenkins → System → SonarQube servers*, add server named **`SonarQube`**.
4. In SonarQube *Administration → Configuration → Webhooks*, add:
   - Name: `jenkins`
   - URL: `http://<JENKINS_IP>:8080/sonarqube-webhook/`

## 8. Pushing to GitHub (Windows PowerShell)
```powershell
git init
git checkout -b main
git add .
git status   # verify NO .env, *.pem, *.key, kubeconfig, or node_modules appear!
git commit -m "Initial BediArcade production DevOps setup"
git remote add origin https://github.com/<YOUR_USER>/<YOUR_REPO>.git
git push -u origin main
```

## 9. Troubleshooting
- **ImagePullBackOff on K3s:** Re-run `/usr/local/bin/refresh-ecr-secret.sh` on the EC2 host or confirm IAM role has `AmazonEC2ContainerRegistryReadOnly`.
- **SonarQube Quality Gate hangs:** Verify SonarQube webhook URL reaches Jenkins port `8080/sonarqube-webhook/`.
- **Nexus upload HTTP 400/405:** Artifact with that exact `BUILD_NUMBER-GIT_SHA` already exists (immutable repo policy — intentional!).
- **Manual rollback:** `KUBECONFIG=~/.kube/config ./scripts/rollback-k8s.sh` (preserves leaderboard PVC).
