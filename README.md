# Secure Trading Pipeline

> **End-to-end DevSecOps pipeline for regulated trading services — security scanning, signed container images, performance gate, and automated deployment. Nothing reaches production unless it passes every gate.**

[![Security](https://img.shields.io/badge/Security-Trivy_+_Snyk-red)](https://trivy.dev)
[![Signing](https://img.shields.io/badge/Signing-Cosign_Keyless-blue)](https://docs.sigstore.dev)
[![Load Test](https://img.shields.io/badge/Load_Test-k6_P99<100ms-green)](https://k6.io)
[![GitOps](https://img.shields.io/badge/GitOps-ArgoCD-EF7B4D)](https://argoproj.github.io)
[![License](https://img.shields.io/badge/License-MIT-green)](LICENSE)

---

## The Problem

Software supply chain attacks on financial institutions have increased dramatically. In 2020, SolarWinds demonstrated that attackers could compromise software at the build stage — inserting malicious code that bypassed all production security controls because it arrived as a trusted, signed update.

For trading platforms, the stakes are particularly high:

**Vulnerable dependencies** — A single unpatched library with a known CVE can expose the entire platform. The 2021 Log4Shell vulnerability affected thousands of Java-based financial applications within hours of disclosure.

**Unverified container images** — Without cryptographic signing, there is no way to prove that the container running in production is the same one that passed security review. A compromised container registry can silently substitute malicious images.

**Performance regressions** — A code change that degrades order processing latency from 50ms to 150ms is a production incident. Without a performance gate in the pipeline, this regression reaches live trading.

**Manual deployment risk** — Manual `kubectl apply` commands bypass review, introduce human error, and leave no audit trail. In a regulated environment, every production change must be traceable.

## The Solution

A five-stage pipeline that treats every code change as untrusted until it has passed security scanning, container hardening verification, cryptographic signing, performance testing, and GitOps-controlled deployment.

**Nothing reaches production unless every gate passes.**

---

## The Five Pipeline Stages

### Stage 1: Security Scanning (Parallel)

Two scanners run simultaneously on every push to `main`:

**Trivy SAST (Source Composition Analysis)**
Scans all source code files, Dockerfile configurations, and Infrastructure-as-Code templates for:
- Embedded secrets (API keys, passwords, connection strings)
- Misconfigured security settings in IaC
- Known vulnerable patterns in code
- Severity threshold: CRITICAL or HIGH → pipeline fails, merge blocked

**Snyk Dependency Audit**
Scans `requirements.txt` (Python) and package manifests against the National Vulnerability Database and Snyk's proprietary vulnerability intelligence:
- Identifies packages with known CVEs
- Reports to GitHub Security tab for tracking
- Threshold: HIGH severity → pipeline fails

Both results appear as annotations in the GitHub Pull Request before merge.

### Stage 2: Build and Container Scan

**Docker BuildKit multi-stage build:**
- Stage 1: Install dependencies in a builder image
- Stage 2: Copy only the compiled artefact into a minimal runtime image
- Result: Final image contains no build tools, no package managers, no shells — attack surface is minimal

**Container hardening (enforced in Dockerfile and Kubernetes manifest):**
- Non-root user (UID 1000) — process cannot escalate privileges
- Read-only root filesystem — no file writes inside the container
- All Linux capabilities dropped — no raw sockets, no device access
- seccomp RuntimeDefault — syscall filtering at the kernel level

**Trivy container image scan:**
- Scans every layer of the final image
- Catches OS package vulnerabilities (even if source code is clean)
- CRITICAL severity → build fails, image is not pushed

Only after a clean container scan does the image get pushed to GitHub Container Registry (GHCR).

### Stage 3: Cosign Keyless Image Signing

**The problem this solves:** Without signing, any image with the right name could be deployed. A compromised registry, a misconfigured pull policy, or a name collision could result in an unverified image running in production.

**How Cosign keyless signing works:**
1. GitHub Actions generates a short-lived OIDC token proving this build ran in this specific workflow
2. Cosign presents the token to Fulcio (a certificate authority) which issues a signing certificate
3. The image is signed using this certificate — the signature proves: exact repository, exact commit SHA, exact workflow that built this image
4. The signature is recorded in Rekor (a public transparency log) — tamper-evident and independently verifiable

**Software Bill of Materials (SBOM):**
A CycloneDX SBOM listing every software component in the image (name, version, licence, known vulnerabilities) is generated and attached to the image signature.

This satisfies:
- DORA Art. 9: ICT risk management — complete software inventory
- BAIT Section 11: Third-party software controls — every dependency is documented

**At deployment time:** A Connaisseur admission webhook checks every image before it runs in Kubernetes. Unsigned images or images that fail signature verification are rejected.

### Stage 4: k6 Load Test Gate

Before any code reaches production, it must prove it performs under load:

**Load profile:**
```
Stage 1:  0 → 10 virtual users over 30 seconds   (ramp-up)
Stage 2: 10 → 50 virtual users over 60 seconds   (moderate load)
Stage 3: 50 → 100 virtual users over 60 seconds  (peak load)
Stage 4: 100 → 0 virtual users over 30 seconds   (ramp-down)
Total: ~3 minutes
```

**Thresholds (ALL must pass — any failure aborts the pipeline):**
- P99 response time < 100ms (99th percentile under 100 simultaneous users)
- P95 response time < 50ms
- Error rate < 0.1% (fewer than 1 request in 1,000 must fail)

**Why 100ms:** MiFID II Article 17 requires investment firms to have systems that are capable of responding to extreme market conditions. A system that cannot maintain 100ms P99 under load cannot claim to meet this requirement.

If any threshold is breached, the pipeline fails here. The code does not deploy.

### Stage 5: ArgoCD GitOps Deployment

ArgoCD continuously reconciles the actual state of the Kubernetes cluster with the desired state defined in Git.

**Deployment flow:**
1. Stages 1–4 pass
2. Pipeline updates the image tag in `helm/values.yaml` and commits to Git
3. ArgoCD detects the change (polls every 3 minutes, or webhook-triggered)
4. ArgoCD performs a rolling update: new pods start, health checks pass, old pods terminate
5. `maxUnavailable: 0` — at no point does the service have zero running replicas

**Self-healing:** If someone manually changes something in the cluster (accidental `kubectl edit`), ArgoCD detects the drift and reverts to the Git-defined state within 3 minutes.

**Automatic retry:** If deployment fails (pod crash, image pull error), ArgoCD retries up to 5 times with exponential backoff before alerting.

---

## Pipeline Visualisation

```
git push → main
    │
    ▼
Stage 1: Security Scanning ─────────────────────────────┐
    ├── Trivy SAST                                       │ Parallel
    └── Snyk dependency audit ──────────────────────────┘
    │
    │  ✗ CRITICAL/HIGH found → pipeline fails, PR blocked
    ▼ (clean)
Stage 2: Build + Container Scan
    ├── Docker BuildKit (multi-stage, minimal image)
    └── Trivy image scan (OS layers + packages)
    │
    │  ✗ CRITICAL in image → fails, image not pushed
    ▼ (clean image pushed to GHCR)
Stage 3: Cosign Keyless Signing
    ├── OIDC token from GitHub Actions
    ├── Fulcio certificate (repo + commit + workflow)
    ├── Rekor transparency log entry
    └── CycloneDX SBOM attached
    │
    ▼
Stage 4: k6 Load Test Gate
    ├── 100 virtual users, 3 minutes
    ├── P99 < 100ms
    ├── P95 < 50ms
    └── Error rate < 0.1%
    │
    │  ✗ Threshold breach → pipeline fails, no deploy
    ▼ (all thresholds met)
Stage 5: ArgoCD Deployment
    ├── Update image tag in Git
    ├── ArgoCD detects change
    ├── Rolling update (zero downtime)
    └── Self-heal if drift detected
```

---

## Kubernetes Security Hardening

Every pod in this platform runs with the following security context:

```yaml
securityContext:
  runAsNonRoot: true              # No root processes
  runAsUser: 1000                 # Non-privileged UID
  readOnlyRootFilesystem: true    # No writes inside container
  allowPrivilegeEscalation: false # Cannot gain more privileges
  capabilities:
    drop: [ALL]                   # No Linux capabilities
  seccompProfile:
    type: RuntimeDefault          # Kernel-level syscall filtering
```

PodDisruptionBudget (`minAvailable: 2`) ensures the service is never fully offline during node upgrades or rolling deployments.

---

## Why Each Security Layer Matters

| Layer | Real-World Incident It Would Have Prevented |
|-------|---------------------------------------------|
| Trivy SAST | Log4Shell: vulnerable library in a config template would have blocked the build |
| Snyk dependency | 2021 PyPI malicious packages: flagged before installation |
| Container scan | Struts RCE: vulnerable OS package in Docker base image caught before push |
| Cosign signing | SolarWinds: tampered build artefact rejected at registry pull |
| k6 load gate | N+1 database query regression: latency spike detected before production |
| Connaisseur webhook | Compromised image from mirror registry: rejected at admission |

---

## Technology Stack

| Component | Technology | Purpose |
|-----------|-----------|---------|
| SAST | Trivy (Aqua Security) | Source + IaC vulnerability scanning |
| Dependency audit | Snyk | Package CVE detection, licence compliance |
| Container build | Docker BuildKit | Multi-stage hardened image construction |
| Image signing | Cosign (Sigstore) | Keyless cryptographic image verification |
| Transparency log | Rekor (Sigstore) | Tamper-evident signature audit trail |
| SBOM | CycloneDX | Software component inventory |
| Load testing | k6 (Grafana) | Performance gate with statistical thresholds |
| GitOps | ArgoCD | Automated, self-healing Kubernetes deployment |
| CI/CD | GitHub Actions | Pipeline orchestration |
| Runtime security | Connaisseur | Kubernetes admission webhook for image verification |

---

## Getting Started

### Run Security Scans Locally
```bash
# Trivy source scan
trivy fs . --severity CRITICAL,HIGH

# Build and scan container
docker build -t order-service-local src/OrderService/
trivy image order-service-local --severity CRITICAL

# Snyk dependency check
snyk test src/OrderService/requirements.txt
```

### Run Load Test Locally
```bash
# Start the service
docker run -d --name order-service -p 8081:8081 order-service-local

# Run k6 load test
k6 run --env BASE_URL=http://localhost:8081 load-tests/order-service.js
```

### Trigger the Full Pipeline
Push to `main` — the pipeline runs automatically via GitHub Actions. View progress at:
`https://github.com/milesbusiness/secure-trading-pipeline/actions`

---

## Business Value

| Risk | Without This Pipeline | With This Pipeline |
|------|-----------------------|--------------------|
| Vulnerable dependency in production | High (discovered in audit/incident) | Blocked at Stage 1 |
| Performance regression in production | Discovered by traders/clients | Blocked at Stage 4 |
| Unverified container in production | No detection mechanism | Blocked by Connaisseur |
| Manual deployment error | Possible | Eliminated (GitOps only) |
| Software inventory for DORA Art. 9 | Manual, incomplete | Automated SBOM per image |
| Audit trail for all deployments | Partial (manual records) | Complete (Git + Rekor) |

---

## Documentation

| Document | Description |
|----------|-------------|
| [Executive Summary](docs/EXECUTIVE_SUMMARY.md) | Business case, risk reduction, compliance value |
| [Architecture Guide](docs/ARCHITECTURE.md) | Each stage in detail, signing model, security layers |
| [Development Guide](docs/DEVELOPMENT.md) | Local scanning, load testing, pipeline configuration |

---

## About

Built to demonstrate end-to-end DevSecOps for regulated trading services, targeting Principal Architect, Security Architect, and Platform Engineering Lead roles at European financial institutions.

**Author:** Dilip Kumar Jena | **Pipeline:** GitHub Actions | **Regulation:** DORA Art. 9, BAIT Section 11
