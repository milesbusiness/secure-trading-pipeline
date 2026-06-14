# Development Guide

## Prerequisites

- Docker
- k6 (load testing): `winget install k6` or https://k6.io/docs/get-started/installation
- Cosign: https://docs.sigstore.dev/cosign/installation
- Trivy: `winget install AquaSecurityOSS.Trivy`
- Snyk CLI: `npm install -g snyk` then `snyk auth`

## Local Setup

```bash
git clone https://github.com/milesbusiness/secure-trading-pipeline
cd secure-trading-pipeline
```

## Run Order Service Locally

```bash
cd src/OrderService
pip install -r requirements.txt
uvicorn main:app --port 8081 --reload

# Test
curl http://localhost:8081/health
curl -X POST http://localhost:8081/api/orders \
  -H "Content-Type: application/json" \
  -d '{"symbol":"EURUSD","side":"BUY","quantity":100000,"trader_id":"t1"}'
```

## Run Security Scans Locally

```bash
# Trivy SAST (filesystem)
trivy fs . --severity CRITICAL,HIGH

# Build image first
docker build -t order-service-local src/OrderService/

# Trivy container scan
trivy image order-service-local --severity CRITICAL

# Snyk dependency check
snyk test src/OrderService/requirements.txt
```

## Run Load Test Locally

```bash
# Start the service
docker run -d --name order-service -p 8081:8081 order-service-local

# Run k6 test
k6 run --env BASE_URL=http://localhost:8081 load-tests/order-service.js

# Stop container
docker rm -f order-service
```

## Configure GitHub Secrets

For the CI pipeline to work, add these to your repo secrets:

| Secret | Where to get it |
|--------|----------------|
| `SNYK_TOKEN` | https://app.snyk.io/account |
| `ARGOCD_TOKEN` | `argocd account generate-token` |
| `ARGOCD_URL` | Your ArgoCD server URL |

Cosign uses **keyless signing** (GitHub Actions OIDC) — no secret needed.

## Project Structure

```
secure-trading-pipeline/
├── .github/workflows/
│   └── ci.yml                    ← Full 5-stage pipeline
├── src/OrderService/
│   ├── main.py                   ← FastAPI order service
│   ├── requirements.txt
│   └── Dockerfile                ← Hardened (non-root, read-only fs)
├── k8s/base/
│   └── order-service-deployment.yaml  ← K8s manifests + PDB
├── load-tests/
│   └── order-service.js          ← k6 test (P99 < 100ms gate)
└── docs/
    ├── ARCHITECTURE.md
    └── DEVELOPMENT.md
```
