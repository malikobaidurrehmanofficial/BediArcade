// ============================================================================
// BediArcade — Complete Production Declarative CI/CD Pipeline (16 Stages)
// Flow: GitHub -> Jenkins -> Tests -> SonarQube -> Quality Gate -> Docker Build
//       -> Integration Env -> Smoke -> Selenium -> Package -> Nexus -> ECR
//       -> K3s Deploy -> Rollout Verify -> Prod Smoke -> Slack Notify
// Auto-deploys on branch 'main'. Feature/develop branches validate only.
// ============================================================================

pipeline {
    agent any

    options {
        timestamps()
        disableConcurrentBuilds()
        timeout(time: 30, unit: 'MINUTES')
        buildDiscarder(logRotator(numToKeepStr: '15'))
    }

    triggers {
        githubPush()
        // Emergency automatic fallback if webhook cannot reach Jenkins
        pollSCM('H/5 * * * *')
    }

    parameters {
        booleanParam(name: 'ENABLE_SONAR',         defaultValue: true,        description: 'Run SonarQube analysis and Quality Gate')
        booleanParam(name: 'ENABLE_SELENIUM',      defaultValue: true,        description: 'Run headless Chrome Selenium browser tests')
        booleanParam(name: 'ENABLE_NEXUS',         defaultValue: true,        description: 'Upload & verify release artifact in Nexus')
        booleanParam(name: 'ENABLE_REGISTRY_PUSH', defaultValue: true,        description: 'Push immutable SHA images to ECR or Docker Hub')
        booleanParam(name: 'ENABLE_K8S_DEPLOY',    defaultValue: true,        description: 'Deploy to K3s on AWS EC2 (main branch only)')
        booleanParam(name: 'ENABLE_SLACK',         defaultValue: true,        description: 'Send Slack notifications')
        choice(name: 'REGISTRY_TYPE',              choices: ['ecr', 'dockerhub'], description: 'Container registry backend')
        string(name: 'AWS_REGION',                 defaultValue: 'us-east-1', description: 'AWS region for ECR')
        string(name: 'IMAGE_NAMESPACE',            defaultValue: '',          description: 'Docker Hub username (fallback only)')
    }

    environment {
        KUBERNETES_NAMESPACE = 'bediarcade'
        NEXUS_REPOSITORY     = 'bediarcade-releases'
        INT_PORT             = '18080'
        INT_URL              = 'http://127.0.0.1:18080'
        PROD_PORT            = '30080'
        IMAGE_PREFIX         = 'bediarcade'
        // Configure these in Jenkins Global Environment or Folder Variables:
        // NEXUS_URL, SONARQUBE_URL, PRODUCTION_URL, SLACK_CHANNEL
        DEPLOY_ATTEMPTED     = 'false'
        ROLLBACK_STATUS      = 'not-needed'
        TEST_RESULT          = 'PENDING'
        NEXUS_ARTIFACT_URL   = 'not-uploaded'
    }

    stages {
        stage('1. Checkout GitHub') {
            steps {
                checkout scm
                script {
                    env.GIT_SHA = sh(returnStdout: true, script: 'git rev-parse --short=12 HEAD').trim()
                    env.IMAGE_TAG = env.GIT_SHA
                    env.BRANCH_NAME = env.BRANCH_NAME ?: sh(returnStdout: true, script: 'git rev-parse --abbrev-ref HEAD').trim()
                    env.ARTIFACT_NAME = "bediarcade-${env.BUILD_NUMBER}-${env.GIT_SHA}.tar.gz"
                    currentBuild.displayName = "#${env.BUILD_NUMBER} (${env.BRANCH_NAME}@${env.GIT_SHA})"
                }
                sh 'git log -1 --oneline && chmod +x scripts/*.sh'
            }
        }

        stage('2. Validate Repository and Configuration') {
            steps {
                sh '''
                    mkdir -p reports coverage build
                    test -f docker-compose.yml
                    test -f docker-compose.integration.yml
                    test -f sonar-project.properties
                    test -d k8s
                    docker compose config -q
                    docker compose -f docker-compose.integration.yml config -q
                    for f in $(find gateway services games scripts tests -name '*.js' -not -path '*/node_modules/*'); do
                        node --check "$f"
                    done
                '''
            }
        }

        stage('3. Install Dependencies') {
            steps {
                dir('services/leaderboard') {
                    sh 'npm ci --omit=dev || npm install --omit=dev'
                }
            }
        }

        stage('4. Unit and API Testing') {
            steps {
                script {
                    try {
                        sh '''
                            set -o pipefail
                            mkdir -p reports coverage
                            (cd services/leaderboard && node --test --test-reporter=junit test/leaderboard.test.js > ../../reports/leaderboard-junit.xml)
                            (cd services/leaderboard && node --test --experimental-test-coverage --test-reporter=lcov test/leaderboard.test.js > ../../coverage/leaderboard.lcov)
                            node --test --test-reporter=junit tests/smoke.test.js > reports/smoke-junit.xml
                            node --test --test-reporter=junit tests/api.test.js > reports/api-junit.xml
                        '''
                        env.TEST_RESULT = 'PASSED'
                    } catch (err) {
                        env.TEST_RESULT = 'FAILED'
                        throw err
                    }
                }
            }
        }

        stage('5. SonarQube Analysis') {
            when { expression { return params.ENABLE_SONAR } }
            steps {
                withSonarQubeEnv('SonarQube') {
                    withCredentials([string(credentialsId: 'sonar-token', variable: 'SONAR_TOKEN')]) {
                        sh '''
                            sonar-scanner \
                              -Dsonar.projectKey=bediarcade \
                              -Dsonar.token="${SONAR_TOKEN}" \
                              -Dsonar.javascript.lcov.reportPaths=coverage/leaderboard.lcov
                        '''
                    }
                }
            }
        }

        stage('6. SonarQube Quality Gate') {
            when { expression { return params.ENABLE_SONAR } }
            steps {
                timeout(time: 5, unit: 'MINUTES') {
                    waitForQualityGate abortPipeline: true
                }
            }
        }

        stage('7. Docker Image Build') {
            steps {
                sh './scripts/build-images.sh'
            }
        }

        stage('8. Start Integration Environment') {
            steps {
                sh '''
                    docker compose -f docker-compose.integration.yml down -v --remove-orphans || true
                    IMAGE_TAG="${IMAGE_TAG}" INT_PORT="${INT_PORT}" docker compose -f docker-compose.integration.yml up -d
                '''
            }
        }

        stage('9. Integration Smoke Testing') {
            steps {
                sh './scripts/health-check.sh "${INT_URL}"'
            }
        }

        stage('10. Selenium Browser Testing') {
            when { expression { return params.ENABLE_SELENIUM } }
            steps {
                sh '''
                    set -euo pipefail
                    mkdir -p reports/screenshots
                    if command -v python3 >/dev/null && python3 -c "import selenium, pytest" 2>/dev/null; then
                        BASE_URL="${INT_URL}" pytest tests/selenium/test_bediarcade.py --junitxml=reports/selenium-junit.xml
                    else
                        python3 -m venv .venv-sel
                        .venv-sel/bin/pip install -q -r tests/selenium/requirements.txt
                        BASE_URL="${INT_URL}" .venv-sel/bin/pytest tests/selenium/test_bediarcade.py --junitxml=reports/selenium-junit.xml
                    fi
                '''
            }
        }

        stage('11. Package Release Artifacts') {
            steps {
                sh './scripts/package-release.sh'
            }
        }

        stage('12. Upload and Verify Nexus Artifacts') {
            when {
                allOf {
                    expression { return params.ENABLE_NEXUS }
                    branch 'main'
                }
            }
            steps {
                withCredentials([usernamePassword(credentialsId: 'nexus-creds', usernameVariable: 'NEXUS_USER', passwordVariable: 'NEXUS_PASS')]) {
                    sh './scripts/upload-nexus.sh "${ARTIFACT_NAME}"'
                }
                script {
                    if (fileExists('build/nexus-artifact-url.txt')) {
                        env.NEXUS_ARTIFACT_URL = readFile('build/nexus-artifact-url.txt').trim()
                    }
                }
            }
        }

        stage('13. Push Docker Images to AWS ECR') {
            when {
                allOf {
                    expression { return params.ENABLE_REGISTRY_PUSH }
                    branch 'main'
                }
            }
            steps {
                script {
                    if (params.REGISTRY_TYPE == 'ecr') {
                        withCredentials([[$class: 'AmazonWebServicesCredentialsBinding', credentialsId: 'aws-creds']]) {
                            sh 'REGISTRY_TYPE=ecr AWS_REGION="${AWS_REGION}" ./scripts/push-ecr.sh'
                        }
                    } else {
                        withCredentials([usernamePassword(credentialsId: 'dockerhub-creds', usernameVariable: 'DH_USER', passwordVariable: 'DH_PASS')]) {
                            sh '''
                                echo "${DH_PASS}" | docker login -u "${DH_USER}" --password-stdin
                                REGISTRY_TYPE=dockerhub IMAGE_NAMESPACE="${IMAGE_NAMESPACE:-${DH_USER}}" ./scripts/push-ecr.sh
                            '''
                        }
                    }
                }
            }
        }

        stage('14. Deploy to Kubernetes') {
            when {
                allOf {
                    expression { return params.ENABLE_K8S_DEPLOY }
                    branch 'main'
                }
            }
            steps {
                script { env.DEPLOY_ATTEMPTED = 'true' }
                withCredentials([
                    file(credentialsId: 'kubeconfig', variable: 'KUBECONFIG'),
                    [$class: 'AmazonWebServicesCredentialsBinding', credentialsId: 'aws-creds']
                ]) {
                    sh 'REGISTRY_TYPE="${REGISTRY_TYPE}" AWS_REGION="${AWS_REGION}" ./scripts/deploy-k8s.sh'
                }
            }
        }

        stage('15. Kubernetes Rollout Verification') {
            when {
                allOf {
                    expression { return params.ENABLE_K8S_DEPLOY }
                    branch 'main'
                }
            }
            steps {
                withCredentials([file(credentialsId: 'kubeconfig', variable: 'KUBECONFIG')]) {
                    sh '''
                        for svc in gateway campusescape snake flappy shooter brickbreaker skystack leaderboard; do
                            kubectl -n "${KUBERNETES_NAMESPACE}" rollout status "deployment/${svc}" --timeout=120s
                        done
                        kubectl -n "${KUBERNETES_NAMESPACE}" get pods,svc -o wide
                    '''
                }
            }
        }

        stage('16. Production Smoke Testing') {
            when {
                allOf {
                    expression { return params.ENABLE_K8S_DEPLOY }
                    branch 'main'
                }
            }
            steps {
                sh './scripts/health-check.sh "${PRODUCTION_URL}"'
            }
        }
    }

    post {
        always {
            // Always clean up isolated temporary integration environment (never touches prod PVC)
            sh 'docker compose -f docker-compose.integration.yml down -v --remove-orphans || true'
            junit allowEmptyResults: true, testResults: 'reports/*-junit.xml'
            archiveArtifacts allowEmptyArchive: true, artifacts: 'build/*.tar.gz,build/*.sha256,build/*.json,build/*.txt,reports/**/*'
            sh 'rm -rf .venv-sel || true'
        }

        failure {
            script {
                if (env.DEPLOY_ATTEMPTED == 'true') {
                    echo 'Production deployment or smoke verification FAILED — initiating automatic rollback!'
                    try {
                        withCredentials([file(credentialsId: 'kubeconfig', variable: 'KUBECONFIG')]) {
                            sh './scripts/rollback-k8s.sh'
                        }
                        env.ROLLBACK_STATUS = 'ROLLED_BACK_OK'
                    } catch (rbErr) {
                        env.ROLLBACK_STATUS = 'ROLLBACK_FAILED'
                        echo "CRITICAL: Rollback error: ${rbErr}"
                    }
                }
                if (params.ENABLE_SLACK) {
                    sendSlack('danger', "FAILED — Rollback: ${env.ROLLBACK_STATUS}")
                }
            }
        }

        success {
            script {
                if (params.ENABLE_SLACK) {
                    sendSlack('good', 'SUCCESS')
                }
            }
        }
    }
}

def sendSlack(String color, String statusText) {
    def msg = """*BediArcade CI/CD* — `${statusText}`
• *Build:* #${env.BUILD_NUMBER}  |  *Branch:* `${env.BRANCH_NAME}`  |  *Commit:* `${env.GIT_SHA}`
• *Tests:* ${env.TEST_RESULT}  |  *Nexus:* ${env.NEXUS_ARTIFACT_URL}
• *Production:* ${env.PRODUCTION_URL ?: 'not-set'}
• *Jenkins:* ${env.BUILD_URL}"""
    try {
        slackSend(color: color, channel: env.SLACK_CHANNEL ?: '#devops-alerts', message: msg, tokenCredentialId: 'slack-token')
    } catch (e) {
        echo "Slack notification warning (verify slack-token credential & Slack plugin): ${e.message}"
    }
}
