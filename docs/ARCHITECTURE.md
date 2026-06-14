# Secure Trading Pipeline — Architecture

## Overview

A complete DevSecOps pipeline for regulated trading services. Every merge to `main` runs security scanning, builds a signed container image, gates on a load test, and deploys via ArgoCD.

---

## Pipeline Stages

```
git push → GitHub
        │
        ▼
┌───────────────────────────────────────────────────────────────────┐
│  Stage 1: SAST + Dependency Audit (parallel)                      │
│                                                                   │
│  Trivy (filesystem)                Snyk                           │
│    ├── Scans source code            ├── Audits requirements.txt   │
│    ├── Config files (IaC)           ├── Reports to GitHub Security│
│    ├── Severity: CRITICAL,HIGH      └── Threshold: HIGH           │
│    └── Output: SARIF → GitHub Security                            │
│                                                                   │
│  ✗ CRITICAL/HIGH found → pipeline fails, merge blocked           │
└───────────────────────────────────────────────────────────────────┘
        │ (clean)
        ▼
┌───────────────────────────────────────────────────────────────────┐
│  Stage 2: Build + Container Scan                                  │
│                                                                   │
│  Docker BuildKit (multi-stage, layer cache)                       │
│    └── Image: non-root user, read-only root fs, no capabilities  │
│                                                                   │
│  Trivy (container image)                                          │
│    ├── Scans final image layers                                   │
│    ├── OS packages + Python deps                                  │
│    └── Severity: CRITICAL → fail                                 │
│                                                                   │
│  ✓ Clean → push to GHCR                                          │
└───────────────────────────────────────────────────────────────────┘
        │
        ▼
┌───────────────────────────────────────────────────────────────────┐
│  Stage 3: Cosign Image Signing (keyless OIDC)                     │
│                                                                   │
│  cosign sign --yes (GitHub Actions OIDC token)                    │
│    ├── Signature stored in Rekor (public transparency log)        │
│    ├── Provenance: repo, commit SHA, workflow, actor              │
│    └── SBOM (CycloneDX) attached to image                        │
│                                                                   │
│  At deploy time: Connaisseur admission webhook                    │
│    └── Rejects any unsigned or unverifiable image                 │
└───────────────────────────────────────────────────────────────────┘
        │
        ▼
┌───────────────────────────────────────────────────────────────────┐
│  Stage 4: k6 Load Test Gate                                       │
│                                                                   │
│  Spins up order-service container locally                         │
│  Runs k6 with 4 stages (10→50→100→0 VUs over 2.5 min)           │
│                                                                   │
│  Thresholds (must ALL pass):                                      │
│    ├── P99 latency < 100ms                                        │
│    ├── P95 latency < 50ms                                         │
│    └── Error rate < 0.1%                                          │
│                                                                   │
│  ✗ Threshold breach → pipeline fails, no deploy                   │
└───────────────────────────────────────────────────────────────────┘
        │ (all gates passed)
        ▼
┌───────────────────────────────────────────────────────────────────┐
│  Stage 5: ArgoCD Deploy                                           │
│                                                                   │
│  POST /api/v1/applications/trading-platform/sync                  │
│    └── ArgoCD detects new image tag → rolling update              │
│          ├── maxUnavailable: 0 (zero-downtime)                   │
│          └── PodDisruptionBudget minAvailable: 2                 │
└───────────────────────────────────────────────────────────────────┘
```

---

## Why Each Security Layer

| Layer | What it catches | When it would have caught a real incident |
|-------|----------------|------------------------------------------|
| Trivy SAST | Hardcoded secrets, vulnerable IaC | Log4Shell in config templates |
| Snyk dependency | Known CVEs in packages | 2021 PyPI supply chain attacks |
| Cosign signing | Tampered image in registry | SolarWinds-style registry compromise |
| Trivy container | New CVEs in base image | Struts RCE in Docker base image |
| k6 load gate | Latency regression from code change | N+1 query introduced in order service |
| Connaisseur webhook | Unsigned image deployed | Image pulled from compromised mirror |

---

## Kubernetes Security Hardening

Every deployment manifest enforces:

```yaml
securityContext:
  runAsNonRoot: true              # No root in containers
  runAsUser: 1000
  readOnlyRootFilesystem: true    # Immutable container filesystem
  allowPrivilegeEscalation: false
  capabilities:
    drop: [ALL]                   # No Linux capabilities
  seccompProfile:
    type: RuntimeDefault          # Syscall filtering
```

---

## SBOM (Software Bill of Materials)

Each image has a CycloneDX SBOM attached via Cosign:

```bash
# Verify image signature and retrieve SBOM
cosign verify ghcr.io/milesbusiness/secure-trading-pipeline/order-service:latest \
  --rekor-url https://rekor.sigstore.dev

cosign download sbom ghcr.io/milesbusiness/secure-trading-pipeline/order-service:latest
```

This satisfies DORA Art. 9 (ICT risk management) and BAIT Section 11 (third-party software inventory) requirements.

---

## References

### Container Security
- [Trivy docs](https://aquasecurity.github.io/trivy/latest/)
- [Snyk docs — container scanning](https://docs.snyk.io/scan-using-snyk/snyk-container)
- [YouTube: Container security scanning with Trivy (Aqua Security, 20 min)](https://www.youtube.com/watch?v=bgYrhQ6rTXA)
- [YouTube: DevSecOps pipeline tutorial (TechWorld with Nana, 1h)](https://www.youtube.com/watch?v=v9MnxQOJxWI)

### Cosign & Supply Chain Security
- [Sigstore / Cosign docs](https://docs.sigstore.dev/cosign/overview/)
- [Rekor transparency log](https://docs.sigstore.dev/rekor/overview/)
- [SLSA framework — Supply chain levels for software artefacts](https://slsa.dev/)
- [YouTube: Sigstore — Keyless signing explained (CNCF, 30 min)](https://www.youtube.com/watch?v=xokM3KtUbSA)

### k6 Load Testing
- [k6 docs](https://k6.io/docs/)
- [k6 — thresholds reference](https://k6.io/docs/using-k6/thresholds/)
- [YouTube: k6 load testing tutorial (k6 official, 30 min)](https://www.youtube.com/watch?v=5OgQuVAR14I)

### GitHub Actions
- [GitHub Actions docs](https://docs.github.com/en/actions)
- [GitHub Actions — security hardening](https://docs.github.com/en/actions/security-guides/security-hardening-for-github-actions)
- [YouTube: GitHub Actions full tutorial (TechWorld with Nana, 2h)](https://www.youtube.com/watch?v=R8_veQiYBjI)

### Kubernetes Security
- [NSA/CISA Kubernetes Hardening Guide (PDF)](https://media.defense.gov/2022/Aug/29/2003066362/-1/-1/0/CTR_KUBERNETES_HARDENING_GUIDANCE_1.2_20220829.PDF)
- [CIS Kubernetes Benchmark](https://www.cisecurity.org/benchmark/kubernetes)
- [Kubernetes docs — Pod Security Standards](https://kubernetes.io/docs/concepts/security/pod-security-standards/)
