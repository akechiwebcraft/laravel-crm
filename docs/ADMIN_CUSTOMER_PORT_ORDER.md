# Porting apps/admin and apps/customer onto apps/web

Written for whoever picks this up next, not necessarily the person who wrote
apps/web. It assumes you have read the "Production deployment" section of
CLAUDE.md and nothing else.

Status at time of writing (2026-10-07): **not started.** apps/web contains ported
equivalents of apps/marketing and part of apps/portal. apps/admin and
apps/customer still call the gateway and are not deployed anywhere.

## What this actually is

The two apps are 72 pages and 142 components between them:

| app | pages | components |
|---|---|---|
| apps/admin | 55 | 117 |
| apps/customer | 17 | 25 |

They reach the backend through 19 SDK namespaces. **Six already have a ported
equivalent** under `apps/web/src/server/`:

| SDK namespace | ported? | where |
|---|---|---|
| `audit` | yes | `server/audit` |
| `rbac` | yes | `server/authorization` |
| `crm` | yes | `server/crm` |
| `notification` | yes | `server/notifications` |
| `project` | yes | `server/project` |
| `tenant` | yes | `server/tenant` |
| `identity` | partial | `app/api/auth/*` covers login/session/refresh/logout; MFA and SSO are not ported |
| `billing` | no | |
| `apiManagement` | no | |
| `assistant` | no | |
| `health` | no | |
| `help` | no | |
| `knowledgeBase` | no | |
| `ops` | no | |
| `platform` | no | |
| `releases` | no | |
| `search` | no | |
| `workflow` | no | |

(`client` is the SDK's own base, not a service.)

## Three findings that change the shape of the job

**1. The schema is not the work.** The consolidated `@rocketcrm/db` schema has
253 models and already carries tables for every unported domain on that list:
`Invoice`/`Subscription`/`Plan`/`Payment`/`CreditNote`, `ApiClient`/`ApiKey`/
`ApiToken`, `HelpTicket` plus four companions, `KbCategory`/`KbArticle`,
`Release`/`ReleaseItem`, `FeatureFlag`, `SearchDocument`/`SearchEntityType`/
`Synonym`, and the workflow and assistant tables. The port is server modules and
route handlers against tables that already exist. It is not a migration
programme.

**2. The catch-all is bounded after all.** `apps/admin/src/app/api/[...path]/route.ts`
forwards anything unmatched to the gateway, which makes the backend surface look
open-ended. It is not, because Next matches the explicit handlers first. Grepping
every client-side `/api/...` string in both apps gives 15 distinct paths in admin
and 7 in customer, and most are already served by explicit routes. What genuinely
falls through to the catch-all is this, and only this:

```
admin     /api/assistant/settings/:id
          /api/auth/mfa/(setup|confirm|disable)
          /api/help/tickets/bulk
          /api/platform/feature-flags/:id/toggle
          /api/search/config/entity-types
          /api/search/config/synonyms[/:id]
          /api/search/index/status/refresh

customer  /api/auth/mfa/(setup|confirm|disable)
          /api/auth/sso/start, /api/auth/sso/callback
          /api/billing/invoices/:id/checkout
          /api/notifications/preferences
```

Twelve endpoints. Treat the catch-all as a checklist, not a hole: when the last
of these has a real handler, delete the route rather than porting `forwardRequest`.

**3. There is one chokepoint, and it is a gift.** `apps/admin/src/lib/admin-data.ts`
is 513 lines, 59 exported functions, and touches 15 of the 18 namespaces. Almost
every admin page gets its data through it. Only `lib/flags-data.ts`,
`lib/security-data.ts`, `lib/notification-data.ts`, `i18n/request.ts` and the
compliance/auth route handlers call the SDK directly. So you can port this
function by function, with each one lighting up a known set of pages, instead of
porting pages and discovering their dependencies as you go.

## The ordering

Each phase is shippable on its own and leaves the app in a state where every
rendered screen is backed by real data.

**The rule that matters more than the order: do not ship a screen whose data
layer is stubbed.** A page that renders a plausible empty state because its query
silently returned `[]` is worse than a page that is not there. It is the exact
failure mode the consolidation pass just finished removing, and it survives
review because it looks fine.

### Phase 0 - make the seam, port nothing (~2-3 days)

- Stand up `apps/web/src/app/(admin)` and `(customer)` route groups behind the
  existing RBAC guard, with the shell, nav and 403 page only.
- Port `lib/admin-data.ts` as `server/admin/data.ts` with all 59 functions
  present and **throwing `NotImplemented`**, not returning `[]`. The throw is the
  point: it turns an unported dependency into a loud failure in dev, and it is
  what stops phase N from quietly shipping phase N+1's empty states.
- Decide the `getSdk()` replacement shape once, here. Everything downstream
  copies it.

### Phase 1 - customer app, whole (~1 week)

Do customer first even though admin is the bigger prize. It is 17 pages and 25
components against 7 namespaces, five of which are ported or partly ported, and
it exercises the Phase 0 seam end to end on something small enough to throw away
if the seam turns out wrong.

Needs: `identity` (MFA + SSO), `billing` (invoice read + checkout),
`knowledgeBase`, `help` (ticket create/read/comment), plus the ported `project`
and `tenant`.

Order within the phase: dashboard, profile, projects, invoices, knowledge-base,
support. Auth flows (`forgot-password`, `reset-password`, SSO) last, because they
are the only part that can lock a real user out.

### Phase 2 - admin, the six already-ported namespaces (~1-1.5 weeks)

Pages whose entire data dependency is already live: `audit-logs`, `system-logs`,
`roles`, `permissions`, `user-access`, `access-requests`, `tenants`,
`organizations`, `notifications`, `notification-templates`, `dashboard`,
`profile`.

This is the largest batch of pages per unit of backend work in the programme. It
also re-validates `server/audit`, `server/authorization` and `server/tenant`
against a second consumer, which is where their gaps will show.

### Phase 3 - billing (~1.5 weeks)

`subscriptions`, `invoices`, `plans`, `payments`, `credit-notes`, `licenses`.
One namespace, six pages, tables all present. Money code: port the read paths
first and keep every mutation behind a permission gate until the numbers have
been reconciled against the old service running on the same database.

### Phase 4 - platform operations (~2 weeks)

`platform` (feature flags), `health`, `ops`, `releases`, `monitoring`,
`system-health`, `jobs`, `queues`, `backups`, `storage`, `regions`.

Grouped because they share a shape, mostly read-only operational views over
tables and counters, and because several are the admin screens you want working
before the remaining phases give you more to operate.

### Phase 5 - content and support (~1.5 weeks)

The admin sides of `knowledgeBase` and `help` (the customer side landed in Phase
1, so the models are already understood), plus `localization`, `search` and
`search-config`. Search is the one with a real indexing story behind it: budget
for `SearchDocument` population being a background job, not a query.

### Phase 6 - the long tail (~2-3 weeks, or defer)

`workflows`, `assistant` with `ai-config` and `ai-marketplace`, `apiManagement`
with `developer`, `integrations`, `marketplace`, `enterprise`, `sso`,
`white-label`, `compliance`, `security`, `app-insights`, `azure`, `analytics`,
`provisioning`, `support`, `settings`, `feature-flags`.

Most are single pages over a namespace nothing else needs. Several are already
stubs in apps/admin: **check before porting.** A stub ported faithfully is still
a stub, and shipping it is the empty-state failure mode wearing a different hat.
This phase is the right place to decide that some of these simply do not come
across.

### Then

Delete `apps/admin/src/app/api/[...path]/route.ts`, `src/lib/gateway.ts` and the
SDK dependency. Retire apps/admin and apps/customer. Until that deletion happens
the port is not finished, because two codebases can still answer the same
question differently.

## Rough total

Eleven to thirteen weeks of focused work, Phase 6 being the widest band and the
most negotiable. The estimate assumes one person who already knows this codebase.

It is not a two-session job, and the reason is not page count. It is that twelve
unported namespaces need server modules written against a schema whose semantics
live in `services/` - the reference implementation, and the only place the old
behaviour is written down.
