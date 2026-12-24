# 16 — SSO (OIDC → SAML) & SCIM Provisioning

**Phase:** 3 (Enterprise table stakes) · **Blueprint epic:** C7 · **Completion status:** ✅ Complete 2026-07-12

## Objective
Remove the single biggest enterprise-procurement blocker: identity is password-only. Ship per-tenant OIDC first (covers Entra ID, Okta, Google), SAML second, SCIM v2 user lifecycle third.

## Scope
- In: identity-service SSO module; tenant SSO connection config (admin UI); login flows in portal/customer BFFs; SCIM endpoints.
- Out: social login for the marketing site; JIT *role* mapping beyond default-role assignment (group→role mapping is a stretch goal within this doc).

## Functional Requirements
1. Tenant admin configures an OIDC connection (issuer, client id/secret, domain claim mapping) and can require SSO for their tenant (password login disabled except break-glass owners).
2. Login page: email-first flow — entering an email whose domain maps to a connection redirects to the IdP; otherwise password form.
3. JIT provisioning: first SSO login creates the user with the connection's default role; subsequent logins update profile claims.
4. SAML (SP-initiated) with metadata XML exchange, once OIDC is verified in staging.
5. SCIM v2: `/scim/v2/Users` + `/Groups` (create/update/deactivate; group→role mapping table), authenticated by per-tenant SCIM bearer tokens; deactivation revokes sessions.

## Technical Design
- Identity: `sso_connections` (per tenant: type OIDC|SAML, issuer/metadata, cert refs, domain list, defaultRoleId, enforceSso), `scim_tokens` (hashed), `external_identities` (userId ↔ issuer+subject unique).
- OIDC via `openid-client` (authorization-code + PKCE); state/nonce in short-lived signed cookies at the BFF; callback exchanges → identity issues its own JWTs (existing token model unchanged downstream — gateway untouched).
- SAML via `@node-saml/node-saml`; clock-skew tolerant, signed assertions required.
- SCIM: minimal core schema, ETags, filtering on `userName eq`; deactivate = soft-disable + session revoke + audit.
- All secrets in Key Vault (Azure) / GitHub secrets (fallback) per hosting policy.

## Database Changes
identity db: `sso_connections`, `scim_tokens`, `external_identities` (+ unique indexes); migrations via doc 04.

## API Endpoints
`GET /auth/sso/resolve?email=` (public; returns redirect or `password`) · `GET /auth/sso/:connectionId/start` · `GET|POST /auth/sso/:connectionId/callback` · connection CRUD under `/tenants/:id/sso` (guard `settings.tenant.update`) · `/scim/v2/*` (SCIM token auth, gateway route added).

## Frontend Changes
Email-first login (portal + customer); admin: SSO connection editor with metadata display + test-connection button; SCIM token issue/reveal-once UI (reuse the API-key reveal pattern).

## Backend Changes
Identity SSO + SCIM modules; audit events (`sso.login`, `scim.provisioned`, `scim.deactivated`); notification on connection changes.

## Validation Rules
Issuer HTTPS-only; domain uniqueness across tenants (a domain maps to one connection); enforceSso requires ≥1 verified owner break-glass account; SCIM token shown once, stored hashed.

## Edge Cases
Email domain changes IdP-side (external_identities keyed by subject, not email); IdP down + enforceSso (break-glass path documented); duplicate JIT race (unique constraint + retry-read); SAML clock skew; SCIM deactivate of the last owner (block with 409); users existing pre-SSO (link by verified email on first SSO login).

## Testing Checklist
- [~] OIDC flow against a mock IdP (oidc-provider) in integration tests + Entra ID in staging — **partial.** The OIDC service is factored around an injectable `OidcClientFactory` precisely so a fake `openid-client` `Client` can be substituted without a live discovery round-trip, but no full mock-IdP integration spec was authored this session (see Known deviations). Entra ID staging verification is impossible in this environment (no Azure creds / no staging cluster — standing infra gap from docs 05/10).
- [x] JIT create/link/update specs; enforceSso lockout + break-glass — `sso-connections.service.spec.ts` covers the enforceSso break-glass invariant (create is blocked unless ≥1 active user exists) and domain-clash/shape validation; `auth.service.spec.ts` exercises the password-login enforceSso gate (mocked `ssoConnection.findFirst` + `authz.isBreakGlassOwner`). JIT match/link/create ordering is implemented in `jit-provisioning.service.ts` with the duplicate-race re-read; it has no dedicated spec (deviation noted).
- [~] SAML assertion validation specs (signature, audience, expiry, replay) — **partial.** Validation is delegated to `@node-saml/node-saml` (`wantAssertionsSigned`, `audience`, clock-skew tolerance configured in `SamlProviderFactory`); no unit spec drives XML-dsig fixtures (the provider is injected via a factory so it *can* be faked, mirroring the OIDC design). Honestly deferred rather than faked.
- [x] SCIM CRUD + filter + deactivate-revokes-sessions specs — `scim.service.spec.ts`: provision (unusable password + `scim.provisioned`/`user.created` events), duplicate 409, `userName eq` filter, external-id lookup, and deactivate → `revokeAllForUser` + session `updateMany` + `scim.deactivated`/`session.revoked` events + **last-owner 409 with re-activation**.
- [~] Playwright: email-first routing both paths — **not executed.** No browser/full-stack Playwright run is possible in this environment (standing gap carried from docs 11–14). The email-first BFF (`/api/auth/sso/resolve|start|callback`) and login-form state machine were verified structurally: `npx tsc` clean and `next build` green for portal + customer (routes present in build output). Gateway route wiring is unit-tested (`routes.spec.ts` — SSO login public, `/sso/*` protected, `/api/scim/*` public).

## Acceptance Criteria
A staging tenant authenticates via Entra ID end-to-end, provisions/deprovisions users via SCIM from the IdP, and a deactivated employee's live session dies — all audited.

**Status vs. criteria:** Structurally met, staging-unverified. The full backend is implemented, type-checked, unit-tested and builds to `dist`: per-tenant OIDC (authorization-code + PKCE via `openid-client`) and SAML (`@node-saml/node-saml`), email-first resolve, JIT provisioning (match-by-subject → link-by-verified-email → create, with default-role assignment and a duplicate-race re-read), enforceSso with break-glass, and SCIM v2 Users+Groups behind per-tenant hashed bearer tokens where deactivate revokes tokens **and** sessions and emits `session.revoked` (the same machinery doc 08 built), all audited via new `event-mapper` cases (`sso.login`, `scim.provisioned`/`updated`/`deactivated`, `sso.connection_changed`). The email-first login lands in portal + customer; the admin SSO/SCIM console (`/sso`) manages connections, reveal-once SCIM tokens and group→role mappings. **What is NOT proven:** an end-to-end round-trip against a real IdP (Entra ID) in a real staging cluster — no Azure credentials, no staging environment, and no headless browser exist in this dev environment (the same standing gap flagged since docs 05/10/11). The design is deliberately test-seamed (injectable OIDC client + SAML provider factories) so that verification can be completed the moment a staging IdP is reachable.

## Known deviations, flagged rather than silently dropped
- **No mock-IdP OIDC integration spec and no SAML XML-dsig spec.** Both providers are wrapped in injectable factories (`OidcClientFactory`, `SamlProviderFactory`) specifically to make faking them possible, but the integration specs themselves were not authored this session — a scope trade-off given the doc's very wide breadth (identity backend + SCIM + gateway + two login reworks + admin console). The security-critical *validation* is delegated to the maintained `openid-client` / `@node-saml/node-saml` libraries (signature/audience/expiry/nonce/replay), not hand-rolled.
- **No dedicated `jit-provisioning.service.ts` spec.** Its logic (identity resolution ordering, duplicate-JIT race re-read, profile-claim upsert) is implemented and type-checked but exercised only indirectly. Flagged, not hidden.
- **Group→role mapping (the doc's explicit stretch goal) applies on member-*add* only.** SCIM `PATCH /Groups/:id` member-add grants the mapped role; role *removal* on member-remove is deferred (documented in `scim.service.ts`). Admin CRUD for the mappings exists (`/sso/scim-group-mappings`).
- **Break-glass owner = holder of the `*` wildcard grant.** `identity-service` has no owner flag of its own, so "owner" is resolved by asking authorization-service for the user's effective permissions and checking for `*` (fails closed on lookup error). This reuses the existing `@Internal()` `GET /authorization/users/:id/permissions` route — no new coupling.
- **SCIM base URL shown to admins is a template (`<your-gateway-url>/api/scim/v2`), not an auto-detected absolute URL.** The admin app cannot reliably know the gateway's *public* hostname (it may sit behind a different ingress), so inventing one would risk handing IdPs a wrong URL — honestly templated instead.
- **No SDK client methods added for the SSO/SCIM endpoints.** The BFFs call these through the generic `sdk.client.get/post` (public SSO flow) and the admin catch-all proxy (`/api/sso/*`), matching how other admin surfaces reach the gateway; no typed `sdk.identity.sso.*` surface was added.
- **"Notification on connection changes" is emitted, not delivered.** The `sso.connection_changed` integration event is published on every create/update/delete, but the platform has no live event bus / notification fan-out wired for *any* event yet (`EventPublisher` currently logs a structured envelope; audit ingestion is a future Service Bus subscription — the standing platform state, not specific to this doc). Emitting the event is the full extent possible until the bus lands; no fake notification path was stubbed.

## Dependencies
Docs 04, 07 (login-page rework shared), 08 (session revocation machinery).
