# AKechi CRM Documentation

Architecture, data model, runtime flows, API reference, and deployment for the
AKechi CRM platform.

| Document | What's inside |
| --- | --- |
| [MASTER_PROGRESS.md](./MASTER_PROGRESS.md) | **Start here** — implementation roadmap, phase/document status, blockers, change log. |
| [Enterprise_Blueprint.md](./Enterprise_Blueprint.md) | Full enterprise audit & transformation blueprint (2026-07-10): scores, gaps, RBAC matrix, roadmap. |
| `01-*.md` … `30-*.md` | Sequential implementation documents — one phase/feature each, executed strictly in order. `01`–`29` are the phase 0–5 breadth program (complete); `30`+ are the phase 6 module-depth passes. |
| [AUDIT_ACTION_PLAN.md](./AUDIT_ACTION_PLAN.md) | Historical tracker for the 2026-07-07 audit (items map into the numbered docs). |
| [architecture.md](./architecture.md) | C4 Context + Container diagrams, principles, request lifecycle, shared packages. |
| [data-model.md](./data-model.md) | ER diagrams per service (database-per-service), derived from the Prisma schemas. |
| [sequences.md](./sequences.md) | Sequence diagrams: login + MFA, silent token refresh, RBAC check, event-driven audit/notification. |
| [deployment.md](./deployment.md) | Local Docker, image publish, Terraform (Azure), AKS deploy (Kustomize/Helm), hardening, integration roadmap. |
| [openapi/](./openapi/) | Exported OpenAPI 3 specs for each service ([how they're generated](./openapi/README.md)). |

## Diagrams

All diagrams are authored in [Mermaid](https://mermaid.js.org) inside the
Markdown, so they render directly on GitHub and in most IDEs/Markdown viewers —
no image assets to keep in sync. Every diagram in this folder has been validated
against the Mermaid renderer.

## Regenerating the API specs

```bash
npm run build      # services must be compiled first
npm run openapi    # writes docs/openapi/<service>.json
```

See [openapi/README.md](./openapi/README.md) for how the offline generation
works (Nest preview mode — no database required).
