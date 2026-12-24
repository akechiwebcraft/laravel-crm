# AKechi CRM — Deployment Guide

How to run AKechi CRM locally and deploy it to **Azure Kubernetes Service (AKS)**.
The infrastructure artifacts live under [`infrastructure/`](../infrastructure)
([infrastructure/README.md](../infrastructure/README.md) has the command
reference); this guide is the end-to-end narrative and the AKS specifics.

> Tooling note: `docker`, `kubectl`, `helm`, `terraform`, and Azure are not run
> in the build sandbox, so these artifacts are **authored and statically
> validated, not applied**. Commands below are how you run them for real.

---

## Environments at a glance

| Environment | What runs | How |
| --- | --- | --- |
| **Local (lightweight)** | Postgres + Redis only; services via `npm run <svc>:dev` | `docker compose up -d` |
| **Local (full stack)** | All services + gateway + portal/admin/customer/marketing in containers | `docker compose -f docker-compose.full.yml up --build` |
| **Azure (AKS)** | Full platform on managed Postgres + Redis + Key Vault | Terraform → ACR images → Helm/Kustomize |

---

## 1. Build & publish images

CI builds one image per workload and pushes to **Azure Container Registry**.

```bash
# Locally, build a single image (from repo root):
docker build -f apps/admin/Dockerfile -t rocketcrm/admin .

# Or let CI do all of them on a version tag:
git tag v0.1.0 && git push --tags    # → .github/workflows/build-images.yml
```

The image matrix covers `gateway`, every service, and the frontends
(`portal`, `admin`, `customer`, `marketing`). `apps/web` — the legacy admin
console — was deprecated and deleted in doc 15; `admin` is the one admin
console now.

---

## 2. Provision Azure infrastructure (Terraform)

```bash
cd infrastructure/terraform
cp terraform.tfvars.example terraform.tfvars   # set postgres_admin_password, etc.
terraform init
terraform apply
```

Provisions: resource group, Log Analytics + Application Insights, ACR (admin
disabled), **AKS** (system-assigned identity, OMS agent, `AcrPull` role),
**PostgreSQL Flexible Server** with one database per service, **Redis**, and
**Key Vault** (RBAC; AKS granted *Key Vault Secrets User*).

Key outputs: `acr_login_server`, `aks_cluster_name`, `postgres_fqdn`,
`redis_hostname`, `key_vault_uri`.

---

## 3. Deploy to AKS

```bash
az aks get-credentials -g rocketcrm-rg -n rocketcrm-aks
kubectl create namespace rocketcrm
```

Provide secrets (`rocketcrm-secrets`) — in production via the **Azure Key Vault
Secrets Store CSI driver**, not a plain `Secret`:

```bash
# Dev shortcut (NOT for prod): edit then apply the template
kubectl -n rocketcrm apply -f infrastructure/kubernetes/base/secret.example.yaml
```

Then choose one of:

```bash
# Option A — raw manifests (Kustomize)
kubectl apply -k infrastructure/kubernetes/base

# Option B — Helm (recommended; one chart templates all workloads)
helm upgrade --install rocketcrm infrastructure/kubernetes/helm/rocketcrm \
  --namespace rocketcrm --create-namespace \
  --set global.imageRegistry=<acr_login_server>/rocketcrm \
  --set global.imageTag=v0.1.0
```

### Ingress topology

```mermaid
flowchart LR
    user([Admin browser]) -->|app.rocketcrm.example.com| ing[Ingress]
    client([API client]) -->|api.rocketcrm.example.com| ing
    ing -->|/| admin[admin :3200]
    ing -->|/| gw[gateway :8080]
    admin -->|BFF proxy, in-cluster| gw
    gw --> id[identity :3001]
    gw --> tn[tenant :3002]
    gw --> az[authorization :3003]
    gw --> au[audit :3004]
    gw --> nf[notification :3005]
    id --- idDb[(identity db)]
    tn --- tnDb[(tenant db)]
    az --- azDb[(authorization db)]
    au --- auDb[(audit db)]
    nf --- nfDb[(notification db)]
    nf --- redis[(Redis)]
```

Two hosts are exposed: **`app.*` → admin** (what admin users open) and **`api.*` →
gateway** (direct/programmatic API). The admin app is a BFF and proxies to the
gateway in-cluster; the services stay ClusterIP-only.

---

## 4. Database migrations

The containers currently run `prisma db push` on startup to sync each schema —
**no migration files are committed yet**. Before production, generate real
migrations per service and switch the startup command to `prisma migrate deploy`:

```bash
# per service, against a dev database
npx prisma migrate dev --name init --schema services/<svc>/prisma/schema.prisma
```

Then update `docker-compose.full.yml` and the Helm/Kustomize start command from
`prisma db push` to `prisma migrate deploy`.

---

## 5. Production hardening checklist

- [ ] Replace the plain `Secret` with the **Azure Key Vault Secrets Store CSI** driver.
- [ ] Postgres/Redis over **private endpoints / VNet integration** (drop public firewall rules).
- [ ] Front the ingress with **Azure Front Door + WAF**; add **APIM** if needed.
- [ ] Generate Prisma **migrations**; switch to `prisma migrate deploy`.
- [ ] Add **HPA**, **PodDisruptionBudgets**, and per-service **NetworkPolicies**.
- [ ] Ship logs/metrics/traces to **Application Insights** (OMS agent is enabled).

---

## 6. Integration roadmap (not yet wired)

These are designed-for but not yet implemented; they are the natural next steps:

| Concern | Today | Production target |
| --- | --- | --- |
| Domain events | In-process publisher | **Azure Service Bus** topics/subscriptions |
| Service-to-service | HTTP via gateway | **gRPC** for internal calls |
| Email | Provider abstraction (sync/log) | Real **SMTP** / transactional email provider |
| Secrets | K8s Secret / env | **Key Vault CSI** |
| Schema | `prisma db push` | Versioned **migrations** |
