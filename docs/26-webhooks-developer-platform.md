# 26 — Webhooks & Developer Platform GA

**Phase:** 4 · **Blueprint epic:** I5 · **Completion status:** ⬜ Not started

## Objective
Ship outbound webhooks and graduate the Developer Platform from curated reference to GA: today the admin Developer console honestly notes webhooks don't exist, and api-management covers clients/keys only.

## Scope
- In: webhook endpoints/subscriptions/delivery in api-management-service; signing + retries + delivery log UI; OpenAPI publishing; API-key scope enforcement at the gateway.
- Out: inbound webhooks/triggers (workflow-service owns those), OAuth2 authorization-code for third parties (client-credentials only in v1), rate-plan monetization.

## Functional Requirements
1. Tenant developers (`apimanagement.client.update`) register webhook endpoints (HTTPS URL, secret auto-generated, event subscriptions from the contract catalog, active toggle).
2. Deliveries: JSON payload (standard envelope: event, occurredAt, tenantId, data), `X-AKechi-CRM-Signature` (HMAC-SHA256, timestamped to block replay), retries with exponential backoff (5 attempts over ~6h), auto-disable after sustained failure (with notification to the owner).
3. Delivery log per endpoint: status, attempts, response codes, payload preview, manual redeliver.
4. **API-key scopes become enforcement**: keys already carry scopes — gateway/guard maps scoped keys to a bounded permission set (scope → permission-key list), so a `crm:read`-scoped key cannot mutate anything.
5. OpenAPI specs (exporter exists in `docs/openapi`) published in the Developer console per service, versioned with releases; the API Explorer reads them instead of the hand-curated catalog.
6. **API lifecycle policy (blueprint §13):** routes marked deprecated emit `Deprecation`/`Sunset` headers at the gateway, are flagged in the published OpenAPI + Developer console, and follow a documented deprecation window.

## Technical Design
- api-management db: `webhook_endpoints`, `webhook_subscriptions`, `webhook_deliveries`; dispatcher consumes contract events (same transport as audit/notification consumers), fans out via BullMQ with per-endpoint serialization; payload snapshots stored with short retention (14d default).
- Signature: `t=<unix>,v1=hex(hmac(secret, t + '.' + body))`; verification snippet published in docs + SDK helper.
- Egress safety: block deliveries to private IP ranges/localhost (SSRF), enforce HTTPS, DNS re-resolution pinning per attempt.
- Key scopes: scope registry in `@rocketcrm/contracts` mapping scope → permission keys; gateway resolves API-key principals with that bounded set; the doc-02 guard then works unchanged.
- OpenAPI: CI step regenerates specs on release (releases-service records the version), stored via storage adapter, served to the console.

## Database Changes
api-management db: 3 webhook tables + retention job. Via doc 04.

## API Endpoints
Webhook endpoint CRUD + `POST /webhooks/:id/test` + `GET /webhooks/:id/deliveries` + `POST /deliveries/:id/redeliver` · `GET /api-management/openapi/:service` · scope registry read.

## Frontend Changes
Admin Developer console: Webhooks tab goes live (endpoint editor, subscription picker from the event catalog, secret reveal-once, delivery log with redeliver); API Explorer switches to published OpenAPI; SDK docs tab gains signature-verification snippet.

## Backend Changes
Dispatcher + retry worker + SSRF guard; gateway API-key scope resolution; event-catalog completeness (shared prerequisite with docs 24/25).

## Validation Rules
HTTPS-only URLs; subscription events must exist in the catalog; max 10 endpoints/tenant (license-tunable); secret shown once, stored hashed.

## Edge Cases
Endpoint consistently 2xx-but-slow (per-attempt 10s timeout counts as failure); event bursts (per-endpoint queue with coalescing option off by default — ordering guaranteed per entity id); tenant deletion purges endpoints + pending deliveries; replayed signature (timestamp tolerance 5m); payload containing data the key's scope couldn't read — **webhook payloads are subscription-scoped: only events whose module the endpoint's owning client may read can be subscribed**.

## Testing Checklist
- [ ] Signature generate/verify specs + replay rejection
- [ ] Retry/backoff/auto-disable specs; redeliver
- [ ] SSRF guard specs (private ranges, redirects, DNS rebinding)
- [ ] Scoped-key enforcement: `crm:read` key mutation → 403 (gateway sweep extension of doc 11)
- [ ] e2e: subscribe to `crm.lead.created`, create a lead, receive signed delivery at a test receiver

## Acceptance Criteria
A partner receives signed `deal.stage_changed` events with working retries and a self-serve delivery log; a leaked read-scoped API key cannot write; the API Explorer shows generated-from-code specs, not hand-maintained ones.

## Dependencies
Docs 02/03 (guards + principal model), 04, 05 (egress/network posture), 19 (spec storage). Event-catalog pass coordinates with 24/25.
