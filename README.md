# Secure Trading Pipeline

> End-to-end DevSecOps pipeline for trading microservices — Trivy, Snyk, Cosign image signing, ArgoCD GitOps, and k6 load testing.

[![Security](https://img.shields.io/badge/Security-Trivy_+_Snyk-red)](https://trivy.dev)
[![Cosign](https://img.shields.io/badge/Supply_Chain-Cosign_signed-blue)](https://docs.sigstore.dev/cosign/overview)
[![ArgoCD](https://img.shields.io/badge/GitOps-ArgoCD-EF7B4D)](https://argoproj.github.io/cd)
[![k6](https://img.shields.io/badge/Load_Test-k6-7D64FF)](https://k6.io)

---

## What It Does

A complete secure software supply chain for a regulated trading platform:

```
Code Push
    │
    ▼
GitHub Actions CI
    ├── 1. Trivy SAST + container scan (blocks on CRITICAL CVEs)
    ├── 2. Snyk dependency audit (blocks on HIGH severity)
    ├── 3. Docker build
    ├── 4. Cosign sign (keyless OIDC — provenance stored in Sigstore)
    ├── 5. Push to GHCR
    └── 6. k6 load test (P99 < 100ms, error rate < 0.1%)

ArgoCD (separate cluster)
    └── Polls main branch → applies to K8s
            └── Cosign verify (admission webhook blocks unsigned images)
```

---

## Security Controls

| Control | Tool | Threshold |
|---------|------|-----------|
| Container CVE scan | Trivy | Block on CRITICAL |
| Dependency audit | Snyk | Block on HIGH |
| SAST | Trivy filesystem scan | Block on CRITICAL |
| Image signing | Cosign (keyless) | Required for deployment |
| Admission control | Cosign + Connaisseur | Reject unsigned images |
| Load test gate | k6 | P99 < 100ms, errors < 0.1% |
| Secret scanning | GitHub secret scan | Block push |

---

## Why This Matters for Trading

Regulated trading platforms are a high-value target. A compromised image could:
- Manipulate order routing (market abuse, MAR violation)
- Exfiltrate position data (GDPR + MiFID II breach)
- Introduce latency (best execution violation, Art. 27)

This pipeline ensures every running image is:
1. Free of known critical vulnerabilities
2. Built from a known-good commit
3. Signed with verifiable provenance
4. Passed load test before merge

---

## Quick Start

```bash
# Fork this repo, then configure secrets:
# SNYK_TOKEN — from app.snyk.io
# COSIGN_PRIVATE_KEY / COSIGN_PUBLIC_KEY / COSIGN_PASSWORD
# ARGOCD_TOKEN / ARGOCD_URL

# Push to main — pipeline runs automatically
git push origin main
```

---

## k6 Load Test

Runs against the Order Service after each successful build:

```javascript
// load-tests/order-service.js
export const options = {
  thresholds: {
    http_req_duration: ['p(99)<100'],   // P99 < 100ms
    http_req_failed: ['rate<0.001'],    // < 0.1% errors
  },
};
```

---

## License

MIT
