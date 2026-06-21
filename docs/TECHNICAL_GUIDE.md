# Technical Guide — Secure Trading Pipeline

> This guide explains every technology used, how to learn it, how to install the project, what every file does, and how to trigger and view the pipeline output.

---

## Table of Contents

1. [Technologies Used](#1-technologies-used)
2. [Where to Learn Each Technology](#2-where-to-learn-each-technology)
3. [Installation — Step by Step](#3-installation--step-by-step)
4. [Project File Structure](#4-project-file-structure)
5. [Code Walkthrough — Every File Explained](#5-code-walkthrough--every-file-explained)
6. [How to Run and View Output](#6-how-to-run-and-view-output)

---

## 1. Technologies Used

| Technology | Version | What it is | Why it is used here |
|-----------|---------|-----------|-------------------|
| **GitHub Actions** | — | CI/CD platform built into GitHub | Orchestrates the entire 5-stage pipeline on every push to `main` |
| **Docker / Docker BuildKit** | — | Container build technology | Builds the multi-stage hardened container image |
| **Trivy** | Latest | Container and source security scanner by Aqua Security | Stage 1: scans source code; Stage 2: scans container image for CVEs |
| **Snyk** | — | Dependency vulnerability scanner | Stage 1: audits Python `requirements.txt` against NVD and Snyk database |
| **Cosign** | Sigstore | Keyless container image signing tool | Stage 3: cryptographically signs the image with GitHub OIDC token |
| **Sigstore Fulcio** | — | Certificate Authority for keyless signing | Issues the short-lived signing certificate from GitHub OIDC token |
| **Sigstore Rekor** | — | Public transparency log for signatures | Records every image signature — tamper-evident, publicly auditable |
| **CycloneDX** | — | Software Bill of Materials standard | Stage 3: generates machine-readable inventory of all software in the image |
| **k6** | — | Load testing tool by Grafana | Stage 4: runs 100 virtual users, enforces P99 < 100ms threshold |
| **ArgoCD** | — | GitOps delivery for Kubernetes | Stage 5: auto-deploys when image tag in Git is updated |
| **Connaisseur** | — | Kubernetes admission webhook | Rejects any image without a valid Cosign signature at pod creation time |
| **Python 3.12 + FastAPI** | — | Language + web framework | The order service being built and deployed by this pipeline |
| **GitHub Container Registry (GHCR)** | — | Container image registry | Stores signed container images |

**Official Links:**
- GitHub Actions: https://docs.github.com/actions
- Trivy: https://trivy.dev/
- Trivy GitHub Action: https://github.com/aquasecurity/trivy-action
- Snyk: https://docs.snyk.io/
- Cosign: https://docs.sigstore.dev/cosign/overview/
- Sigstore: https://www.sigstore.dev/
- Rekor transparency log: https://rekor.sigstore.dev/
- CycloneDX: https://cyclonedx.org/
- k6: https://k6.io/docs/
- ArgoCD: https://argo-cd.readthedocs.io/

---

## 2. Where to Learn Each Technology

### GitHub Actions

**Official:**
- https://docs.github.com/actions/learn-github-actions/understanding-github-actions — Core concepts
- https://docs.github.com/actions/using-workflows/workflow-syntax-for-github-actions — Full YAML syntax reference

**YouTube:**
- "GitHub Actions Tutorial" by TechWorld with Nana — https://www.youtube.com/@TechWorldwithNana
- "GitHub Actions full course" by freeCodeCamp — https://www.youtube.com/@freecodecamp

**What to learn:**
1. `on:` triggers (push, pull_request, workflow_dispatch)
2. `jobs:` and `steps:` structure
3. `uses:` for pre-built actions
4. `run:` for shell commands
5. `needs:` for job dependencies (sequential jobs)

### Docker Multi-Stage Builds

**Official:**
- https://docs.docker.com/build/building/multi-stage/ — Multi-stage build guide
- https://docs.docker.com/engine/security/rootless/ — Running as non-root

**YouTube:**
- "Docker Tutorial for Beginners" by TechWorld with Nana — https://www.youtube.com/@TechWorldwithNana

### Trivy (Security Scanning)

**Official:**
- https://trivy.dev/latest/docs/ — Documentation
- https://trivy.dev/latest/docs/target/filesystem/ — Scanning source code
- https://trivy.dev/latest/docs/target/container_image/ — Scanning container images

**Quick demo:**
```bash
# Install
winget install AquaSecurity.Trivy
# Scan a local directory
trivy fs . --severity CRITICAL,HIGH
# Scan a container image
trivy image python:3.12-slim
```

### Cosign and Sigstore

**Official:**
- https://docs.sigstore.dev/cosign/overview/ — What Cosign is
- https://docs.sigstore.dev/cosign/keyless/ — Keyless signing (what this project uses)
- https://docs.sigstore.dev/rekor/overview/ — The Rekor transparency log

**YouTube:**
- "Software Supply Chain Security with Sigstore" — search on YouTube; several conference talks from KubeCon

**Key concept — keyless signing:**
Traditional signing requires managing a private key file (a secret). Keyless signing replaces this with short-lived OIDC tokens. The flow:
1. GitHub Actions has an OIDC token proving "this is workflow X in repo Y at commit Z"
2. Cosign presents this to Fulcio (a CA), which issues a certificate
3. The image is signed with this certificate
4. Everything is recorded in Rekor (public, tamper-evident)
5. No private key file to manage, rotate, or lose

### k6 Load Testing

**Official:**
- https://k6.io/docs/getting-started/running-k6/ — Getting started
- https://k6.io/docs/javascript-api/ — JavaScript API reference
- https://k6.io/docs/using-k6/thresholds/ — Thresholds (pass/fail criteria)

**YouTube:**
- "k6 load testing tutorial" — search on YouTube

---

## 3. Installation — Step by Step

### For Local Security Scanning and Testing

#### Step 1 — Install Tools

```powershell
# Docker Desktop (for building containers)
# Download from: https://www.docker.com/products/docker-desktop/

# Trivy (security scanner)
winget install AquaSecurity.Trivy
# Or download from: https://github.com/aquasecurity/trivy/releases

# k6 (load testing)
winget install k6 --source winget
# Or download from: https://k6.io/docs/get-started/installation/

# Snyk CLI
npm install -g snyk
snyk auth   # Opens browser to authenticate with your Snyk account
# Free account at: https://app.snyk.io/
```

#### Step 2 — Clone the Repository

```powershell
git clone https://github.com/milesbusiness/secure-trading-pipeline
cd secure-trading-pipeline
```

#### Step 3 — Build the Container

```powershell
docker build -t order-service:local src/OrderService/
```

#### Step 4 — Run the Container

```powershell
docker run -d --name order-service -p 8081:8081 order-service:local
# Verify it started:
Invoke-RestMethod http://localhost:8081/health
# {"status":"healthy","service":"order-service","version":"1.0.0"}
```

### For the Full Pipeline (GitHub Actions)

The pipeline runs automatically when you push to `main`. To trigger it:

```powershell
git add .
git commit -m "trigger pipeline"
git push origin main
```

Then go to: `https://github.com/milesbusiness/secure-trading-pipeline/actions`

---

## 4. Project File Structure

```
secure-trading-pipeline/
├── .github/
│   └── workflows/
│       └── pipeline.yml          ← The 5-stage GitHub Actions pipeline definition
│
├── src/
│   └── OrderService/
│       ├── main.py               ← The FastAPI order service (the application being secured)
│       ├── Dockerfile            ← Multi-stage hardened container build
│       └── requirements.txt      ← Python dependencies
│
├── load-tests/
│   └── order-service.js          ← k6 load test script with thresholds
│
└── k8s/
    └── base/
        └── order-service-deployment.yaml   ← Kubernetes Deployment + PodDisruptionBudget
```

---

## 5. Code Walkthrough — Every File Explained

### `src/OrderService/Dockerfile` — Hardened Container Build

```dockerfile
FROM python:3.12-slim AS base

WORKDIR /app

RUN addgroup --system appgroup && adduser --system --ingroup appgroup appuser
```
Creates a non-root user and group called `appuser`/`appgroup`. All subsequent operations and the running process will use this user, not root.

```dockerfile
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY main.py .
```
Copies dependencies first (before application code). Docker caches each layer — if `requirements.txt` doesn't change, the pip install layer is cached and the build is faster. `--no-cache-dir` prevents pip from keeping a download cache inside the image (reduces image size).

```dockerfile
RUN chown -R appuser:appgroup /app
USER appuser
```
Changes ownership of all app files to `appuser`, then switches to that user. From this point, the container process runs as UID 1000 (non-root), not UID 0 (root). Even if an attacker escapes the container, they have no host privileges.

```dockerfile
HEALTHCHECK --interval=30s --timeout=5s --start-period=5s --retries=3 \
  CMD python -c "import urllib.request; urllib.request.urlopen('http://localhost:8081/health')"
```
Docker/Kubernetes healthcheck: runs every 30 seconds; if it fails 3 times in a row, the container is marked unhealthy. Kubernetes will restart it. This is how Kubernetes knows whether a pod is ready to serve traffic.

```dockerfile
EXPOSE 8081
CMD ["uvicorn", "main:app", "--host", "0.0.0.0", "--port", "8081"]
```
`EXPOSE` is documentation only (doesn't actually open the port). The `CMD` is what runs when the container starts — uvicorn serving the FastAPI app.

---

### `load-tests/order-service.js` — k6 Load Test

```javascript
export const options = {
  stages: [
    { duration: '30s', target: 10  },   // Ramp from 0 to 10 virtual users over 30s
    { duration: '60s', target: 50  },   // Hold at 50 for 60s
    { duration: '30s', target: 100 },   // Spike to 100 for 30s
    { duration: '30s', target: 0   },   // Ramp down over 30s
  ],
  thresholds: {
    http_req_duration: ['p(99)<100', 'p(95)<50'],   // P99 < 100ms, P95 < 50ms
    http_req_failed:   ['rate<0.001'],               // < 0.1% error rate
  },
};
```
`stages` defines the load profile — how many virtual users are active at each time. `thresholds` defines PASS/FAIL criteria. If any threshold is breached, k6 exits with a non-zero exit code, which GitHub Actions interprets as a failed step — blocking the deployment.

```javascript
export default function () {
  const orderPayload = JSON.stringify({
    symbol: 'EURUSD',
    side: 'BUY',
    quantity: 100000,
    order_type: 'MARKET',
    trader_id: `trader-${__VU}`,    // __VU = Virtual User number (unique per user)
  });

  const orderStart = Date.now();
  const orderResp = http.post(`${BASE_URL}/api/orders`, orderPayload, {
    headers: { 'Content-Type': 'application/json' },
    timeout: '500ms',
  });
  orderLatency.add(Date.now() - orderStart);

  const orderOk = check(orderResp, {
    'order accepted 200': (r) => r.status === 200,
    'order has id': (r) => JSON.parse(r.body).order_id !== undefined,
  });

  errorRate.add(!orderOk);
  sleep(0.1);    // 100ms pause between iterations per virtual user
}
```
This is the default function — k6 calls it in a loop for each virtual user. `__VU` is k6's built-in virtual user number (1, 2, 3...). Each VU has a unique `trader_id` to avoid interfering with each other's state.

```javascript
export function handleSummary(data) {
  console.log(`P99 latency: ${data.metrics.http_req_duration.values['p(99)'].toFixed(0)}ms`);
  console.log(`Error rate:  ${(data.metrics.http_req_failed.values.rate * 100).toFixed(3)}%`);

  const passed = data.metrics.http_req_duration.values['p(99)'] < 100
              && data.metrics.http_req_failed.values.rate < 0.001;

  console.log(`Result: ${passed ? '✓ PASSED' : '✗ FAILED'}`);
  return {};
}
```
`handleSummary` runs once at the end of the test. Prints the key metrics and a clear PASSED/FAILED indicator visible in the GitHub Actions log.

---

### `k8s/base/order-service-deployment.yaml` — Kubernetes Security Hardening

```yaml
securityContext:
  runAsNonRoot: true              # Kubernetes enforces: no root processes allowed
  runAsUser: 1000                 # Must match the UID in the Dockerfile (appuser)
  fsGroup: 1000
  seccompProfile:
    type: RuntimeDefault          # Kernel-level syscall filtering (blocks ~80 dangerous syscalls)
```
`runAsNonRoot: true` — if the container image tries to run as root, Kubernetes rejects the pod immediately. This is a defence-in-depth check even if the Dockerfile was misconfigured.

`seccompProfile: RuntimeDefault` — applies the container runtime's default seccomp (secure computing) profile. This restricts which Linux system calls the process can make. For example, it blocks `ptrace` (process tracing, used in some attacks) and `mount` (filesystem manipulation).

```yaml
containers:
  - name: order-service
    securityContext:
      allowPrivilegeEscalation: false   # Cannot use setuid/setgid to gain more privileges
      readOnlyRootFilesystem: true      # Cannot write to the container filesystem
      capabilities:
        drop: [ALL]                     # Drop every Linux capability (net_bind_service, etc.)
    volumeMounts:
      - name: tmp
        mountPath: /tmp                 # Only /tmp is writable (from an emptyDir volume)
volumes:
  - name: tmp
    emptyDir: {}                        # Temporary filesystem, wiped when pod is deleted
```
`readOnlyRootFilesystem: true` — the container's filesystem is read-only. If an attacker compromises the process and tries to write a backdoor, they cannot. The only writable location is `/tmp` which is mounted from an `emptyDir` volume — ephemeral, and wiped when the pod terminates.

`capabilities: drop: [ALL]` — removes every Linux capability. Without capabilities, the process cannot bind to ports below 1024, cannot change network settings, cannot modify kernel parameters — significantly reducing the blast radius of any compromise.

```yaml
strategy:
  type: RollingUpdate
  rollingUpdate:
    maxUnavailable: 0    # Never reduce below the requested replica count
    maxSurge: 1          # Can temporarily have one extra pod during deployment
```
`maxUnavailable: 0` — during deployment, Kubernetes first starts the new pod and waits for it to pass health checks before terminating the old pod. At no point does the service have fewer than `replicas` pods running. This is zero-downtime deployment.

```yaml
apiVersion: policy/v1
kind: PodDisruptionBudget
spec:
  minAvailable: 2
  selector:
    matchLabels:
      app: order-service
```
PodDisruptionBudget (PDB) — tells Kubernetes: when doing voluntary disruptions (node drain for upgrade, node pool scaling), ensure at least 2 order-service pods are always running. Without this, a node upgrade could temporarily kill all pods.

---

### `src/OrderService/main.py` — The Application Being Secured

```python
@app.get("/health")
async def health():
    return {"status": "healthy", "service": "order-service", "version": "1.0.0"}

@app.post("/api/orders")
async def create_order(request: OrderRequest):
    return {
        "order_id": str(uuid.uuid4()),
        "symbol": request.symbol,
        "status": "ACCEPTED",
        "created_at": datetime.utcnow().isoformat()
    }
```
The actual service is intentionally simple in this pipeline-demo version — the point of this project is the pipeline, not the service itself. The `/health` endpoint is what the Docker `HEALTHCHECK` and Kubernetes liveness/readiness probes call.

---

## 6. How to Run and View Output

### Run Locally (No Pipeline Needed)

#### Build and Start the Service

```powershell
docker build -t order-service:local src/OrderService/
docker run -d --name order-service -p 8081:8081 order-service:local
```

#### Run the Security Scan Locally

```powershell
# Scan the source code
trivy fs src/OrderService/ --severity CRITICAL,HIGH

# Scan the container image you just built
trivy image order-service:local --severity CRITICAL,HIGH
```

Example output when clean:
```
order-service:local (debian 12.5)
Total: 0 (CRITICAL: 0, HIGH: 0)

2026-06-22T10:23:45Z [INFO] No vulnerabilities found in the image
```

Example output when issue found:
```
CRITICAL: CVE-2021-44228 in log4j-core-2.14.1.jar
Package: log4j-core
Installed Version: 2.14.1
Fixed Version: 2.15.0
Severity: CRITICAL
```

#### Run the Load Test Locally

```powershell
# Service must be running on port 8081
k6 run --env BASE_URL=http://localhost:8081 load-tests/order-service.js
```

Example passing output:
```
✓ health status 200
✓ order accepted 200
✓ order has id

checks.........................: 100.00% ✓ 15420  ✗ 0
http_req_duration..............: avg=8ms  min=2ms  med=7ms  max=95ms  p(90)=12ms  p(99)=45ms
http_req_failed................: 0.00%

=== Load Test Summary ===
P99 latency: 45ms
Error rate:  0.000%
Requests:    5140

Result: ✓ PASSED

PASS ✓ thresholds on 3/3 metrics
```

Example failing output (would block deployment in pipeline):
```
P99 latency: 143ms
Error rate:  0.002%

Result: ✗ FAILED

FAIL ✗ p(99) of http_req_duration is not <100 ms (143ms)
```

### View the Full Pipeline in GitHub Actions

Go to: **https://github.com/milesbusiness/secure-trading-pipeline/actions**

Click on the latest workflow run. You will see:

```
✓ Stage 1: Trivy SAST          (30s)  — Source code clean
✓ Stage 1: Snyk Dependency     (45s)  — No critical CVEs
✓ Stage 2: Docker Build        (90s)  — Image built
✓ Stage 2: Trivy Image Scan    (60s)  — Container layers clean
✓ Stage 3: Cosign Sign + SBOM  (30s)  — Image signed
✓ Stage 4: k6 Load Test        (180s) — P99=45ms, errors=0%
✓ Stage 5: ArgoCD Deploy       (60s)  — Deployed to trading namespace
```

### Verify the Cosign Signature

After the pipeline runs, you can verify the signature was recorded in Rekor:

```bash
cosign verify \
  --certificate-identity-regexp="https://github.com/milesbusiness/secure-trading-pipeline" \
  --certificate-oidc-issuer="https://token.actions.githubusercontent.com" \
  ghcr.io/milesbusiness/secure-trading-pipeline/order-service:latest
```

Expected output:
```
Verification for ghcr.io/milesbusiness/secure-trading-pipeline/order-service:latest --
The following checks were performed on each of these signatures:
  - The cosign claims were validated
  - Existence of the claims in the transparency log was verified offline
  - The code-signing certificate claims were validated

[{"critical":{"identity":{"docker-reference":"ghcr.io/milesbusiness/..."},...}]
```

### Test the Kubernetes Security Context

After deploying to Kubernetes, verify the security settings are active:

```powershell
# Try to write to the read-only filesystem (should fail)
kubectl exec -n trading deploy/order-service -- touch /etc/test-file
# Error from server: ... read-only file system

# Verify running as non-root
kubectl exec -n trading deploy/order-service -- id
# uid=1000(appuser) gid=1000(appgroup) groups=1000(appgroup)

# Verify no capabilities
kubectl exec -n trading deploy/order-service -- cat /proc/1/status | grep Cap
# CapInh:	0000000000000000   (all zeroes = no capabilities)
# CapPrm:	0000000000000000
# CapEff:	0000000000000000
```

---

## Common Issues

| Problem | Cause | Fix |
|---------|-------|-----|
| `trivy: command not found` | Trivy not installed or not in PATH | `winget install AquaSecurity.Trivy` and restart terminal |
| k6 test fails with connection refused | Order service not running | Start with `docker run -d -p 8081:8081 order-service:local` |
| k6 P99 threshold fails | Service too slow (often debug build / container overhead) | Run the container with `--cpus=2` to give it more resources |
| `cosign verify` fails | Image not signed (no pipeline ran) | Trigger the GitHub Actions pipeline first |
| Docker build fails | Docker Desktop not running | Start Docker Desktop |
| `GHCR: 403 Forbidden` | Not authenticated to GitHub Container Registry | `docker login ghcr.io -u YOUR_GITHUB_USERNAME -p YOUR_GITHUB_PAT` |
