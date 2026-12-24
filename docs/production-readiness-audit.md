# AKechi CRM — Production Readiness Audit

**Audit date:** 2026-08-05, extended 2026-08-06 · **Method:** live full-stack execution (45 containers), automated crawl of every route at three viewports, static census of components / overlays / APIs, targeted source review, and a fourth pass closing the remaining §8 items by building the checks that would have caught the originals.

This is the **first audit performed against a running AKechi CRM stack.** Every prior document (01–30) recorded the same standing blocker — *"no live stack / no live browser in this dev environment"* — and substituted unit-level verification. That gap is what hid the most serious findings below: **the product's container images could not execute a single database query**, and **no service could ever report itself healthy**. Neither defect is visible from source review or unit tests; both are unmissable the moment the stack is actually started.

---

## 1. Verdict

**Not production-ready before this audit — for reasons unrelated to feature completeness.**

The feature program (docs 01–30) is genuinely broad and the code quality is high: 805 API routes carry server-side permission guards with **zero** gaps, the BFF trust boundary is real, and the responsive layout is flawless at every breakpoint across two independent full crawls. But the *delivery* layer was broken end to end:

| | Before | After |
|---|---|---|
| Service images can run Prisma | ❌ every engine unloadable | ✅ verified on real images |
| `docker-compose.full.yml` boots | ❌ 6 independent blockers | ✅ 43/43 containers healthy |
| Services can report healthy | ❌ every probe 401s | ✅ verified |
| Transactional email delivered | ❌ silently discarded | ✅ real SMTP + fail-fast |
| Fleet survives its own load | ❌ 90/100 DB connections, services 500ing | ✅ pools bounded, headroom 250 |
| Dashboard/admin data widgets load | ❌ 7 surfaces 422 on every load | ✅ fixed + CI-gated |
| Redis outage degrades gracefully | ❌ Queues page + `/metrics` hang forever | ✅ bounded, degrades to "unavailable" |
| Serious a11y violations, 405 combos | ❌ 178 nodes | ✅ **0** |

Six independent defects each *individually* prevented the stack from starting. The project's own hosting policy states `docker-compose.full.yml` "must always boot the full stack"; it could not, and CI's `compose-boot` job that would have caught this had never executed against a real runner.

**The unifying theme is that nothing in this codebase had ever been executed as a system.** Every defect above is invisible to typecheck, lint, unit tests and code review — and several were actively *disguised*: a `safe()` wrapper turned four permanent HTTP 422s into plausible "no data yet" empty states, an unhandled promise rejection in a one-line `setInterval` turned a transient database blip into a crash loop, and the accessibility gate that should have caught a fleet-wide contrast failure was only ever reading one CSS block of one file. A feature can be complete, tested, reviewed and shipped while being end-to-end non-functional, and the only thing that finds that is running it.

**Current state: the stack boots, all 30 services report healthy through the gateway, all four frontends serve, and the QA fixtures authenticate.** Remaining work is enumerated in §8.

---

## 2. Defects found and fixed

Ordered by severity. Every entry was reproduced live before fixing and re-verified after.

### P0-1 — Service images cannot execute any database operation

`node:20-bookworm-slim` ships **no libssl and no openssl binary**. With OpenSSL undetectable at `prisma generate` time, Prisma silently emitted its `debian-openssl-1.1.x` engines, which link against `libssl.so.1.1` — absent from the image. Both engines fail to load:

```
schema-engine-debian-openssl-1.1.x: error while loading shared libraries:
libssl.so.1.1: cannot open shared object file: No such file or directory
```

This breaks `prisma migrate deploy` **and** `libquery_engine*.so.node`, i.e. every Prisma Client call in all 30 services.

Compounding it, the runtime stage copies `node_modules` as root then drops to `USER node`, so the migrate step could not write `@prisma/engines` even with OpenSSL present (`Can't write to /app/node_modules/@prisma/engines`).

**Fix:** all 30 service Dockerfiles — install `openssl` in **both** stages (builder so `prisma generate` emits `debian-openssl-3.0.x`; runtime so those engines can load) and `COPY --chown=node:node`. Applied by `scripts/patch-service-dockerfiles.mjs` (idempotent).

**Verified:** rebuilt `help-service` from the corrected Dockerfile and ran the real compose command as the non-root user against the live database:

```
uid=1000(node) gid=1000(node)
Datasource "db": PostgreSQL database "help" ... 3 migrations found
No pending migrations to apply.
MIGRATE_OK
```

### P0-2 — Every health probe and metrics scrape returns 401

`InternalAuthMiddleware` exempts `/health` and `/metrics` via `OBSERVABILITY_EXEMPT_PATH_PATTERN.test(req.path)`. But Nest's `consumer.apply(...).forRoutes('*')` registers middleware **per matched route** (`app.use('/api/v1/health/liveness', mw)`), and Express strips the mount path — so inside `use()`, `req.path` is always `'/'`. The exemption never matched any real route.

Consequence, whenever `INTERNAL_AUTH_SECRET` is set (**mandatory in production**): Docker healthchecks and Kubernetes readiness/liveness probes send no `x-internal-auth` header, so every service is permanently unhealthy — compose never satisfies `depends_on: service_healthy`, and on Kubernetes pods never go Ready and are then killed by the liveness probe. Prometheus scraping is equally blocked.

**Evidence:** `/api/v1/health/liveness` → 401 without header, 200 with it; `"/"` is the only path the pattern rejects.

**Fix:** match against `req.originalUrl` (query string stripped, with `url`/`path` fallback). `packages/authz`'s guard already did this correctly — the middleware was the outlier.

**Note on why tests missed it:** the spec's request double set `path` to the *full* URL, a shape no real request has. The fixture now models Express reality (`path: '/'`, `originalUrl` full), and the suite grew 9 → 13 tests including query-string smuggling and non-Express fallback.

### P0-3 — All transactional email silently discarded

`EmailProvider.send()` only called `logger.log()`. There was **no SMTP configuration anywhere** in the service — no host, port, or credentials. The queue marked each notification `SENT`, so nothing retried, alerted or dead-lettered while recipients received nothing.

Every flow whose next step is "click the link in your email" was end-to-end broken: password reset, user invitations, GDPR DSR verification tokens, export-completion notices, approval notifications.

**Fix:** real SMTP transport (nodemailer, lazily required) behind `EMAIL_DRIVER=log|smtp`; `log` remains the default for local/CI, but **production refuses to start on `log`** (zod `superRefine`, matching the platform's existing fail-fast rule). SMTP over settings only — no vendor SDK — so the same path serves Azure Communication Services, Brevo, Resend or Mailpit. Mailpit added to compose (UI on :8025) so the flows are exercisable locally; Helm `extraEnv` wired with `SMTP_HOST` deliberately empty so a deploy fails loudly until a real relay is configured.

**Tests:** provider spec rewritten (its old stub returned one value for every config key, which would silently route to SMTP); 79 → 82 tests.

### P1-4 — `docker-compose.full.yml` could not boot: four config defects

Each independently fatal, found by successive boot attempts:

1. **5 of 30 databases never created.** `POSTGRES_MULTIPLE_DATABASES` listed 25; the five HRMS services from doc 29 (leave, attendance, performance, recruitment, workplace) were missing. Latent — breaks any fresh volume or CI run. (`scripts/provision-dbs.mjs` had been fixed in doc 11; compose never was.)
2. **`INTERNAL_AUTH_SECRET` empty while `NODE_ENV=production`.** The schema requires ≥32 chars in production *and* rejects `/change-me|^dev-/`, so no placeholder works. `.env.example` shipped it empty with a comment saying "leave unset for local/dev" — directly contradicting the compose file's own `NODE_ENV`. Documented properly rather than weakening the guard.
3. **`OPS_SERVICE_URL` missing for four services.** crm, help, project and task each mark it **required** (doc 19 attachments client), but it was set only on the gateway → `OPS_SERVICE_URL: Required` at startup. Added to the shared `common-env`.
4. **`SSO_ENCRYPTION_KEY` never set at all**, so identity-service fell back to its schema default and production validation rejected it.

`.env.example` now documents all of these with generation commands.

### P1-5 — Every workflow-generated approval link 404s

`approvals.service.ts` built hrefs as `` `/${entityType}s/${entityId}` ``. That naive pluralization is wrong for **every** entity type in use:

| entityType (live) | generated | actual route |
|---|---|---|
| `project.request` | `/project.requests/:id` | `/project-requests/:id` |
| `deal` | `/deals/:id` | `/sales/:id` |
| `wbs` | `/wbss/:id` | `/wbs` |
| `timesheet` | `/timesheets/:id` | `/timesheets` (no detail route) |

Found live: the crawler caught a Next.js prefetch of `/project.requests/30000000-…` 404-ing from `/actions`. Only reachable once a workflow approval exists, which is why doc 24 shipped without noticing.

**Fix:** explicit entity→route map mirroring the legacy per-module hrefs, plus a slug-normalizing fallback. The existing spec **asserted the broken behaviour** (`/timesheets/ts1`) and was corrected; 72 → 78 tests.

### P1-6 — Admin `/permissions` and `/roles/[id]` return HTTP 500

Both crashed on all three viewports. Root cause: `PermissionsService.listGroups()` returned groups **without** `include: { permissions: … }`, while the published SDK type declares `PermissionGroup.permissions: Permission[]` as required. The pages then call `group.permissions.map(...)` and `g.permissions.length` → `Cannot read properties of undefined`.

The API was silently violating its own contract. **Fix:** include the relation at source, plus defensive guards in both consumers so a future shape change degrades instead of 500-ing.

### P1-7 — The fleet exhausts its own database connection pool under load

Found by watching the stack while the page crawler drove it, not by reading code. `pg_stat_activity` reached **90 of 100 connections** (3 of which Postgres reserves for superusers), and services began failing with Prisma **P1001 "Can't reach database server at `postgres:5432`"** while Postgres itself sat at 0% CPU and 181 MB — it was not loaded, it was *out of connection slots*.

The arithmetic was never going to work: **30 services share one server**, Postgres defaults to `max_connections=100`, and Prisma sizes each service's pool at `num_cpus × 2 + 1` when `connection_limit` is unset. None of the 30 `*_DATABASE_URL`s set it. Under load the fleet asked for several hundred connections; observed distribution at the point of failure was authorization 14, talentory 10, identity 10, audit 6, timesheet 5 — and the tail of services that had not yet warmed up were the ones locked out.

**This is a self-inflicted denial of service, and it is worse in a deployed environment, not better.** Azure Database for PostgreSQL Flexible Server caps connections by SKU (a B-series instance allows far fewer than 100), and an HPA multiplies each service's pool by its replica count.

**Fix:** every compose `DATABASE_URL` now pins `connection_limit=5&pool_timeout=20` (30 × 5 = 150 worst case), and Postgres is started with `max_connections=250` and `shared_buffers=256MB` for headroom. Helm's `values.yaml` documents the requirement against the operator-supplied secret with an explicit budget: `sum(replicas × connection_limit) < max_connections − 10`.

### P1-8 — An unhandled rejection in a scheduled sweep kills the service

Downstream of P1-7 and the reason it was so visible: `rocketcrm-reporting` was in a **restart loop, 7 restarts**. `SchedulesRunner.onModuleInit` drives its sweep with `setInterval(() => void this.tick(), 60_000)`. `void` discards the promise, so any rejection out of `tick()` is *unhandled* — and Node ≥15 terminates the process on unhandled rejections. `tick()`'s try/catch wraps only the per-schedule work; the `this.schedules.due(now)` query that feeds it sits **outside**. One transient database error therefore killed the service outright.

A sweep that cannot read its work queue must skip the tick and try again next minute. Auditing the other five interval sweeps in the fleet: authorization's expiry sweep and task-service's due-date scan both attach `.catch()` (safe); api-management's webhook worker and notification's digest worker fully wrap their bodies (safe); **ops-service's export sweep had the same defect** — `void this.sweepExpired()` with no try/catch anywhere inside — and is fixed the same way.

**Fix + regression test:** `due()` is now inside its own try/catch, and `schedules.runner.spec.ts` is new — the runner had no spec at all, which is exactly why this survived. It asserts that `tick()` resolves rather than rejects when the schedule query throws P1001, and that one failing schedule does not stop the others.

### P1-9 — Seven data surfaces send requests their API rejects, 422 on every load, and render as "no data yet"

The portal dashboard's activity chart has never once displayed data. It asks for `pageSize: 500`; audit-service declares `@Max(100)`. Every request returns **HTTP 422**. The call is wrapped in a `safe()` helper that swallows the error and returns `[]`, so the widget renders its empty state — *"Audited events over the last 7 days will chart here"* — which reads as an empty database rather than a broken request. Nobody would look twice at it.

Reading the crawl's `failedRequests` turned that one incident into a class with three distinct mechanisms:

| Call site | Sends | API says | Result |
|---|---|---|---|
| dashboard activity chart | `pageSize=500` | audit-service `@Max(100)` | empty chart |
| dashboard projects widget | `pageSize=200` | project-service `@Max(100)` | widget renders nothing |
| admin Organizations page | `pageSize=200` | tenant-service `@Max(100)` | page lists no organizations |
| admin Localization console | `pageSize=200` | tenant-service `@Max(100)` | tenant picker permanently empty |
| dashboard "Today's tasks" | `?due=today` | `due` is not a field on `ListTasksQueryDto`, and task-service runs `forbidNonWhitelisted: true` | "Nothing due today", always |
| dashboard "Pending approvals" | `?status=pending` | not a `ProjectRequestStatus` (`DRAFT\|SUBMITTED\|IN_REVIEW\|APPROVED\|REJECTED\|CANCELLED`); `toRequestStatus()` throws | "Nothing awaiting you", always |
| dashboard "Pending approvals" tile | `?status=pending` | same | tile stuck on "—" |

Three different ways to be wrong — a value over a numeric cap, a key that does not exist, and a value outside an enum — all reaching the same destination: a plausible empty state on the product's most-viewed screen. Six of the seven are on the portal dashboard, which is what a user sees on login.

Nothing catches this. It typechecks, it lints, it reviews clean, and at runtime the error handling is what hides it. "Pending approvals" is the sharpest example: the correct query cannot even be expressed through that filter, because *pending* spans two statuses (`SUBMITTED` and `IN_REVIEW`) and the DTO takes a single string. A dedicated endpoint encoding exactly that set already existed — added in doc 13 for the `/actions` inbox — and the widget now uses it.

**Verified live through the gateway**, old form vs new, as an authenticated user:

```
OLD  /audit/logs?pageSize=500                  -> 422      NEW  /audit/logs?pageSize=100            -> 200
OLD  /projects?pageSize=200                    -> 422      NEW  /projects?pageSize=100              -> 200
OLD  /tenants?pageSize=200                     -> 422      NEW  /tenants?pageSize=100               -> 200
OLD  /project-requests?status=pending          -> 422      NEW  /project-requests/approvals/pending -> 200
OLD  /tasks?due=today                          -> 422      NEW  /tasks?dueAfter=…&dueBefore=…       -> 422 *
```

\* The "Today's tasks" fix is the one case the live stack cannot confirm: `dueBefore`/`dueAfter` are declared on the current `ListTasksQueryDto` and consumed by `tasks.service.ts`, but the deployed task-service image predates doc 30 and rejects them (`property dueAfter should not exist`). The fix is correct against the source; see §8.5.

**Fix:** all seven corrected, plus a new CI gate. **`scripts/check-page-sizes.mjs`** parses each service's real `@Max(n)` out of its DTO and fails the build on any frontend request above it; it found a fifth page-size site at 200 that is *correct* (task-service declares `@Max(200)`), so the portal task board is allow-listed by name rather than by a blanket threshold. A sweep of every literal query string in all four apps against the union of declared DTO fields confirmed `due` was the only undeclared **key** left; the remaining hits are page routes (`/dashboard?welcome=1`), not API calls. Invalid *values* like `status=pending` remain statically uncatchable — noted in §8.

### P1-10 — An unreachable Redis hangs the admin Queues page and the `/metrics` scrape forever

The third crawl found `admin/queues` timing out at 35 s on all three viewports — reproducible, unlike the noise around it. Reproduced directly: the endpoint answers in 0.3 s without identity headers (the guard rejects first) and **never returns at all** with them — still pending after 60 s.

BullMQ requires ioredis to be configured with `maxRetriesPerRequest: null`, so when Redis is unreachable a command is queued and retried **indefinitely**: `queue.getJobCounts()` neither resolves nor rejects. `queueStats()` awaits it inside a `Promise.all` with no timeout, the BFF's SDK retries with backoff on top, and the page never renders.

The same `stats()` call also backs the Prometheus queue-depth gauge, so a Redis outage would hang the **`/metrics` endpoint** — taking the fleet's observability down at precisely the moment something had broken.

**Trigger, for the record:** Redis was crash-looping (78 restarts) on a corrupt append-only file — the last 54 bytes of a 1.2 MB AOF were a torn write from an ungraceful Docker Desktop shutdown earlier in the session. That part is environment damage, not a product defect, and was repaired with `redis-check-aof` after taking a backup. **The product defect is that a dependency being down produces an infinite hang rather than an error.**

**Fix:** `BullMqNotificationQueue.stats()` now bounds the Redis round-trip at 2 s and degrades to `depth: null` — already the contract for "no depth available" (it is what the sync driver returns, and both the gauge and the admin panel already handle it), so the page and the scrape keep working while Redis is down. The metrics collector additionally swallows a rejection so one unavailable series cannot fail an entire scrape. New `bullmq.queue.spec.ts` (the driver had no spec) asserts `stats()` settles when `getJobCounts` never does. notification-service: 82 → 86 tests.

### P1-11 — Every primary and success button fails AA *while hovered*

Found by the e2e suite, not the crawl: axe on the tenant-provisioning wizard's Review step measured white on the confirm button at **4.32:1**. The button's resting colours are 5.21:1 — the pointer was simply still on it after clicking "Next".

`hover:bg-primary/90` blends the fill toward whatever is **behind** it. On a light surface that makes it *lighter*, and these tokens sit deliberately close to the 4.5:1 line (P1-14), so there is no headroom to give away:

| Variant | Rest | Hover (`/90`) |
|---|---|---|
| `default` (primary) | 5.21 | **4.31** ❌ |
| `success` | 5.21 | **4.33** ❌ |
| `destructive` | 6.01 | 5.48 ✅ |
| `warning` | 5.66 | 4.63 ✅ |

Two of the four solid fills fail, and `default` is the primary action on every dialog, form and wizard in the product. A hover state is not exempt from WCAG — it is text on a background like any other.

**Fix:** solid fills now darken via `color-mix(in srgb, var(--primary) 88%, black)` instead of thinning toward the surface. Darkening moves *away* from the foreground in both themes — in light mode the fill gets darker under white text; in dark mode it gets darker under the dark ink those tokens carry. Worst case across all four token surfaces is 5.01:1. `secondary` keeps its alpha blend deliberately: it is a light fill with dark text, so blending toward the surface *raises* contrast. Verified the arbitrary value actually compiles — the built CSS contains all three `color-mix` hover rules. The contrast gate now checks hover states too (240 → 256 pairs).

**Why nothing caught it:** a route crawler never hovers, and the static gate only knew about resting colours. It took a browser driving a real interaction.

### P1-12 — A rate-limited sign-in tells the user their workspace name is wrong

While debugging e2e login failures: the portal reported **"No tenant matches that workspace identifier"** for the `demo` workspace, which resolved correctly seconds earlier and later. The BFF's tenant-resolution step wraps the SDK call in `try { … } catch { return fail(404, 'No tenant matches…') }` — an unconditional catch that reports *every* failure as a bad workspace name: a 429 from the gateway's auth rate limit, a tenant-service outage, a timeout, a network blip.

The consequence is a misdirected investigation. Someone hitting this looks at their workspace identifier, at the tenant record, at the slug — none of which is wrong — when the actual cause is upstream and transient. It is the same failure mode as P1-9's `safe()` wrapper: an infrastructure problem wearing an application-level costume.

**Fix (portal and admin, identical code in both):** only a genuine 404 reports "no such workspace". A 429 now returns 429 with *"Too many sign-in attempts right now. Please wait a moment and try again."*, and anything else returns 503 with *"Could not reach the sign-in service."*

### P1-13 — Accessibility defects outside the token system

The second live crawl, run after the token work in P1-13, measured **178 remaining contrast violations across just five distinct colour pairs** — and every one of them was a colour that bypassed the design tokens:

- **159 nodes (by far the largest):** `<span className="opacity-70">` on the admin version label, in both the sidebar and the footer, i.e. once per admin page per viewport. `opacity-70` is a *utility*, not a colour modifier, so the earlier sweep for `text-muted-foreground/70` never matched it — but the effect is identical: 70% of a token calibrated to exactly 4.5:1 renders at **2.74:1**.
- **12 nodes:** `text-primary` on `bg-accent` — the active nav item — at **4.45:1**. This is a token *pair* that my own gate did not check. Added, along with primary-on-card and primary-on-background.
- **3 + 3 + 1 nodes:** hard-coded values — a literal `text-[#e8c7f2]` link on `bg-destructive`, raw Tailwind `text-amber-700` on `bg-amber-500/10`, and a `color-mix(… 55%, transparent)` in the white-label email preview. Hard-coded colours are invisible to any token-based gate by construction; the first two now route through `--destructive-foreground` and `--warning`.

Also fixed from the same crawl: `scrollable-region-focusable` ×10 (the shared `DataTable` container and both apps' `<main>` scroll a region no keyboard user could reach — `<main>` was `tabIndex={-1}`, targetable by the skip link but not tabbable), `label` ×6 (two `<Textarea>`s in the workflow designer whose `<Label>` had no `htmlFor`), and `link-in-text-block` ×9 (customer links distinguished from surrounding prose by colour alone; underlined at rest now).

**Dark mode was checked properly for the first time here too** and `--primary` failed in both palettes: portal's dark `#47566d` renders `text-primary` at **2.01:1** on a card (18 usages), and the shared dark palette put the active nav item at 3.56:1. The live crawl cannot see this — it only exercises light mode — so the static gate is the only thing standing between these and a release.

### P1-14 — Marketing site: WCAG AA failures, no error boundaries, missing `<h1>`

- **Primary CTA** — white on `#7c5cff` = **4.34:1** (AA needs 4.5). That is every "Get a demo" conversion button on the public site. Brand darkened 3% to `#7859f7` → 4.59:1; imperceptible, and `--color-brand-600` remains darker so hover still deepens.
- **Subtle text** — `#6c6c84` at **3.58–3.94:1** across footer, blog dates, tagline → `#7c7c98` (4.52–4.97:1).
- **No `error.tsx`, `not-found.tsx`, or `global-error.tsx`** on the app that renders live pricing/blog data — a backend hiccup showed visitors a raw Next.js error page. Both boundaries added, styled to the site.
- **5 of 7 pages had no `<h1>`** (their main heading was `SectionHeading`'s hardcoded `<h2>`). Added an `as` prop; the five pages now render `h1`.

### P1-15 — `muted-foreground` fails AA across portal and admin (246 of 385 page/viewport combos)

The single largest accessibility defect in the product. `oklch(0.55 0.02 264)` = `#6c727e` clears AA against **pure white** (4.83:1) but not against the tinted surfaces it is actually rendered on — 4.48:1 on `#f6f6f8`, 4.39:1 on `#f2f4f8`, 4.32:1 on `#f1f2f5`. The token was validated against the wrong background.

**Why it was never caught:** the CI gate `scripts/check-dark-contrast.mjs` reads only the **`.dark`** block of **portal's** globals.css. Light mode — the default — plus admin and marketing were never checked.

**Fix:** one lightness step (`0.55 → 0.54`, `#696f7b`) clears AA on every surface (4.51–5.05:1), plus the equivalent correction to portal's local hex override (`#6b7280 → #686f7c`). **Verified live:** re-crawling portal after rebuild dropped contrast-failing pages 42 → 25 and the dominant pair disappeared entirely.

### P1-16 — The whole semantic colour palette failed AA, in both themes, on all five token surfaces

Fixing P1-8 exposed that `muted-foreground` was not an isolated mistake but a symptom: **no semantic colour token had ever been checked against the surfaces it actually renders on.** Each of `--destructive` / `--success` / `--warning` / `--info` is used three ways — as text on the page or card, as a fill behind its `-foreground` token, and (via the `Alert` and soft-`Badge` variants) as text on a 5–15% tint of *itself*. All three reduce to one requirement: 4.5:1 against the surface. Measured worst cases before the fix:

| Token | portal light | portal dark | @rocketcrm/ui light | @rocketcrm/ui dark |
|---|---|---|---|---|
| `destructive` | 4.09 | **2.60** | 3.63 | 3.27 |
| `success` | 3.17 | 3.92 | 2.71 | 5.39 ✅ |
| `warning` | **2.43** | 4.62 ✅ | **2.15** | 6.75 ✅ |
| `info` | 2.81 | 4.03 | 2.93 | 5.07 ✅ |

Dark mode turned out to be structurally broken for `destructive`: it was the only semantic token still pairing a *light* fill with *white* ink, which makes its two requirements contradictory — no red can be simultaneously light enough to read as text on a `#1f2735` card and dark enough to sit behind white text. Its siblings had already moved to dark ink; it hadn't. Also fixed:

- **Opacity modifiers defeating validated tokens.** 29 usages rendered `text-muted-foreground/70` (2.65:1), `/50` (1.98:1), `text-foreground/65` (4.08:1) and `/60` (3.57:1). A token validated at full strength has no headroom to spend on opacity — all replaced with the full token. `Alert`'s `text-*/90` description modifier was the same mistake inside the design system.
- **Form-control borders.** `--input` was 1.27–1.56:1 against the surface behind it, on all four app surfaces. A field's boundary is the only thing identifying it (WCAG 1.4.11, 3:1). `--border` — genuine decoration — is deliberately left light, so the two tokens no longer share a value. Marketing's contact form was borrowing the decorative `--color-border` at 1.30:1; it now has `--color-border-strong`.
- **Structural violations.** `dlitem` ×10 (a `<div>` wrapping `<dt>`/`<dd>` pairs that should have been a `<dl>`), `list` (a bare `<span>` connector as a direct child of `<ol>` in the approval stepper), `aria-progressbar-name` (the onboarding checklist's progress bar had no name), and `button-name` ×3 (Radix `SelectTrigger`s named only by a placeholder — which vanishes the moment a value is picked). A follow-up scan found **16 more** unlabelled Selects on pages the crawl could not reach; all now carry an `aria-label` matching their visible label.

**Root cause of the whole class: the CI gate could not see any of it.** `scripts/check-dark-contrast.mjs` read exactly one block — portal's `.dark`. Replaced by `scripts/check-contrast.mjs`, which parses hex, `rgba()` and `oklch()` across **five token surfaces in both themes** (portal light/dark, `@rocketcrm/ui` light/dark, marketing) and checks each semantic colour all three ways it is used. It runs **224 pairs**; it found 21 failures the moment it was pointed at the real surfaces, and all 224 now pass.

### P2-17 — e2e login helper never matched the real form

`e2e/helpers/login.ts` filled Workspace + Email + Password in one pass. Portal and customer use an **email-first** flow where step 1 asks only for Email and `Continue` triggers `/auth/sso/resolve`; Workspace and Password only exist in step 2. The helper failed on its first locator (`Element is not an <input>`) — every doc 11–14 browser spec would have failed on first execution.

**Fix:** handles both shapes (admin is single-step), targets stable ids (the password step renders a *second* input also labelled "Email", making label lookup ambiguous), and matches both "Sign in" and "Sign in to continue". **Verified:** admin and customer specs now authenticate and proceed into their journeys.

### P2-18 — Payment driver silently degraded to collecting nothing

`PAYMENT_DRIVER` accepts `razorpay`, but no Razorpay adapter exists — it fell through `else` to **`ManualPaymentAdapter`**. A deployment configured for Razorpay would report checkout success while collecting no money, invisible until reconciliation. Now fails fast at construction. Separately, `PAYMENT_DRIVER=stripe` threw a bare `MODULE_NOT_FOUND` (the `stripe` package is deliberately not a dependency) — now an actionable message.

### P1-19 — An empty `SSO_ENCRYPTION_KEY` passes the production guard, and compose supplies exactly that

identity-service encrypts every tenant's stored SSO client secret and IdP certificate with AES-256-GCM, keyed from `SSO_ENCRYPTION_KEY`. The env schema declares it as `z.string().default('dev-sso-encryption-key-change-me-…')` and the production `superRefine` rejects anything matching `/change-me|^dev-/`.

An empty string defeats both. `z.string().default()` applies only when the value is `undefined`, so `SSO_ENCRYPTION_KEY=` is a valid string that keeps its empty value — and `''` matches neither pattern, so the guard waved it through. `EncryptionService` then SHA-256s `''` into a fixed 32-byte key. **Every SSO secret in the database would be encrypted under a constant anyone can compute.**

This is not hypothetical, and it is worse than that: **this audit introduced it.** P1-4 fixed identity-service refusing to start (no `SSO_ENCRYPTION_KEY` in compose at all → the zod default applied → the dev-default check correctly rejected it) by adding `SSO_ENCRYPTION_KEY: ${SSO_ENCRYPTION_KEY:-}`. The intent, stated in the comment there, was "no default, so the guard fires". `:-` yields an empty string, which *silences* the guard instead. `.env.example` also ships the key empty, so `cp .env.example .env` reached the same state. `INTERNAL_AUTH_SECRET` uses the identical compose pattern and is safe only because its own check tests falsiness first (`!env.X || length < 32`).

**Fix:** the same shape — length before pattern — so an empty or short value fails in production and the placeholder check still catches a long-but-fake one. **Verified:** 11 new specs in `services/identity-service/src/config/configuration.spec.ts` (the service's first config spec), covering empty, short, the shipped default, a long `change-me`, non-production tolerance, and that the default still applies when the variable is genuinely absent. Full identity suite 137/137.

### P1-20 — The marketing contact form's message never reached anyone

`ContactForm` collects "How can we help?", `POST /api/leads` validates and forwards it, `LeadInput` declares it — and `createLead()` builds a request body of `name, email, company, phone, source, status`. `CreateLeadDto` has no field for free text, so the message was dropped at the last step without a warning. A prospect writing "we need 500 seats before Q3" produced a CRM lead with a name and an email address.

**Fix:** after the lead is created, the message is recorded as a `note` activity against it (`POST /crm/activities`, `relatedType: 'lead'`) — `ActivityType.NOTE` already exists and the activity timeline is where a salesperson looks. Best-effort by construction: a failed note never turns a captured lead into a failed submission, and no note is attempted when the response carries no lead id. **Verified:** 5 specs covering the happy path, the no-message case, note failure, and a missing id.

### P2-21 — CI's compose-boot never generated `SSO_ENCRYPTION_KEY`

The job generates `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET` and `INTERNAL_AUTH_SECRET` precisely because the committed compose defaults are placeholders the production schemas reject. `SSO_ENCRYPTION_KEY` was missing from that list, so CI booted identity-service with the empty key of P1-19 — meaning the one job that exists to prove the fail-fast guards work was not exercising this one at all. Now generated with `openssl rand -hex 32`; the required keys are also enumerated in the Helm chart's `values.yaml` and in the README quick start, which previously said only "then edit secrets".

### P0-23 — No domain event has ever left the service that raised it

Every service builds a correct `IntegrationEvent` envelope on every mutation and then does this with it:

```ts
// TODO: replace with Azure Service Bus publish / outbox insert.
this.logger.log(`event.published ${JSON.stringify(event)}`);
```

All **30** copies of `EventPublisher` are that file — verified by hashing them: 30 distinct hashes differing only in the service-name line, and not one contains `fetch`, `axios`, or any client. So `project.project.created`, `task.updated`, `lead.converted`, every deal move and invoice payment, produced a log line and reached nothing.

Nothing else covered for it. `POST /audit/events` is called only by `AuthzAuditEmitter` in `@rocketcrm/authz`, which sends authorization allow/deny decisions. `POST /audit/logs` has no production caller at all — only audit-service's own e2e spec. **audit-service's entity history therefore contains nothing but authorization decisions.**

The visible consequence is the record History tab (doc 20 H7). It reads `GET /audit/entities/<type>/:id/history`; audit-service holds no entity records to answer with, so it has rendered empty for every entity since it shipped. Doc 30 found the *other* half of this — that project and task events were not mapped in audit-service's `event-mapper` at all — and added the mappings, which was correct and necessary. But the mapper sits behind an endpoint no service was calling, so the tab stayed empty and the fix looked complete. Working rule 5 ("every mutation emits a contract event → audit + notification") was not satisfied anywhere.

**Fix:** a shared `deliverIntegrationEvent` in `@rocketcrm/common` POSTs the envelope to audit-service's existing `@Internal()` ingest endpoint — the same fire-and-forget HTTP hop the authz decision path already uses in production. Applied to all 30 publishers by a checked codemod (`scripts/wire-event-transport.mjs`) that requires both target strings verbatim in every file and writes nothing if any one differs; the resulting diff is exactly two lines added per file. Delivery is `void`-ed rather than awaited, so a slow audit-service cannot add latency to a business mutation (P1-10's failure mode) and, because the transport never rejects, cannot produce an unhandled rejection (P1-8's).

This is deliberately **not** a message bus. The original TODO's plan — Service Bus, or a transactional outbox — is still the right destination for ordering, durability and multi-consumer fan-out, and callers do not change when it arrives. Its limits, stated plainly: at-most-once delivery, events dropped silently if audit-service is down, no ordering guarantee. An outbox fixes all three.

**Verified live, end to end**, against a real Postgres with all 30 migration sets applied and audit-service built from current source:

| Step | Evidence |
|---|---|
| Transport builds the right request | 10 unit specs — URL, method, body, `x-internal-auth` present/absent, timeout signal, and every failure mode resolving rather than throwing |
| The fix reaches the compiled artifact | `dist/events/event-publisher.js` in a freshly built image contains `deliverIntegrationEvent` and **zero** remaining `logger.log(\`event.published` calls |
| The real publisher delivers | `EventPublisher.publish()` invoked from that image, against a live audit-service — no mocks, no hand-written payload |
| audit-service accepts and maps it | `POST /audit/events` → `{"recorded":true,"type":"audit"}` |
| The record persists correctly | `module=project · entity=project.project · entity_id=44444444-… · action=CREATE · tenant_id` — the exact row shape `GET /audit/entities/:type/:id/history` reads |
| No recursion | audit-service publishes `AuditLogCreated`, which the mapper already returns `none` for — the author anticipated it |

A first attempt returned `{"recorded":false,"type":"none"}` because the test payload used `project.created`; the real constant is `project.project.created`. That was the test being wrong, not the mapper — worth recording, because it is precisely the kind of near-miss that makes a green result untrustworthy if nobody checks *why* it went green.

### P0-24 — No transactional email has ever been sent

The natural follow-on question to P0-23 — working rule 5 says every mutation emits an event to *audit **and** notification* — and the notification half is worse.

Fourteen call sites across identity, help, crm, employee and ops request transactional email: password resets, invitations, ticket updates, import and export completion notices. Every one does it the same way, e.g. identity-service's `requestNotification()`:

```ts
await this.events.publish(EventName.NotificationRequested, { tenantId, userId, to, channel, template, variables }, { tenantId });
```

That is the *only* path. And notification-service exposes exactly the endpoint it needs — `POST /notifications/events`, `@Internal()`, summarised in its own OpenAPI as **"Ingest a NotificationRequested integration event"**. It has never been called. `NOTIFICATION_SERVICE_URL` was known to nothing but the gateway; there is no `NotificationClient` anywhere in the repo; no frontend posts to it. So:

- the publisher only logged (P0-23), and
- even once it delivered, it delivered only to audit-service, whose mapper correctly returns `none` for `NotificationRequested`.

**P0-3 replaced notification-service's log-only email provider with a real SMTP one.** That fix was correct and necessary — and it repaired the last mile of a pipeline whose first mile was never connected. The checklist row claiming transactional email was delivered was wrong; it should have said the provider now *can* send, not that anything asks it to.

**Fix:** the transport fans out. audit-service receives everything (it no-ops on what it does not map); notification-service receives what it can act on. `NOTIFICATION_SERVICE_URL` is now set on all 31 compose services — and needs no per-service env-schema change, because the transport reads `process.env` directly and no schema uses `.strict()` (zod strips unknown keys).

Three details worth stating, because each was a decision:

- **The routing rule is a predicate, not a list of event names.** A list would be silently wrong the first time notification-service learned a new one — the same decay that stopped `authz-coverage.spec.ts` covering new controllers (doc 30 finding 7). Instead it mirrors that service's own acceptance test: `MentionCreated`, or a payload carrying both `channel` and `template`. If it widens what it accepts, this widens with it.
- **Subscribers are independent.** notification-service being down must not cost the audit record, so both posts run concurrently and neither can reject.
- **An undeliverable notification warns loudly.** If a `NotificationRequested` arrives with no `NOTIFICATION_SERVICE_URL` configured, that is logged as `event.notification_undeliverable`. Silence there is precisely how this survived: every caller believed it had sent an email, and nothing anywhere said otherwise.

**Verified:** 19 unit specs covering the routing predicate, the two-target fan-out, single-target for ordinary events, independence when one subscriber fails, and the undeliverable warning; `docker compose config` confirms the URL reaches all 31 services. **Not verified live** — proving the delivered email end to end needs a notification-service image, and the host had 4.8 GB of disk left after the two builds in §8.5 (§8.3). This is the one fix in this document resting on unit evidence alone, and it should be re-checked in CI, where the compose-boot job now has everything it needs to do so.

### P1-25 — Nine services' migrations did not match their schemas, and CI had been red on it for three weeks

`check:migrations` replays each service's committed migrations into a shadow database and diffs the result against `schema.prisma`. It reported **9 of 30 services drifted**: api-management, attendance, employee, leave, notification, performance, project, recruitment, workplace. CI runs this gate, so `main` was failing on it.

The drift was **known and twice deliberately deferred**. project-service's doc 19 migration carries the header *"this migration intentionally does NOT touch `import_jobs`/`import_rows` enum-name drift left over from doc 18 — that is out of scope for doc 19 and is not this doc's to fix"*, and doc 30's repeats it almost verbatim. Each was individually defensible; the net effect was that a red gate sat unowned from 2026-07-14 to 2026-08-06, which is exactly how a build gate stops meaning anything.

Three classes, all of them the database disagreeing with what the code already assumes:

1. **Enum type-name mismatch** (employee, project). Doc 18 created the Postgres types as `import_status` / `import_row_status`; the schema declares `ImportStatus` / `ImportRowStatus`. Quoted Postgres type names are case-sensitive.
2. **Foreign keys created with no `ON DELETE`** — Postgres's `NO ACTION` — where the schema declares otherwise. These are real behaviour changes: deleting a webhook endpoint raised a constraint violation instead of cascading to its subscriptions and delivery log; closing a requisition failed if anyone had applied, rather than leaving candidates with a null `requisition_id`; deleting a parent goal errored rather than promoting its children. In every case the application, written against the Prisma client, already believed the schema's behaviour.
3. **Cosmetic**: DB-level `DEFAULT` on `id` columns the schema doesn't declare (Prisma generates uuids client-side, so it is never reached), and full-precision timestamps where the schema declares `TIMESTAMP(3)`.

**Fix:** nine corrective migrations, `20260806120000_align_with_schema`. Two of them deliberately depart from what `prisma migrate diff` generates, which for the enum retype is:

```sql
ALTER TABLE "import_jobs" DROP COLUMN "status",
ADD COLUMN  "status" "ImportStatus" NOT NULL DEFAULT 'PENDING_MAPPING';
```

That resets every existing import job and row to its default — **silent data loss shipped inside a migration whose entire purpose is to correct a naming mistake.** Since both enums have identical members, `ALTER COLUMN … TYPE … USING "status"::text::"ImportStatus"` is a total cast that preserves every value, and that is what shipped.

**Verified**, and the negative control matters more than the positive one. Seeding a table in the pre-migration shape and applying each form:

| form | result |
|---|---|
| `prisma migrate diff`'s `DROP COLUMN` / `ADD COLUMN` | `1=PENDING, 2=PENDING` — every status reset |
| the `ALTER COLUMN … TYPE … USING` shipped here | `1=COMMITTED, 2=FAILED, 3=SKIPPED` — preserved |

The check itself proved sound by firing on the first form, so the pass on the second is evidence rather than an assertion that never runs. One consequence worth recording: preserving the column also preserves its index, so the `CREATE INDEX` Prisma emits (needed only because its form drops the column and the index with it) had to be removed — it failed with *"relation already exists"* on the first attempt, which is how it was caught. `check:migrations` now reports **30/30**.

### P1-26 — GDPR right-to-erasure erased nothing, and reported that it had started

The third instance of the same shape as P0-23 and P0-24: both ends built, wire missing. Found by sweeping all 45 `@Internal()` routes for ones with no caller — the technique that turned up P0-24.

crm-, employee-, help- and notification-service each expose a fully implemented `POST <prefix>/privacy/export|erase` — real anonymization, real export — whose own header comment reads *"called only by audit-service's ComplianceService as part of a verified DSR flow"*. Nothing called them. `ComplianceService.processDsrRequest` did this:

```ts
// Mark all steps in-progress (actual service calls would be async via events/jobs).
await this.prisma.dsrStep.updateMany({ ... IN_PROGRESS ... });
return { started: true, stepCount: req.steps.length };
```

There was no async, and no job. So a data-subject request moved to PROCESSING, answered `started: true`, and sat with every step IN_PROGRESS forever. **No export was ever produced and no personal data was ever erased.** For a right-to-erasure obligation, reporting success while doing nothing is the worst available failure: a controller believes the obligation is discharged.

Sweeping the participants also showed the feature is less complete than the code implies. `DSR_SERVICES` declares twelve, and only four have privacy endpoints — identity, sales, timesheet, project, billing, search, task and ops have none, so steps were created that nothing could ever satisfy.

**Fix:** a `DsrFanoutService` that dispatches a verified request to the four services that can service it, concurrently and independently (one participant failing must not stop the others discharging their part). Building the eight missing endpoints is real feature work and stays on the backlog — but the code no longer pretends. Two distinctions carry the honesty:

- **`SKIPPED` vs `FAILED`.** A participant with no endpoint is marked SKIPPED with the reason recorded, which is a terminal state, so the request completes with an accurate account instead of hanging forever. A participant that *has* an endpoint but is unreachable is FAILED — worth retrying. Collapsing the two would either drop a real erasure obligation or invite a pointless retry.
- **`partial: true`** is returned whenever anything was skipped or failed, so an operator sees that the obligation is only partly dischargeable rather than having to infer it from a step list.

**Verified:** 9 specs on the fan-out (endpoint routing per service — the prefixes are *not* uniform, so deriving one from another would 404 three of the four; internal-auth stamping; timeout; unsupported-vs-unreachable; never throws) and 6 on the orchestration, including that it now calls each participant at all, that an unsupported participant does not block completion, and that one failure does not stop the rest. audit-service 92/92, typecheck and lint clean, and `docker compose config` confirms audit-service now carries all four participant URLs.

### P1-27 — the eight missing DSR participants, and the resolution gap they exposed

P1-26 left eight of the twelve declared participants with no privacy endpoint, on the record as backlog. They are now built — and building them surfaced a second defect that the four-service version had concealed.

**A DSR names its subject by email. Most services do not store one.** Only identity, sales and project hold a subject email; **timesheet, task, search and ops key personal data exclusively by `userId`**, and billing keys to a customer organization. A fan-out carrying only an email cannot find — let alone erase — anything those four hold. Had the eight simply been added to `DSR_TARGETS` and dispatched the existing payload, each would have returned zero rows erased, the request would have closed as complete, and the erasure would have been reported as discharged having touched nothing: precisely the failure P1-26 was written to eliminate, reintroduced one layer down.

**Fix:** a `POST identity/privacy/resolve` endpoint and a `resolveSubject` step that runs once before any dispatch and hands the resolved id to every participant. The distinction it turns on is between *identity said there is no such account* — a real answer, so the fan-out proceeds and the userId-keyed services correctly hold nothing — and *identity could not be reached*, which is no answer at all. On the latter the run aborts, restores the request to VERIFIED / PENDING, and returns a retryable error rather than fanning out half-blind.

The endpoints are not a template applied eight times; what counts as erasure differs by what the data *is*:

| Service | Treatment | Why |
|---|---|---|
| identity | Anonymize in place; delete all credentials/sessions | ~20 services hold this `userId` with no FK back. Deleting the row would leave every one of them dangling. The erased email is derived from the user id, not a timestamp — `@@unique([tenantId, email])` means two subjects erased in the same millisecond would collide and the second erasure would fail |
| search | **Hard delete** | Query/click logs, saved searches, favorites are behavioural data with no retention basis. Two carve-outs: shared saved views survive de-attributed (a team asset), and the derived index is reported `deferred` rather than deleted — erasing index rows would leave the source intact and the index stale, which looks like erasure without being it |
| ops | **Hard delete** notes and exports | A note is private to its author and its free text is unreviewable |
| task | Delete watches; anonymize comment authorship | A watch is a personal subscription; a comment body may be another party's content |
| sales, project | Anonymize denormalized name/email/avatar | The records are commercial/project records; the personal data is the copy kept to avoid a per-render identity call. Engagement allocation and bill rate are retained — de-identified, they describe staffing and cost, and erasing them would restate historical project margin |
| timesheet | Retain hours; erase `ownerName` | Hours substantiate payroll and invoicing. `ownerName` is a free-standing identifier sitting beside them and must not survive on the strength of the rows it labels |
| billing | **Erase nothing, report the basis** | Every record keys to a customer organization, not a natural person, and invoices carry statutory retention. A lawful refusal — not a skip, which would hide a decision a controller may need to defend, and not a silent success, which would imply financial records had been erased |

Two defects were found while building rather than by review. **Deleting `ExportJob` rows would have stranded their CSV files on disk permanently** — `sweepExpired` is the only thing that removes them and it finds files *by reading their rows*, so an erasure would have left behind a materialized copy of exactly the data it was meant to remove. Export deletion now goes through `ExportsService.deleteJobsForUser`, which removes bytes before rows and logs any file it could not delete rather than swallowing it. Separately, `Timesheet.ownerName` was nearly missed: the retention argument for the hours does not extend to the name printed next to them.

**Verified:** 45 new specs across the nine services, plus 12 added to the fan-out and orchestration for resolution and the unresolvable-subject abort. All nine services typecheck and lint clean; 677 tests pass (audit 104, identity 147, task 131, project 68, timesheet 65, ops 50, sales 49, search 37, billing 26). A script checks every `DSR_TARGETS` prefix against the real `@Controller` decorator and both `@Post` names — **12/12 matched**, which is the check that would have caught a silent 404 from the non-uniform prefixes. `docker compose config` confirms audit-service resolves all twelve participant URLs. The typecheck gate was itself proved by planting a type error and confirming it fired.

Also fixed in passing: **billing-service lint was already failing on `main`** — five unused imports across checkout, credit-notes and webhooks, confirmed present on clean HEAD before any of this work. `nx run-many -t lint` is a CI gate, so that job was red independently of this change.

### P0-28 — Every authorization decision was recorded nowhere, and 122 mutations left no audit trail

The fourth instance of *both ends built, wire missing* — found by generalising the `@Internal()` orphan sweep from a single decorator to the other wiring seams. This one was on the event bus.

`mapEventToRecord` is a hand-written `switch` whose `default` returns `{ type: 'none' }`. It covered **35 of the 157 events the fleet publishes.** The other 122 arrived at audit-service, matched no case, and were discarded without a trace.

Two things make that worse than a missing feature. First, working rule #5 is *"every mutation emits a contract event → audit + notification"* — the services comply, dutifully publishing `InvoicePaid`, `LeadDeleted`, `ProjectDeleted`, `ApiKeyRevoked`, `TenantSuspended`, `OverrideGranted`. Neither end reports a problem; the trail simply has holes in it. Second, **`POST audit/logs` exists but nothing writes to it** (only SDK readers call `GET`), so this mapper is the *sole* path into the audit log. An event it does not name is an action with no record anywhere.

**The security-critical half.** `@rocketcrm/authz`'s `AuthzAuditEmitter` POSTs `AccessDenied`/`AccessGranted` to `/audit/events` on every guarded request — denials always, allows sampled. The mapper had a case for neither. **Every permission denial in the platform's history was accepted and dropped.** Blueprint EPIC A8 ("audit log entries for every grant/revoke/check-denial") was non-functional, and there was no way to see an attacker probing for permissions.

**Fix**, in three parts, because the failure mode was silence and silence has to be made impossible rather than merely corrected:

1. `AuditAction` gains `ACCESS_DENIED` and `ACCESS_GRANTED` (migration `20260806190000`). They are *not* folded into the existing `PERMISSION_CHANGE`, which means "what this user may do was changed" — these are the outcome of a check. Conflating them would bury the probing signal among ordinary permission edits.
2. `EVENT_AUDIT_MAP` — a declarative table covering all 124 remaining events, plus an explicit `NON_AUDITABLE` set (two entries: the notification lifecycle, which has its own log, and `AuditLogCreated`, which would recurse). **Built from the real publish call sites**, not from the event names: a script extracted each payload's actual keys, so `ApiKeyRevoked` takes `keyId` rather than a guessed `apiKeyId` — a wrong key yields a record with a null `entityId`, which looks perfectly fine.
3. An unmapped event is now **recorded generically and logged as an error** rather than dropped. Losing the record is the defect; an imperfect record is recoverable.

**`check:event-audit` is the durable part** — a new CI gate failing when a published event appears in neither the map nor the exclusion set. It also fails the reverse (a mapping for an event nobody publishes), since that makes the map look more complete than it is. It reads the authz emitter separately, because those two events are not `publish()` calls and a scan for them alone would miss the most important entries in the trail.

**Verified:** the gate proved in *both* directions by planting each defect and confirming the right diagnosis. 13 new specs plus a corrected old one — `event-mapper.spec.ts` asserted `unknown event → 'none'`, which had encoded the defect as intent, so the test suite was actively protecting it. audit-service 118/118, typecheck and lint clean, `check:migrations` 30/30 (the hand-written `ALTER TYPE … ADD VALUE` was applied to a real shadow database, not just eyeballed), all six other gates green.

### P1-29 — Four shipped features requested notification templates that were never seeded

The notification half of working rule #5, checked after P0-28 closed the audit half.

`sendInput` resolves a template by the composite key `(key, channel, locale)` and **throws `NotFoundException` when it misses — before the `Notification` row is created**. So a missing template is not a degraded notification, it is no notification at all. And because callers request one by publishing a fire-and-forget `NotificationRequested` event, the throw happens inside notification-service where the publisher cannot see it: the publishing service records a successful operation and moves on.

Four keys were referenced by production code and seeded nowhere:

| Template | Feature that silently sent nothing |
|---|---|
| `export.ready` | doc 17 async CSV export completion |
| `import.completed` | doc 18 import completion — **five call sites** across crm, employee, project, task |
| `help.ticket.reply` | doc 20 help-desk reply — the blueprint specifically flagged this round-trip as "dying into email" |
| `reporting.scheduled_report` | doc 25 scheduled report delivery |

**Scheduled reports failed twice over.** Beyond the missing template, `schedules.runner` published `{ recipients, data }` while `NotificationRequestedPayload` declares `to` and `variables` — which is what `ingestEvent` reads. So `to` was undefined and `sendInput` rejects an EMAIL with no address. Two independent failures, neither visible to reporting-service. Fixed by sending the declared shape and fanning out one event per recipient, since the payload carries a single `to`.

This class of gap is not new: the seed file records `email-verification` as *"referenced by identity-service's register() since it was first built, but never seeded until doc 07"*. It was fixed by hand and then recurred four times — which is what a missing gate looks like. **`check:notification-templates`** now fails the build when a referenced key is unseeded, and separately when it is seeded only for a *different channel* (which throws identically). It resolves keys passed positionally to helper functions, not just object literals, by first finding functions that declare a `template`/`templateKey` parameter.

Two workflow templates were seeded ahead of use rather than reported as defects: `workflow.approval.pending`/`escalated` went through `LogNotifier`, an honest documented stub that only wrote a log line, so nothing reached notification-service and neither was failing at the time. They would have failed on first use the day the engine was wired up, so both channels were seeded then. **That day arrived** — §2 P0-42 replaced the stub, and the templates were live on first use rather than a release away from throwing, which is the whole return on seeding early.

**Verified:** the gate proved on both failure modes by planting each (a removed key, and a key moved to the wrong channel — the latter correctly naming all five import call sites). A `template-coverage.spec.ts` enforces the same guarantee inside the unit suite, so it does not depend on a script staying in the workflow file. notification-service 97/97, reporting-service 51/51.

### P1-30 — Eight domain events were published outside the contract catalog, and my own gate could not see them

Found by the gate from P0-28 failing on its author. `check:event-audit` scanned for `publish(EventName.X` and reported *"all 159 published events reach the audit trail"*. Workflow- and reporting-service publish **as raw string literals** — `publish('workflow.definition.created', …)` — and those names were absent from `EventName` entirely. Neither service had a single catalog entry.

The consequences compound: nothing types the event, no consumer can match it by constant, and a gate that reads only the disciplined form audits the code that was never going to be the problem. All eight reached the audit mapper as unknown names.

Extending the scan to raw-string publishes (resolving each against a reverse index of the catalog) immediately found **two more than a manual grep had** — `workflow.instance.completed` and `workflow.approval.decided`, the latter being the record of who approved or rejected what, which is the entry an approval audit is looking for. All eight are now catalogued in `@rocketcrm/contracts`, published as constants, and mapped. The gate additionally fails on any publish whose string is in no catalog entry, so the untyped form cannot come back.

**The count moved from 159 to 167** — the earlier figure was not wrong about what it measured, it measured the wrong set.

### P0-31 — The entire compliance module was unreachable: one missing line in the gateway route table

The sharpest instance of *both ends built, wire missing* found so far, because the wire is a single line.

audit-service's `ComplianceController` exposes **22 routes** — DSR requests, consent records, retention policies, legal holds, access reviews, hash-chain verification — each guarded with `@RequirePermission`. `@rocketcrm/sdk` has typed methods for all of them. The admin **Compliance Center is a real five-tab page**, not a `ModuleStub`, calling them through BFF handlers. And `apps/gateway/src/proxy/routes.ts` had no `/api/v1/compliance` entry.

The gateway falls through to a Nest 404 on an unmatched prefix, so **every compliance call 404'd**. No GDPR data-subject request could be raised or processed through the product; no legal hold could be placed; the hash chain could not be verified. The page renders a graceful "the compliance module could not be reached" card, so it never crashed — it just showed that, always. The live page crawl (§3) counted it among admin's 53 OK pages, because rendering an error state cleanly is indistinguishable from working when you are only checking for axe violations and overflow.

This also means the DSR fan-out fixed in P1-26 and the eight participants built in P1-27 sat behind an endpoint nothing could call.

**Fix:** one route entry, deliberately with **no `permission` hint**. The 22 routes span `compliance.dsr.*`, `compliance.hold.*`, `compliance.policy.*`, `compliance.review.*` and `audit.log.*`; a holder of any one is a legitimate caller, so there is no single weakest permission every caller has — exactly the mixed-audience case the table documents the hint as being omitted for. A coarse hint would have fast-failed real callers at the gateway.

**`check:route-reachability`** is the durable part: it fails when a non-`@Internal()` controller is covered by no gateway route prefix, and when a route's upstream has no controller that could serve it. Building it required handling all three `@Controller` decorator forms — `('path')`, `()` and `({ path, version })` — because a first draft that only understood the first reported three phantom problems (`/api/v1/permissions` is served by an empty-prefix controller; SCIM uses the object form and mounts version-neutral at `/api/scim`). A gate that cries wolf gets ignored, so those were run down before shipping it.

**Verified:** the gate proved in both directions, including by deleting the compliance route and watching it reproduce the original defect exactly. 11 new gateway specs; gateway 60/60; the complete chain re-checked statically end to end — BFF → SDK (`/compliance/…`, with `/api/v1` prepended by `axios-client`) → gateway route → `setGlobalPrefix('api')` + URI versioning + `@Controller('compliance')`. A complementary sweep of all **215 literal SDK paths** against the route table found only `/health` and `/health/services` unrouted, and both are served by the gateway itself.

### P0-32 — A quarter of the fleet was never built or deployed

A service reaches production through three lists that nothing kept in sync: its `Dockerfile` (it *can* be built), the image matrix in `deploy.yml` / `build-images.yml` (it *is* built), and `services:` in the Helm chart (it is deployed). Adding a service touches the repo, `docker-compose.full.yml` and the gateway route table — all exercised locally — and misses these two, which no local run or unit test covers.

**Eight of thirty services had a Dockerfile and appeared in neither workflow:** metadata (doc 27), workflow (doc 24), reporting (doc 25), and all five doc-29 HRMS services (leave, attendance, performance, recruitment, workplace).

The two halves fail differently:

- **metadata, workflow, reporting** *were* in the Helm chart. A production deploy would pull an image tag that had never been pushed — `ImagePullBackOff`, loud and obvious.
- **The five HRMS services** were absent from the chart too, so they were simply never deployed. That one is quiet: the gateway's env schema defaults each URL to `http://localhost:30xx`, so the gateway boots cleanly and proxies every HRMS route **to its own pod**, where nothing is listening. A valid-but-wrong default converts a config error at boot into a connection error at request time — the same shape as the empty `SSO_ENCRYPTION_KEY` in P1-19.

None of this is visible from the compose stack, which lists all thirty correctly. It is specific to the deployed path.

**Fix:** eight entries added to both workflow matrices; five service entries plus their `*_SERVICE_URL` config added to the Helm chart, with their `<SERVICE>_DATABASE_URL` secret keys documented alongside the others. The chart's Deployment, Service and NetworkPolicy templates all `range` over `.Values.services`, so those five now get in-cluster ingress policies automatically rather than needing separate entries.

**`check:deploy-coverage`** fails when anything with a Dockerfile is missing from either workflow or from the Helm `services:` list, and also on the reverse — a Helm entry with no Dockerfile, which would deploy an image that cannot exist. Both directions were proved by planting each defect; the phantom-entry case was caught by renaming a Helm entry and watching it report both problems at once.

**Deliberately not changed:** `infrastructure/kubernetes/base/` carries only 7 workloads, but its own header says it is *"the gateway and the five foundation services"* and the README names Helm as *"canonical for multi-env deploys"*. It is intentionally partial and says so, so the gate targets Helm rather than expanding a documented example into a second full fleet definition.

**Verified:** all ten gates green; Helm values structurally validated (35 entries, every one carrying `image`/`port`/`servicePort`/`healthPath`/`portEnv`), and each new `portEnv` checked against the variable the service's own `configuration.ts` reads. `helm template` could not be run — no helm binary on this host (§8.3), so the chart is verified structurally rather than rendered.

### P1-33 — Task recurrence: the model shipped, the engine never did

The first of §8.8's deliberate feature deferrals to be built, and it had a defect attached.

Doc 30 added `TaskRecurrence` — frequency, interval, count, until, occurrences, active — with a schema comment reading *"next instance materializes when the current one enters a done column (see tasks.service recurrence logic)"*. There was no such logic. **The only reference to the model anywhere in the service was `recurrence: true` in a Prisma include**, and there was no API to create a rule either. The deferral was documented; the comment describing the engine as existing was not.

**Built:** a pure rule module (`tasks/recurrence.ts`) plus `materializeRecurrence`, hooked to the existing done-column transition alongside the dependency-unblock notification. `PUT`/`DELETE /tasks/:id/recurrence` manage the rule under `task.update`, and the SDK gained typed methods.

The decisions worth recording, since none are forced by the schema:

- **The rule moves to the new instance.** `taskId` is `@unique`, so a series has one live rule; carrying it forward keeps "the recurrence" meaning the one on the open task, and `occurrences` increments as it moves.
- **The next due date is measured from the old *due* date**, not the completion time, so a weekly task closed three days late stays on its day of the week. Undated tasks fall back to completion time.
- **The start date shifts by the same delta**, preserving the lead time rather than recomputing it.
- **Checklist items copy unticked**; a recurring checklist arriving pre-ticked would be useless.
- **The sprint is dropped, the epic kept.** The sprint the original sat in has likely closed, and silently adding work to a closed sprint corrupts its burndown. Epics outlive sprints.
- **Month arithmetic clamps rather than rolls over.** `setMonth` on the 31st gives 3 March; "monthly on the 31st" means 28 Feb, and once it rolls every later occurrence inherits the drift.
- **A recurrence failure never breaks closing the task** — the user's action succeeded, so the error is logged, not surfaced.
- **`count` and `until` together are rejected.** Both are end conditions; accepting both means one is a lie and the caller cannot tell which fired.

**Verified:** 33 new specs (15 on the rule arithmetic including leap years and month-end clamping, 18 on materialization), task-service 164/164, all gates green. Also corrected the schema comment so it describes the code rather than an intention.

### P1-35 — the recurrence rule was loaded on every task read and thrown away

Finishing P1-33 through to the UI surfaced the missing link between them. `FULL_INCLUDE` has loaded `recurrence` since doc 30, but **`toView` never mapped it and the SDK `Task` type had no such field** — so every task-detail read fetched the rule from Postgres and discarded it before serialising. No client could see whether a task repeated, which is why the absence went unnoticed: there was nothing to display it in either.

Mapped in `toView`, added to the SDK model, and the portal now has a **Repeat card** on task detail: current rule in words ("Every 2 weeks · 7 of 12 remaining"), a frequency/interval editor, and an *Ends* selector offering never / after N times / on a date — one control rather than two free fields, because `count` and `until` are mutually exclusive server-side and offering both would make that rejection reachable.

Two details the card exists to make visible: it says the next task appears *when this one moves to a done column* (the engine is otherwise invisible — nothing happens on save), and it warns that editing a rule does not reset instances already generated.

**Verified:** 10 component specs, portal 110/110, all ten gates green. The deferral list in §8.8 is also corrected: it claimed custom fields were "wired for leads only" and bulk/export "for CRM only", but doc 30 wired all three for task-service as well — the note understated what exists.

### P0-36 — 29 of 30 services could not start a workflow

workflow-service (doc 24) supports three trigger types, and `EVENT` is the one the design rests on: all four legacy approval chains it exists to replace are seeded as `EVENT` workflows — `timesheet.timesheet.submitted`, `sales.deal.stage_changed`, `wbs.plan.submitted`, `project.request.submitted`. The engine matches them, the admin designer offers them, and `POST /workflows/trigger` is documented as where "owning services (or the future event bus)" deliver.

**Nothing delivered to it.** Doc 24 recorded auto-triggering as deferred because events were log-only; doc 30 then hand-wired a bespoke `WorkflowTriggerClient` inside task-service for three task events — the only caller the endpoint has ever had. So a tenant admin could build, publish and activate an EVENT workflow on any of the other 29 services and it was incapable of firing, with no error anywhere. P0-23 laid the first mile of this pipe; this is the branch that was never connected to it.

**Fix:** workflow-service becomes the third subscriber of the platform event transport, alongside audit and notification. A new `@Internal() POST /api/v1/workflows/events` takes the raw `IntegrationEvent` envelope, and `deliverIntegrationEvent` forwards to it on the same fire-and-forget terms as the other two.

Three design points, each chosen against a specific trap:

- **Match on `triggerEvent` alone, and take `entityType` from the definition that matched.** The existing `triggerByEvent` requires the caller to supply both. That is fine when an owning service calls it and wrong for a generic transport, because the entity type is not derivable: `wbs.plan.submitted` drives a workflow typed `wbs`, not `plan`, and `project.request.submitted` one typed `project-request`, not `request`. Any derivation would have missed two of the four seeded chains, and the only symptom would have been a workflow that never ran. The definition is the thing that knows.
- **Forward everything tenant-scoped, rather than an allowlist of "interesting" events.** Which events matter is per-tenant database state the transport cannot see, and a static list would stop matching the day someone adds an event — the failure mode `deliversToNotifications` was written to avoid. Cost is one extra concurrent unawaited hop per mutation, answered by a single indexed lookup on `(tenantId, triggerEvent)`.
- **Do not feed workflow-service its own events back.** No hop count survives the envelope, so a workflow triggering on `workflow.*` would complete, publish, and start a *fresh* instance under a new entity id — past both the `maxHops` guard and the same-entity cooldown. The cut is deliberate and costs something real: you cannot currently chain a workflow off an approval outcome. Two independent tests break the cycle (`source` and the `workflow.` namespace) because `source` comes from an env-overridable service name and the namespace is a convention, so neither should be trusted alone.

The `entityId` is the one thing that genuinely needs per-event knowledge, and audit-service already declares it as `EVENT_AUDIT_MAP`'s `idKey`. Rather than copy that table — two lists that must agree, with nothing enforcing it, which is how several findings in this document happened — `event-subject.ts` derives `<entity>Id` and names only the exceptions, and its spec reads audit-service's real source and fails on any disagreement. **31 of the 127 mapped events diverge**, and every override was taken from that comparison rather than by eye; the first hand-written attempt had five wrong and four missing. When it cannot resolve an id it logs an error naming the key it looked for, because a workflow that matched and could not run must not look like one nobody configured.

task-service's bespoke client is deleted: with the transport delivering, keeping it would fire each task event twice, and the cooldown only catches the duplicate while the first instance is still in flight — a fast notify-only workflow would genuinely run twice. Its extra payload fields (`status`, `priority`, `assigneeId`) moved onto the published events, which are now the only thing carrying what an entry condition reads.

`check:deploy-coverage` gained a matching check. The subscriber URLs are deliberately optional at runtime, so nothing verified them, and an absent one switches off a whole capability with no error — exactly how this and P0-24 both stayed hidden. Verified by removing the URL and watching the gate name it.

**Verified:** 12 new specs (5 on ingest behaviour, 11 on subject resolution incl. the cross-check, 5 on transport fan-out), workflow-service 94/94, task-service 165/165, common 146/146, authz 48/48; the rendered compose config shows all 32 containers receiving `WORKFLOW_SERVICE_URL`.

### P0-37 — every domain event, notification and authz decision was POSTed to a 404

Found while adding the third subscriber: the two that already existed were addressing endpoints that had never existed.

Every service bootstraps `setGlobalPrefix('api')` with URI versioning at `v1`, so audit-service's `@Post('events')` on `@Controller('audit')` answers at `/api/v1/audit/events` — as its own e2e spec asserts. The transport built `` `${AUDIT_SERVICE_URL}/audit/events` ``, and `AUDIT_SERVICE_URL` is `http://audit-service:3004` in `.env.example`, `docker-compose.full.yml`, the Helm values and the base configmap. No prefix anywhere. `AuthzAuditEmitter` has had the same bug since doc 02.

So **both P0 fixes from the previous pass were inert in every real deployment**, and a third defect predated them:

| Sender | Intended target | Actual result |
|---|---|---|
| `deliverIntegrationEvent` → audit (P0-23) | the audit trail | 404 — entity History still empty |
| `deliverIntegrationEvent` → notification (P0-24) | the mailer | 404 — **still no transactional email** |
| `AuthzAuditEmitter` → audit (doc 02) | decision audit | 404 — never recorded |

Two things hid it. The failure logs as `event.publish_failed … HTTP 404`, which reads as "the subscriber is down" in a service expected to warn when a subscriber is down. And **the unit specs pinned the wrong URL as the expected value** — `expect(url).toBe('http://audit:3004/audit/events')` — so they agreed with the defect. That is the third time in this audit a spec has encoded a bug as intent.

The live verification recorded for P0-23 does not contradict this: its rows establish separately that `EventPublisher.publish()` was invoked and that `POST /audit/events` returned `{"recorded":true}`. The second was reached directly, not through the transport's URL construction, so the compose-configured path was never exercised. Worth stating plainly — the check looked end-to-end and had a seam in the middle.

**Fix:** the three paths are declared once in `@rocketcrm/common` and consumed by both senders. The regression net is on the *receiving* side, where it belongs: each of the three services now has a spec that resolves its own controller's real route from Nest's `PATH_METADATA` and from the actual `main.ts` bootstrap, and asserts it equals the exported constant — so it fails if the controller moves, the endpoint is renamed, or the global prefix or default version changes. Each was proven by planting the defect: renaming `@Post('events')` fails with `/api/v1/workflows/event`, and restoring the old constant fails the prefix assertion.

**Verified:** audit-service 119/119, notification-service 98/98, common 146/146, authz 48/48.

### P1-38 — task-service could not be seeded

Surfaced by typechecking the touched projects. Doc 30 added `projectId` to `TaskStatusColumn` and widened its unique key from `[tenantId, key]` to `[tenantId, projectId, key]`; the seed still upserted on `tenantId_key`, and its task fixtures used lowercase priorities against a `TaskPriority` enum. `prisma db seed` has therefore thrown for task-service since doc 30.

It stayed invisible because CI typechecks `tsconfig.app.json`, which covers `src/**` only — `prisma/**` and `test/**` are in the broader `tsconfig.json` that nothing runs. Fixed (upsert key, `as const` priorities); the wider blind spot is recorded in §8 rather than papered over, since making CI typecheck seeds fleet-wide is a separate change.

### P1-39 — activating a system workflow put the same record in the approvals inbox twice

A direct consequence of P0-36, and worth stating as one rather than filing under "future cutover work".

The four seeded system workflows re-create the four hard-coded approval chains, and both paths run during cutover — deliberately, since the workflows seed `isActive: false` and the legacy chains stay authoritative until a per-chain cutover. That was behaviour-neutral only because **nothing could start a workflow**. Now that events reach the engine, a tenant that activates `system.timesheet-approval` gets a workflow approval for a submitted timesheet *and* keeps the legacy row — and `/actions` reads both sources.

The duplicate is not cosmetic. The two rows carry different `approveUrl`s: the legacy one marks the timesheet approved directly, leaving the workflow instance **waiting on an approval that will never come**. The inbox was offering that path as the first of two identical-looking buttons.

`/actions` now collapses a record claimed by the workflow engine down to its workflow row, which is the one that settles both systems — the seeded workflow's second step is an action calling `timesheet.approve`, so approving there also clears the legacy status.

Three details:

- **workflow-service already returned `entityType`/`entityId` on every pending approval**; the portal's `RawWorkflowApproval` interface simply did not declare them, so they were parsed and discarded. The join key existed the whole time.
- **The governance row matches on its deal, not its own id.** A deal's legacy row is keyed to the *governance approval*, and the workflow is keyed to the deal; comparing `id` to `entityId` would never have matched, and the dedup would have looked implemented while doing nothing.
- **It only ever drops a legacy duplicate, and only when the workflow section loaded.** If workflow-service is down there is nothing to dedupe against, so the legacy rows stay — hiding work because a service is unreachable is the one outcome worse than showing it twice.

The deeper cutover is still owed and still deferred: the legacy approve APIs remain live, so a detail-page approve button can still settle a record out from under a running workflow. That is a per-chain freeze-and-delete, not an inbox change.

**Verified:** 4 new specs (collapse, deal-vs-approval-id matching, workflow-source-down, and no false match across entity types), proven by removing the collapse and watching two of them fail; portal 114/114.

### P1-40 — CI's typecheck could not see any service's seed, and that was fleet-wide

P1-38 found task-service's seed broken since doc 30 and recorded the blind spot as §8.11. Measuring it: every service's `typecheck` target ran `tsc -p tsconfig.app.json`, whose `include` is `src/**` only, while the broader `tsconfig.json` also covers `prisma/**` and `test/**` and **nothing ran it**. ts-jest typechecks specs it executes, but its `rootDir` is `src`, so seeds were checked by nothing at all.

Swept all 36 services and packages under the full `tsconfig.json`: **zero errors** beyond the one already fixed. So the blind spot had produced exactly one defect — but it had no floor, and the next one would have been equally invisible.

All 31 service/gateway typecheck targets now run `tsc -p tsconfig.json --noEmit`. Proven by planting a lowercase enum value back into task-service's seed and watching `nx run @rocketcrm/task-service:typecheck` fail on it.

A side benefit worth recording, since it is a documented footgun in `CLAUDE.md`: typecheck and `nest build` previously shared `tsconfig.app.json`, so they shared one `tsconfig.app.tsbuildinfo` — the exact mechanism behind "a build succeeds but `dist/main.js` is missing", hit twice. They now write separate build-info files.

### P1-41 — two of the workflow engine's action types called the wrong thing, or nothing

P0-37 was a URL built wrong. Rather than assume it was unique, I swept every internal URL construction in `packages/`, `services/` and the gateway — `fetch(\`${…}\`)`, `const url = \`…\``, `axios.*`, `baseURL`. All 14 `fetch` sites and every `const url` carried `/api/v1` correctly. But the sweep surfaced a different class of the same mistake in the workflow engine's action executor, which builds its targets from a switch.

**`update-field` pluralised the entity type.** `` `/api/v1/${entityType}s/${entityId}` `` is right for four of the five entity types a seeded workflow uses — `timesheet`→`timesheets`, `deal`→`deals`, `task`→`tasks`, `project-request`→`project-requests` — and wrong for the fifth: WBS plans are served at `/api/v1/wbs`, so it produced `/api/v1/wbss/{id}`. Every update-field step on a WBS workflow PATCHed a 404 and reported `{ok:false, status:404}` onto the instance timeline, which reads as *the target service rejected the update* rather than *we invented a URL*. `entityType` is free text on a definition, so the same trap waited for anything a tenant named. Now an explicit prefix map, and an unlisted type fails as a visible, specifically-worded error instead of a guessed URL.

**`webhook`/`http` never called the configured endpoint.** `validateAction` requires `params.url` to be an absolute HTTPS URL and rejects the step otherwise — so an author configures a real endpoint and the engine confirms it. `resolveCall` then returned `path: ''`, and the executor built `${gatewayUrl}${path}`, so **every webhook action POSTed its payload at the internal gateway root and the validated URL was never read**. The action type has never called anything external. Seventh instance of both-ends-built-wire-missing, and the only one so far where the validation of the unused value is what makes it convincing.

Fixing the second exposed a third thing that had to be got right rather than inherited: the executor attached `x-internal-auth`, `x-tenant-id` and the actor headers to **every** call. Honouring the configured URL without changing that would have handed the shared service-to-service secret to whatever host a tenant put in the config — a credential that authenticates as the platform to every service. External calls now carry only a correlating `x-workflow-instance`.

Both are reachable: the admin designer's step editor takes the action config as JSON, so `webhook` and `update-field` are as available as the seeded `timesheet.approve`.

**Verified:** 14 new specs, both defects proven by restoring each (the pluralisation reproduces `/api/v1/wbss/p-1`; the dropped URL reproduces a POST to `http://gateway:8080` — and the header assertion caught the secret going with it). workflow-service 108/108, typecheck + lint clean.

### P0-42 — an approver was never told an approval was waiting

Eighth instance of both-ends-built-wire-missing, and the one P0-36 turns from documentation into a defect.

The workflow engine's `Notifier` port had exactly one implementation, `LogNotifier`, whose whole body was a `logger.log` line. Every notification the engine has ever raised — *an approval is waiting for you*, *this approval breached its SLA and was escalated to you*, and every `notify` step an author configured — produced a log line and reached nobody.

That was defensible when it shipped. Doc 24 recorded the real-delivery swap as a follow-up, and until the event transport started delivering to workflow-service **no workflow could start**, so no notification could be owed. Both halves have now changed: workflows fire, approvals get created, and the assignee is told nothing. The only way to find work assigned to you is to happen to open `/actions` — which is the surface that exists *because* approvals are supposed to find you.

**`NotificationNotifier` publishes `NotificationRequested`** rather than adding a fifteenth bespoke HTTP client. That is how the other fourteen call sites across identity, help, crm, employee and ops request delivery, and the shared transport already routes any event carrying `channel` + `template` to notification-service — including the `/api/v1` prefix it took P0-37 to get right. The transport does not feed workflow-service its own events back, so this cannot re-enter the engine.

Three things the swap had to decide, none of them free:

- **Fan out per recipient.** notification-service's ingest creates one notification per event; a recipient array sent once would have delivered to the first and dropped the rest.
- **Channel from the recipient's shape when unset.** EMAIL requires a `to` address and IN_APP requires a `userId` — notification-service's rules, enforced with a throw *inside that service*, where a fire-and-forget publisher never sees it. Approval steps address user ids and carry no channel; notify steps may be configured with addresses. Deriving from the recipient makes both work without the author stating it, and an explicit channel is still honoured.
- **An unaddressable recipient is logged as an error and skipped, not published.** Publishing it would have been recorded as sent and then failed silently one service away.

The two templates were seeded two passes ago against exactly this swap, so they are live on first use rather than a release away from throwing. The seed comment describing `LogNotifier` as the current path is corrected — a stub's documentation outliving the stub is its own small defect.

**Verified:** 11 new specs, proven by suppressing the publish and watching 6 of them fail. workflow-service 119/119, typecheck + lint clean, `check:notification-templates` still resolves both keys.

### P1-43 — custom fields were a platform capability for two of eight entities, and six dead scaffolds pretended otherwise

metadata-service's entity registry names eight target entities, each carrying a `wired` flag whose meaning is "the owning service stores and validates custom-field values end to end". Doc 23 wired `leads`; doc 30 wired `tasks`. **The other six sat at `wired: false` for two documents** while the admin Field Manager listed all eight and let a tenant author definitions against any of them.

The failure a stale flag produces is the worst available kind: an admin defines a field, the UI accepts it, and every write silently drops the value because the owning service has no column for it.

Contacts, companies, deals, projects, tickets and employees now each have a `customFields` JSONB column with a GIN index, validation on create and a **merge** on update. All 30 migrations still match their schemas, so the hand-written SQL is exactly what `prisma migrate diff` expects.

**Two defects found on the way.**

*A lead PATCH replaced its custom fields instead of merging them.* A PATCH sends only what changed, and `applyFieldDefaults` restores only keys that declare a default, so every other custom field was silently cleared. task-service merged from the start — the two shipped implementations disagreed on the same operation, and the one that lost data was the older one.

*Six services shipped a bespoke `<Entity>CustomField` side table that no code has ever touched.* project, help, employee, talentory, timesheet and wbs each have one in their baseline migration; searching the whole repository finds them only in Prisma's generated client, which mentions every model unconditionally. They are dropped. With no code path able to insert a row they cannot hold one, and leaving them would put two things called "custom fields" in one schema — which is how the next person implementing them picks the wrong one. The three services outside doc 23's wired set get the removal *without* a replacement column, because adding storage that nothing validates is the original mistake in a new shape.

**`check:custom-fields` makes the flag mean something.** It fails when an entity claims `wired` and its owning service lacks the column, the GIN index, the `validateCustomFields` call or the `mergeCustomFields` call — each of which alone leaves the feature broken in a different way — and fails the reverse too, since under-claiming sends authors away from something that works. It caught task-service on its first run: it merged correctly but inline, so the check could not see it. Now consistent.

**Verified:** 13 new specs; the gate proved by deleting a GIN index and watching it name the entity, the merge proved by removing it and watching a spec fail. crm 44/44, sales 49/49, project 68/68, help 37/37, employee 35/35, task 165/165, timesheet 65/65, wbs 50/50, talentory 19/19; twelve gates green.

### P0-49 — every employee could request unlimited leave, because entitlements were unwritable

The leave module ships `LeaveType`, `LeavePolicy` (accrual frequency and amount, max accrual, carry-forward days, prorate-on-joining, negative-leave cap), `LeaveBalance` and a request flow that checks the balance before letting a request through. **Nothing anywhere could create a `LeaveBalance` row.** `findAll` read them; `adjust` updated one *by id* and 404s when it does not exist; the request flow only ever ran `update`/`updateMany` against existing rows. So `allocated` and `carryForward` had no writer at all, the balances list was permanently empty, and the entitlement check — wrapped in `if (balance)` — could never be true.

The consequence is not a blank screen. It is that allocation, carry-forward, the negative-leave cap and the `Insufficient leave balance` guard were all built, all correct, and all unreachable: every request skipped straight past them.

Fixed with `PUT /leave/balances`, an upsert keyed on the schema's own `(tenantId, employeeId, leaveTypeId, year)` unique so re-running an annual allocation neither fails nor duplicates — and one that writes only `allocated`/`carryForward` on the update path, because overwriting the row on re-grant would silently erase leave people had already taken. `leave.balance.manage` had been in the catalog with no route behind it, grantable and unlocking nothing, exactly the P1-44 shape. The SDK gained the method so the endpoint has a caller.

**The silent-skip half matters more than the missing endpoint.** With no balance row, `create` did not reject — it quietly granted. Now an *active* `LeavePolicy` is treated as the tenant declaring the leave type tracked, so a tracked type with no allocation is an error naming the fix, while a type with no active policy stays deliberately untracked.

Found by `check:field-writers` (below), not by reading the module.

### P0-50 — CI lint had been failing on `main`

Three services were red — attendance, leave and tenant — confirmed by stashing this session's work and re-running against a clean tree. Every error was a symptom of something real, not lint pedantry:

- **leave-service:** `approve` accepted a `dto` and never used it. `ApproveRejectDto` has always carried a `note`; `reject` stores it as `rejectionNote`; `approve` had no column to put one in and dropped it. Fixed with an `approvalNote` column and an additive migration (P1-51) rather than by deleting the parameter.
- **attendance-service:** `ApiOperation` imported and unused in two controllers — because eight routes carried no summary at all, against the convention the OpenAPI export depends on. `IsNumber` imported and unused in `shift.dto` — because `workingDays: Int[]` had only `@IsArray()`, so `["monday"]` reached Prisma and came back as a 500 instead of a 400 naming the field (P1-52). While writing those summaries I described a shift as carrying "break and grace minutes"; the model has neither, and the summary was corrected before it shipped.
- **tenant-service:** a pointless `updated` binding, and a spec that called `archive` a second time and never looked at the result — strengthened to assert the idempotent path still returns the tenant, since a caller that gets `undefined` cannot tell "already archived" from "failed".

### P1-53 — `?page=2` returned 400 on two list endpoints

attendance and recruitment declared `@IsNumber() page` with no `@Type(() => Number)`. Every service bootstraps `ValidationPipe({ whitelist: true, transform: true })` — **without** `enableImplicitConversion` — so a query parameter arrives as a string and a bare `@IsNumber()` rejects it. Both endpoints call `normalizePagination`, so pagination was intended and simply unreachable. Reproduced through the real pipe before fixing, and pinned by specs that run the pipe rather than inspecting decorator metadata, because the failure lives in the interaction between the two.

### New gate: `check:field-writers`

The check that found P0-49, and a generalisation of the pattern behind nine findings in this audit: **a Prisma field a service reads that nothing can write.** P0-45 was its purest form — `HelpTicket.assigneeId` was read to route reply notifications and written by nothing, so the column was null on every row that ever existed.

It parses the TypeScript AST. The regex draft was actively misleading and worth recording: it read `this.logger.error(...)` as a read of an `error` column, missed shorthand `data: { workMinutes }` writes and `title!: string` DTO declarations, and — worst — stripped `//` comments before string literals, so a URL inside `'http://host'` left an unclosed quote that swallowed real code and **changed which fields it reported between runs**. Each version produced a confident, wrong list.

Its limits are stated in the script rather than implied: it catches a field with no writer *anywhere*, but a DTO property alone satisfies it, so a field declared in a DTO and never threaded into the `data:` block would still pass. Tightening that means dropping DTO declarations as evidence, which then misfires on every field written through a `data: { ...dto }` spread. Verified by planting both halves — deleting only the assignments does not trip it; deleting the DTO properties too does.

1292 fields across 30 services, two findings, both real.

### P0-48 — the legacy approve routes could still settle a record a workflow owned

P1-39 stopped `/actions` from *showing* a legacy approval row for a record the workflow engine had claimed. That closed the visible half. It did not close the hole: a detail-page approve button, a bookmarked link, or any API client could still call the legacy route directly and mark the record approved while the workflow instance sat waiting on an approval that would never arrive. The audit recorded this honestly as "a per-chain freeze-and-delete, not an inbox change" and deferred it. This is that work.

workflow-service gained an `@Internal()` `GET /workflows/instances/claim` answering "is a RUNNING instance settling this record?", backed by the `[tenantId, entityType, entityId]` index that already existed. A new `WorkflowClaimClient` in `@rocketcrm/common` wraps it, and all four chains consult it before writing — timesheet approve/reject, WBS plan approve/reject, deal governance approve/reject, project request approve/reject. Before, not after: a guard that runs after the update has already produced the split it exists to prevent, which is why each spec asserts the write did not happen rather than only that the call threw.

Three decisions, each of which is a way to get this badly wrong:

- **The workflow must not be frozen out of its own approval.** The seeded workflows settle their records *by calling these very routes* — the timesheet workflow's second step is an action invoking `timesheet.approve`. An unconditional freeze would therefore block the instance from completing the approval it is waiting on: a deadlock, not a stale row, and one that would have looked like the feature working right up until the first tenant activated a workflow. The guard exempts callers carrying `x-workflow-actor`, which travels only on workflow-service's internal calls and is already authenticated by `InternalAuthMiddleware`; the header is now threaded into `RequestContext` next to `x-restore-of`.
- **It fails open.** An unreachable workflow-service permits the legacy action and logs a warning. This guards consistency, not authorization — making every approval on the platform unavailable whenever one service is down turns a workflow-service outage into a company-wide work stoppage, which is strictly worse than the rare split it prevents.
- **Deal governance checks the claim against the deal, not the governance approval row.** The workflow is keyed to the deal. Checking the approval id would never match, and the guard would look implemented while doing nothing — precisely the trap P1-39 had to avoid in the inbox dedup, in a new place.

`cancel` on a project request is left unguarded on purpose: that is the requester withdrawing their own request, not an approver settling a decision behind the workflow's back, and blocking someone from retracting their request because an admin activated a workflow would be the worse failure. Only `RUNNING` instances count, for the same reason — freezing on a completed or cancelled instance would strand the record with no way to settle it at all.

Adding the constructor parameter broke all four services' approval specs at compile time until each was given a claim mock. Worth stating precisely, because the first version of this note overstated it: **CI does catch this** — jest exits 1 on a suite that fails to compile, verified by planting a type error and checking the exit code. What it does *not* do is show up in the line a human reads. The summary prints `Tests: 39 passed, 39 total` with no failures, and only `Test Suites: 1 failed` above it says a whole file never ran. So the risk is a person skimming for "did the tests pass", not a red build sneaking through green.

This is the **freeze**. The **delete** — removing the legacy routes outright — still needs a release cycle in which no tenant is on the legacy path, and stays deferred.

**Verified:** common 163, workflow 123, timesheet 68, wbs 53, sales 62, project 78. Every guard proven by planting its defect: removing each service's claim call failed exactly 3 specs per service, removing the workflow-actor exemption failed the deadlock spec, and making the client fail closed failed both outage specs. All repo gates green.

### P0-45 — ticket assignment had no writer, so every customer reply notified nobody

`HelpTicket.assigneeId` is read in exactly one place: `addComment` decides who to email when someone replies — the agent notifies the reporter, the reporter notifies the assignee. Nothing anywhere wrote the column. `UpdateTicketDto` exposed `assigneeName` (a display string) and no id; `create` never set one. The field was null on every row that has ever existed, so the reporter-replies branch resolved to `undefined` and **every reply a customer posted reached nobody**. The ninth instance of the pattern this audit keeps turning up: both ends built, the wire between them missing.

The spec covering that branch is the part worth dwelling on. It seeded `assigneeId: ASSIGNEE` into its shared fixture, so it asserted the notification fires against a ticket state no production code path could construct. It passed on the day it was written and would have passed forever, guarding nothing. That is the failure mode a green suite is worst at showing you.

Fixed by giving the field a writer, following the `hasOwnProperty` convention `Project.clientId` already uses — key absent means leave alone, `null` means unassign, a uuid means reassign — plus its own `assigned`/`unassigned` activity row and a notification to the new assignee. The fixture now defaults to `assigneeId: null` (what `create` actually produces); the tests that need an assignee set one through `update`, the way a caller would; and a new case pins the genuinely-unassigned path so "nobody to notify" stays a real state rather than a bug in disguise.

### P1-46 — a deal's owner could not be changed

Same shape, one field over. `Deal.ownerId` was stamped once at create — to whoever created the deal — and `UpdateDealDto` had no `ownerId`, only `ownerName`. Reassignment through the API changed the display string and left the id pointing at the original creator indefinitely, so the two halves of "who owns this" disagreed on every deal that had ever changed hands. Fixed the same way, with an `owner_changed`/`owner_cleared` activity row; `create` now honours an explicit `ownerId` and still defaults to the caller.

### P1-47 — bulk actions for the four remaining list services

`POST <entity>/bulk` now exists for project, sales, employee and help, on the shared `resolveBulkIds`/`runBulk` helpers. Unlike export — one route shape reused four times — each entity needs its own action set and its own per-action permission mapping, which is why this trailed export by a pass.

Every action re-checks its specific catalog key against `@AuthzGrants()` inside the handler, because the route-level `@RequireAnyPermission` is a union: without the inner check, holding `sales.assign` would let a caller bulk-delete a pipeline. Actions route through the single-record service methods rather than writing rows directly, so a project archived in bulk still stamps `archivedAt`, writes its activity row and emits `ProjectArchived` — indistinguishable in the audit trail from one archived by hand.

Two actions are deliberately absent, and the reasons are worth recording so nobody adds them later assuming they were forgotten. Deal `change-status`: status is derived from the stage's `isWon`/`isLost` flags, so letting a caller set it directly would put status and stage out of step. Ticket `delete`: help has neither a `delete` catalog key nor a service method, and bulk is the wrong place to introduce a destructive operation that no single-record route offers.

**The frontend needed a refactor first.** The two existing bulk lists (leads, task backlog) had each hand-rolled ~200 lines of the same thing: selection state, the select-all-matching toggle, the server dry-run, per-action parameter inputs, the succeeded/failed toast. Four more copies would have meant five implementations of the dry-run step — the only thing standing between "delete the 12 I selected" and "delete the 4,300 matching the filter I forgot was applied." That machinery moved into `@rocketcrm/ui` as `useBulkActions`, with `can` and `onDone` as the only app-specific seams, the same adapter pattern `PermissionGate` uses. Leads migrated onto it, which is what proves the abstraction against a case that already worked.

Two UI judgement calls: ticket bulk lives in the **admin** support console, not the portal's `/help` page — that page is a customer's own ticket list, where "assign" and "resolve" are not the reader's to perform. And projects render as a card grid with no checkbox column, so `OpportunityCard` gained an opt-in labelled checkbox rather than a click-anywhere-to-select card, which would have made a project impossible to open once selection mode was on.

Also closed here: the previous pass's `GET <entity>/export` routes shipped for these four services with **no SDK method**, so no UI could call them. Added alongside the bulk methods.

**Verified:** help 49, sales 59, project 74, employee 42, ui 147, sdk 137, portal 114, admin 93. Five defects planted to prove the new specs are not vacuous — removing the `assigneeId` write, capping the bulk run at one id, ignoring the server dry-run count, skipping the dry-run entirely, and no-oping select-all-matching — each failed exactly one spec. `check:notification-templates` caught the new `help.ticket.assigned` template on its first run, which is what that gate exists for. All repo gates green; both frontends build.

### P1-44 — three export permissions existed with no route behind them

`project.export`, `sales.export` and `employee.export` have been in the permission catalog since the modules shipped. Nothing served them. A tenant admin could grant "can export projects" to a role, see it in the RBAC UI, and there was no endpoint that permission unlocked — the inverse of the usual gap, and just as misleading.

All four remaining list services now serve `GET <entity>/export`: projects, deals, the employee directory and help tickets, through the same `ExportGateway` crm- and task-service already used (sync under the row cap, an ops-service job above it). `help.export` was genuinely absent from the catalog and is added.

Two things the work forced, both worth stating:

- **Each service's list filter had to be extracted from `findAll` first.** All four built their `where` inline, so an export would have had to restate it — and an export that resolves different rows from the list the caller is looking at is a mismatch nobody would think to report as a bug. `buildWhere` is now shared by both.
- **The route must be declared before `@Get(':id')`.** Nest matches in declaration order, so `export` would otherwise be parsed as an id and 422 on the UUID pipe — the same ordering trap the `clients/summary` route already carried a comment about.

The export covers everything matching the current filter, not the page in view: an export that silently returned 20 of 4,000 rows would be worse than none.

**Verified:** project 68/68, sales 49/49, employee 35/35, help 37/37; `check:permissions` 263 keys against a 321-key catalog; `check:route-reachability` clean; all five touched services lint and typecheck clean.

### P1-34 — `@rocketcrm/sdk:test` had been failing on `main`

Found while adding the recurrence SDK methods: the package enforces an 80% global line-coverage threshold and sat at **71.47%** — confirmed on clean `HEAD` before any of this work, so `nx run-many -t test` (a CI gate) was red independently.

The cause is the drift pattern again. Doc 11 built the SDK suite and left `core/` at 98.6%. Docs 24, 25 and 29 then added seven service clients — workflow, reporting, and the five HRMS ones — **with no specs at all**, each sitting at 0%. They are the same services P0-32 found missing from the CI image matrices and the Helm chart: three separate lists, one root cause.

**Fixed with tests, not by moving the threshold.** URL-building specs for all seven (plus the two new task methods) took `services/` from 59.8% to 82.9% and the package from 71.5% to 87.0%. Lowering the bar would have been faster and would have removed the only thing that noticed.

### P2-22 — The consent endpoint could hang indefinitely

Every outbound call in the marketing app bounds itself with `AbortSignal.timeout(4000|5000)` except `POST /api/consent` → audit-service. Its `catch` already treats failure as non-blocking, but with no timeout an audit-service that accepts the connection and never answers holds the handler — and its Next.js request slot — forever. Same shape as P1-10. Timeout added; a spec asserts the signal is present, since this is the kind of thing that is invisible in review.

---

## 3. Live page audit

135 routes × {desktop 1440×900, tablet 834×1194, mobile 390×844}. Screenshots in `docs/audit/shots/`; structured results in `docs/audit/visual-audit.json`. Reproduce with `node scripts/visual-audit.mjs [--apps …] [--viewports …] [--delay ms]`.

Three full crawls were run: a baseline, a post-token-fix pass, and a confirming pass after everything below was rebuilt into the images. **The third crawl reports zero serious/critical accessibility violations and zero horizontal overflow across 405 page/viewport combinations** — up from 178 contrast nodes in the second pass and 246 failing combinations in the first.

| Pass | ok | other |
|---|---|---|
| portal · desktop / tablet / mobile | 44 / 44 / 44 | 9 skipped + 3 error-state each (identical across viewports) |
| admin · desktop / tablet / mobile | 53 / 53 / 53 | 1 skipped + 1 crawl-error each |
| customer · desktop / tablet / mobile | 17 / 17 / 17 | — |
| marketing · desktop / tablet / mobile | 7 / 7 / 7 | — |

Totals: `ok=363`, `skipped-no-instance=30` (dynamic routes with no seeded record — deliberately not fabricated), `error-state=9`, `crawl-error=3`. **serious/critical axe nodes: 0. max horizontal overflow: 0px.**

Every non-`ok` result is now identical across all three viewports, which is what a *stable* crawl looks like — the earlier runs varied per viewport because of transient connection failures. The 3 `crawl-error`s are all `admin/queues`, diagnosed and fixed as P1-10. The 9 `error-state`s are portal `/sales`, `/tasks` and `/org-chart` at three viewports each, and are **an artefact of the crawl, not a product defect**: the portal logs show 262 × HTTP 429 from the gateway's 120 req/min rate limit. Each portal page makes 8–10 gateway calls (`/actions` alone fans out to six approval endpoints), so a crawler pacing at 1.1 s per page sustains several times the limit; the SDK retries, exhausts them, and the page falls into its error boundary — which is arguably the correct behaviour for a genuinely rate-limited user.

**A correction to the first version of this report.** It claimed "zero horizontal overflow on all 385 combinations" and attributed 68 `redirected-to-login` results to the e2e login-helper defect. Both were wrong. The crawler has its own login, unrelated to the e2e helper — and when that login failed transiently, the crawler carried on and screenshotted the *login page* 56 times, once per route. Those images were byte-identical, and they counted toward the 385. An entire viewport pass reading as coverage when it captured nothing is a worse failure mode than crashing, so the crawler now retries login with backoff past the gateway's rate-limit window and, if it still fails, records one loud `login-failed` and abandons the pass rather than manufacturing 56 useless results. That is why the second crawl reports 350 combinations rather than 385: the number went down because it got honest.

**On the portal instability seen in the second crawl:** 14 of portal's 168 combinations then hit `net::ERR_CONNECTION_RESET` or a 35-second navigation timeout, including a tablet login failure, while admin, customer and marketing recorded zero such errors across 235 combinations. It did not recur in the third crawl — all three portal passes completed identically — and the host was running two of the developer's unrelated Docker stacks at the time, alongside a Redis in a 78-restart crash loop. That points to host contention rather than a portal defect, but it was never reproduced on demand, so it is recorded as observed-and-unexplained rather than diagnosed or dismissed.

---

## 4. Component inventory — 65 components

`docs/audit/components.json` (name, layer, exports, props, variants, story/spec presence, usage count, consuming files).

- **31 primitives** (`packages/ui/src/components/ui`) · **34 patterns** (`.../patterns`)
- **0 unused** — every component has at least one consumer
- **8 without a Storybook story**, **45 without a unit spec** — the largest test-coverage gap in the design system
- Most used: `button` (245 sites), `badge` (124), `card` (95), `page-header` (89), `input` (79), `label` (72), `alert` (55), `dialog` (49)

---

## 5. Modal & overlay inventory — 87 sites

`docs/audit/overlays.json`.

| App | Overlays |
|---|---|
| portal | Dialog 27, Popover 10, DropdownMenu 3, Toaster 1, Command 1, Sheet 1 |
| admin | Dialog 20, DropdownMenu 4, Toaster 1, Sheet 1, Popover 1, Tooltip 1 |
| ui pkg | Popover 4, Command 3, Dialog 3, DropdownMenu 2, CommandDialog 1 |
| customer | Toaster 1, Sheet 1, DropdownMenu 1 |

**Accessibility: clean.** Every `DialogContent` has a `DialogTitle` and every `SheetContent` a `SheetTitle` — so focus trapping, ESC, overlay-click and screen-reader naming come from Radix's tested primitives.

**Gap:** zero `AlertDialog` usage — destructive confirmations use plain `Dialog` (`role="dialog"` rather than `role="alertdialog"`). Minor; worth standardizing.

---

## 6. API inventory — 805 routes

`docs/audit/api.json`. Generated by `scripts/audit-inventory.mjs`; conflicts by `scripts/audit-route-conflicts.mjs`.

- **805 service routes** · **497 SDK methods** · **38 BFF route files** (the catch-all `[...path]` proxy handles everything else)
- **0 routes without an authorization decision** — every route carries `@RequirePermission`, `@RequireAnyPermission`, `@RequireOwnershipOr`, `@RequireFlag`, `@Public()` or `@Internal()` (86 public, 54 internal). This independently confirms doc 03's deny-by-default claim rather than taking it on trust.
- **0 duplicate routes**, **0 literal routes shadowed by an earlier param route**

**BFF security controls verified in source:** spoofable `x-user-id`/`x-tenant-id` headers stripped, cross-site requests rejected (`sec-fetch-site`), single silent refresh + retry on 401, tokens never reach client JS.

> **Method note.** My first inventory pass reported 135 unguarded routes and a shadowed `/projects/summary`. Both were **my own regex's false positives** — multi-controller files, const-referenced permission keys, decorators above the HTTP verb, and object-form `@Controller({ path })`. Each was corrected and re-verified before the numbers above were accepted.

---

## 7. Integration inventory

| Integration | State | Notes |
|---|---|---|
| Email (SMTP) | ✅ **now real** | Was a `logger.log`. Driver-selected, Mailpit locally, prod fail-fast. |
| Postgres ×30 | ✅ verified live | All 30 schemas migrated; `migrate deploy` proven as non-root. |
| Redis / BullMQ | ✅ running | Notification queue + gateway rate limiting (rate limiting observably active — it 429'd the crawler). |
| Object storage | ⚠️ partial | MinIO boots; `local` driver live-tested. `s3` unit-tested against a mock; `azure-blob` **never executed**. |
| Antivirus (ClamAV) | ⚠️ unproven | Container boots; EICAR detection never run against a real signature DB. |
| Payments (Stripe) | ⚠️ code-complete, unexercised | Adapter is a correct implementation but `stripe` is not installed; no live transaction. Razorpay **does not exist** (now fails fast). |
| Observability | ✅ wired | Prometheus/Grafana/Loki/Jaeger boot; gateway `/health` aggregates all 30 services with real latencies. **Scraping was 401-blocked before P0-2.** |
| SSO / SCIM | ⚠️ unexercised | Endpoints exist and are guarded (`ScimAuthGuard`); no live IdP. |
| Webhooks | ⚠️ unexercised | DB-backed queue, in-process 30s worker. |
| Domain events | ❌ **log-only** | `EventPublisher` writes a JSON envelope; **no transport, no consumer** (`// TODO: replace with Azure Service Bus`). Pre-existing, documented. |
| SMS / WhatsApp / Push | ❌ not built | Channel enum documents them as reserved. Honest. |

---

## 8. Remaining risks

Ordered by priority. Nothing here is hidden — each is a deliberate deferral or a quantified gap.

1. **Colours outside the token system are now gated, but only where both ends are statically known.** Three of the five contrast pairs in the second crawl were literal hexes or raw Tailwind palette classes, invisible to a token-based checker. `scripts/check-palette-contrast.mjs` now closes the checkable part: it resolves Tailwind's real palette from `node_modules/tailwindcss/theme.css` (so the numbers cannot drift from what ships), finds elements setting both a non-token foreground *and* background, and measures them — 27 pairs today, all passing, including the `bg-green-100 text-green-800` status pills that are perfectly fine at 8.6:1. It does not ban the idiom, only unmeasured use of it. **Still uncovered:** a raw-palette foreground on a *token* background, or on one set by an ancestor — resolving those needs a rendered DOM, which is the crawl's job.

   Two calibration notes, both learned the hard way. The gate's oklch→sRGB conversion agrees with Chrome on solid colours (`amber-700` → `#bb4d00`, exactly) but **not on composited ones**: Chrome renders `oklch(0.96 0.02 277)` as `#e9eafa` where the conversion says `#eef1ff`. And the first version of this very script assumed tints composite over pure white — the same mistake that caused the `muted-foreground` defect in the first place — which made it pass the exact pattern it was written to catch (4.67:1 computed vs 4.45:1 measured). It now checks every realistic surface and takes the worst, and it was verified by planting the known-bad pattern and watching it fail. **The live crawl remains the authority; these gates are the regression net.**
2. **Invalid query keys and values are now gated — `check:query-values`.** This was the last uncovered third of P1-9. The gate parses the gateway route table to resolve which service answers a path, then reads that service's DTOs for declared parameters and their `@IsIn`/`@IsEnum` constraints, and its Prisma enums for the fields typed as a free `string` and normalized by a `toXStatus()` helper. It fails on a key no DTO declares (`?due=today` → `forbidNonWhitelisted` 422) and on a value outside the allowed set (`?status=pending` against `ProjectRequestStatus`) — both original defects, verified by planting them and watching it fail with the right diagnosis on each.

   Two design points worth recording. **Resolving the resource matters:** the first version took the union of every `*Status` enum per service, and project-service's `ImportRowStatus` contains `PENDING`, so the union cheerfully accepted `?status=pending` — the exact defect. It now resolves `/project-requests` → `ProjectRequestStatus` and only falls back to the union when no resource-specific enum exists. And **the marketing site was invisible to every check until now**: it bypasses the gateway and calls billing/knowledge-base/crm directly via `` fetch(`${serverConfig.billingUrl}/api/v1/…`) ``, a shape no earlier gate looked at. Those call sites are now covered (its `?status=active` and `?status=published` are correct, hand-verified against both services' `SORTABLE` sets and status normalizers).

   Scope is deliberately the untyped escape hatch — hand-written path strings passed to `sdk.client.*`, `api.*`, `gatewayJson`, `forwardRequest`, `fetch`, and any local helper taking a `path`/`url` first parameter (discovered by scanning, not listed, because a hand-maintained list is how `authz-coverage.spec.ts` went stale). Typed SDK methods are already `tsc`'s job. 23 call sites, 4 constrained value pairs, 12 dynamic values correctly skipped.
3. **The audit host was resource-starved, and it cost real time.** The machine has 8 GB of RAM shared across ~56 containers from three unrelated Docker stacks, and its C: drive sat at **99% full (7.9 GB free of 454 GB)** with 41 GB of that being reclaimable Docker build cache. Between them these produced: a `npm install` killed mid-build (exit 146), a containerd snapshot `lstat` failure, sporadic `ERR_CONNECTION_RESET` against published ports, Docker Desktop needing two manual restarts, and — most damagingly — **a corrupt Redis append-only file** whose torn 54-byte tail put Redis into a 78-restart crash loop and surfaced P1-10. Pruning the build cache freed 41 GB inside the Docker VM (884 GB now free there; the Windows VHD does not shrink on its own and should be compacted). None of this is a product defect, but it is why several findings took multiple attempts to reproduce, and it is worth knowing before anyone treats a flaky result from this machine as signal.
4. **Cold start is now serialized by a one-shot migrator — built, wired and structurally verified, but not yet run.** Recreating the whole fleet in one `docker compose up -d` had 30 containers run `prisma migrate deploy` (each spawning a schema engine) and open their pools simultaneously. On this machine — 8 GB / 16 vCPU, with two of the developer's other stacks also running — several services lost their database connection mid-start and crash-looped for a few minutes before settling. Postgres stayed healthy at ~10 connections throughout and logged only client-side resets: host saturation, not the pool exhaustion of §2 P1-7.

   A `migrator` service (`infrastructure/docker/Dockerfile.migrate` + `scripts/migrate-all.mjs`) now applies all 30 migration sets sequentially before anything else starts; every service gained `migrator: { condition: service_completed_successfully }`. It carries schemas only — a two-stage build prunes 425 non-`prisma` entries so no service code reaches the final image — and reads each service's DB env var from its own `datasource` block rather than deriving it from the directory name.

   **It exits 0 even when a migration fails.** That is the deliberate part: since 30 services gate on its completion, a hard failure here would convert one service's problem into a total platform outage, and each service still applies its own (now no-op) migrations and fails visibly on its own. `--strict` inverts it for a Kubernetes pre-upgrade Job or CI. The result is that the migrator can only ever improve determinism, never prevent boot.

   **Verified live.** The image builds (324 MB, all 30 `prisma/` directories present with schemas and migrations), and a real run against a Postgres carrying all 30 databases applied **30/30 in ~40 seconds**, creating real schemas (identity 17 tables, project 17, task 16, crm 8, audit 12). A second run is a fast no-op, which is the idempotency the compose design depends on. The rendered compose config confirms 30 services gating on `migrator` with `service_completed_successfully`, the migrator depending only on `postgres`, and all 30 database URLs present.

   Running it is what made it correct: the first real run failed **30/30** with `Can't write to /workspace/node_modules/@prisma/engines` — the Prisma CLI checks its engine directory is writable and `npm install` had run as root before `USER node`. The dry-run could not have found that. `chown -R node:node` fixed it properly rather than reaching for `user: root` the way `docker-compose.audit.yml` does. Worth noting that the exit-0 policy behaved exactly as designed under a genuine total failure: 30 loud failures, still exit 0, platform still bootable.
5. **The 30 service images running during this audit were older than the source tree — read every live *service* finding with that in mind.** To get a bootable fleet without 30 × ~10-minute rebuilds, `Dockerfile.prisma-runtime-patch` and `Dockerfile.common-patch` overlay the Prisma/OpenSSL corrections onto the pre-existing images. That re-tags them with a fresh creation date but **preserves whatever `dist/` the base image already had** — and probing the live fleet showed those predate doc 30 (2026-07-21): `task-service` accepts `?scope=` but rejects `?includeSubtasks=`, `?overdue=`, `?blocked=`, `?archived=` and `?dueBefore=`, all of which exist in the current DTO, and its compiled `task.dto.js` contains zero occurrences of them.

   What this does and does not affect:
   - **Unaffected:** everything derived from source — the 805/805 route-guard census, the route-conflict scan, all unit tests, `check:contrast`, `check:page-sizes`, `check:permissions`.
   - **Unaffected:** the accessibility results. The four frontend images *were* rebuilt from current source before the third crawl.
   - **Still valid but worth knowing:** the P0/P1 infrastructure findings. OpenSSL engines, the health-probe exemption, the email provider, connection-pool sizing, the unhandled rejection and the Redis hang were each traced in the current source and fixed there; the live stack corroborated them rather than being the sole evidence.
   - **Affected:** any conclusion about a *service's* request handling. Concretely, one of the P1-9 fixes (`?dueAfter=/?dueBefore=` for "Today's tasks") returns 422 against the deployed image and 200 against what the source declares — the fix is correct, the container is stale.

   **The shippable fix remains the corrected `services/*/Dockerfile` set**, and it is now demonstrated rather than asserted: with the Docker daemon back up, `project-service` and `audit-service` were both rebuilt from those Dockerfiles and from current source. The project-service image carries doc 30's `ClientsController` (it lives inside `projects.controller.ts` rather than its own module directory, which is why a directory listing alone is misleading), and the audit-service image carries doc 30's project/task event mappings — confirmed by a live `{"recorded":true,"type":"audit"}` in §2 P0-23. So the recipe is proven; only the remaining 28 are outstanding, and `docker-compose.audit.yml`'s `user: root` block can be deleted once they are done.

   **All 30 could not be rebuilt here, and the reason is worth the sentence:** two images consumed roughly 8 GB and took the C: drive from 13.9 GB free to **5.7 GB**. At ~1.4 GB each that is not a queue-and-wait problem, it is a capacity one. Pruning the build cache recovered 7.6 GB, but the arithmetic does not change. This needs a machine with real headroom, or CI, which is where it belongs anyway.
6. **The repo cannot boot from `.env.example` alone — now documented where people actually look, and the fourth secret is really enforced.** Four secrets (`JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `SSO_ENCRYPTION_KEY`, `INTERNAL_AUTH_SECRET`) ship as placeholders or empty, and `docker-compose.full.yml` sets `NODE_ENV=production`, so `cp .env.example .env && docker compose up` fails until a human generates them. That is the guard doing its job.

   Chasing this into the CI job and the Helm chart is what surfaced **P1-19 and P2-21**: `SSO_ENCRYPTION_KEY` was not being enforced at all when supplied empty, and CI never supplied it. The generation block is now in the README quick start (with a PowerShell note), the four required keys are enumerated in `values.yaml` against the `existingSecret`, and CI generates all four. A production deploy that omits `SSO_ENCRYPTION_KEY` will now fail loudly at identity-service startup instead of silently keying AES-256-GCM off `SHA-256('')`.
7. **The e2e suite: what it now proves, and what it still cannot prove here.**

   The **API sweep is green and materially stronger than it was**: 87 passed, 2 skipped, 0 failed. It had a hole worth naming — its tier-2 checks requested the bare gateway *prefix* (`GET /api/v1/audit`) and asserted 403. Most prefixes have no index route, so the service answered **404**, the assertion never reached a guarded handler, and **12 of its 29 authorization checks were proving nothing**. Each now targets a real endpoint (`/api/v1/audit/logs`, `/api/v1/sales/pipeline`, …) and first confirms with a wildcard-role token that the endpoint is actually reachable, so it cannot silently decay back into testing a URL that does not exist. Both skips are `/api/v1/clients`, correctly reported as absent from the deployed build (§8.5).

   The **browser suite passes 3 of 7 on this host.** The genuine test defects it exposed are fixed: locators that matched leftover `E2E …` records because Playwright's `name` matches by substring; an assertion on `getByRole('columnheader').first()`, which is the *selection checkbox* column, not the first data column; a `qa-crm-agent` fixture missing the `search.read`/`search.save` grants that CRM list views require; an axe helper that reported "color-contrast (1 node)" without ever saying *which* node or which colours; and no tolerance anywhere for the gateway's own rate limits. Two real product defects came out of it (P1-11, P1-12).

   The four that still fail here do so for two reasons, neither of them a product defect: **(a)** `admin-tenant-provisioning` needs the admin image rebuilt with the P1-11 button fix, and this host could not complete a Docker build (§8.3); **(b)** the portal specs are competing for the same gateway rate-limit budget as everything else running on this machine, and a 429 mid-test surfaces as "Couldn't load leads — Too many requests" or a stalled login. On a dedicated stack — which is what CI gives them — they have a clean shot. **Do not read the 3/7 as a product signal; read it as this environment's.**
8. **Deliberate feature deferrals** (documented in MASTER_PROGRESS). ~~task-recurrence generation engine~~ — **built 2026-08-06 and complete through the UI** (§2 P1-33, P1-35: engine, API, SDK and a portal Repeat card). ~~Workflow auto-triggering~~ — **the event path is connected** (§2 P0-36): every tenant-scoped domain event now reaches workflow-service, so an EVENT workflow on any module can fire. ~~Custom fields~~ — **all eight registered entities are wired** (§2 P1-43: contacts, companies, deals, projects, tickets, employees joined leads and tasks; `check:custom-fields` keeps the registry honest). ~~CSV export~~ — **every list-bearing service now serves one** (§2 P1-44: projects, deals, employees and tickets joined leads, contacts, companies and tasks). ~~Bulk actions~~ — **all six list-bearing modules now have `POST <entity>/bulk`** (§2 P1-47: project, sales, employee and help joined crm and task, each with its own action set and per-action permission re-check; the shared `useBulkActions` hook in `@rocketcrm/ui` replaced five hand-rolled copies). ~~Legacy approval chains~~ — **the freeze half is done** (§2 P0-48: all four legacy approve/reject routes now refuse when a RUNNING workflow instance owns the record, exempting the workflow's own action calls and failing open on an outage); the **delete** half — removing the legacy routes outright — needs a release cycle in which no tenant is still on the legacy path, and stays deferred. Both paths run today, but the overlap can no longer produce a split: `/actions` collapses a claimed record to its workflow row (§2 P1-39) and the legacy routes refuse it server-side (§2 P0-48). ~~Also still deferred: payroll~~ — **built 2026-08-07** as `payroll-service` (3031): tenant-defined components, effective-dated compensation, pay runs from approved timesheet hours, itemized payslips. It ships **no statutory tax tables and no placeholder for one** — every rate is tenant-supplied, because computing withholding from rules we do not have would fabricate a compliance capability.

   ~~and 8 honest `ModuleStub` admin pages~~ — **three of the eight were not honest stubs at all**: Analytics, Search Configuration and AI Configuration were each sitting on schema that had been declared, migrated and referenced by nothing (`search_synonyms`, `search_entity_types`, `search_index_status`, `search_settings`, `assistant_settings`, `assistant_prompts`), and Analytics needed no new service because the audit trail already records product usage. All three are now real and applied on the request path, not merely stored. `check:field-writers` cannot see this class — it catches fields that are *read* with no writer, and these were read by nobody either.

   **Five stubs remain and should stay stubs** under working rule 4, because none has a real data source in this platform: Multi-Region (single region), Backup & DR (no backup infrastructure to report on), Azure Resources (needs Azure credentials and would require a provider SDK the hosting policy forbids in app code), Marketplace and AI Marketplace (an app ecosystem, not a page).
14. **The global search index had no writer at all — P0-55, found 2026-08-07.** `search_documents` was queried by `SearchService.search`, pointed at by a search page and a Cmd-K palette in all four frontends, and written by **nothing except search-service's own demo seed**. No ingest endpoint, no event subscriber, no projector. Global search therefore returned the demo tenant's fixtures and, for every real tenant, zero results — silently, since an empty result set is indistinguishable from "no matches", so the feature reported success while being structurally incapable of finding anything a user had created.

   Fixed with the missing middle: `@Internal()` ingest endpoints on search-service, a fire-and-forget `SearchIndexClient` in `@rocketcrm/common` (indexing must never fail the business write that triggered it), and wiring into six of the eleven declared types — lead, contact, company, project, task, deal.

   **The remaining five closed 2026-08-07**, and two of them needed the model changed before they could be wired at all.

   **`document` had no source entity anywhere in the platform.** The only real candidate is ops-service's `Attachment`, but every attachment shares the one entity type while their audiences differ by what they hang off: a ticket attachment needs `help.read`, a lead attachment needs `crm.lead.read`. Trimming by entity type — all the index could express — would have shown every filename in the tenant to anyone holding a single module's read key. `search_documents` gained a nullable `required_permission`, ANDed with the type-level trimming, whose values are a closed set (`ROW_PERMISSION_KEYS`) because trimming has to expand the caller's possibly-wildcard grants against a list of candidates; ingest rejects anything outside it, since an unrecognised key stores a row that matches nobody, forever and silently. Attachments index only once the AV scan returns CLEAN — indexing at upload would produce hits that refuse to open and would advertise a malicious filename platform-wide.

   **Knowledge-base articles belong to no tenant.** That service has no `tenant_id` column anywhere and its controllers never read the tenant header, so one article is genuinely shared by every tenant: indexing under a caller's tenant would hide the help centre from everyone else, and copying it per tenant would duplicate a shared record and let the copies drift. They index under a nil-UUID sentinel that search matches alongside the caller's own tenant, and only when PUBLISHED — a draft is *removed* from the index rather than skipped, so an article reverted to draft stops being findable instead of lingering.

   Wiring the rest also exposed that only the *transport* was fire-and-forget: the code building each document runs inline in the caller's write path, so a projection bug (a field a `select:` omitted, a null where the schema promised one) threw before the client was reached and failed the save. `SearchIndexClient.safely()` contains that, and all ten indexers now use it.

   Verified live against a throwaway Postgres carrying the real migrated schema — 9/9, including a support agent holding `help.read` + `ops.bucket.read` seeing their own ticket attachment and neither the lead nor the project one, cross-tenant isolation surviving the new clause, and the platform article reaching a second tenant.
15. **Two CI gates were grading only the code that was never going to be the problem — found 2026-08-07.** `check:event-audit` matched `publish(EventName.X` and nothing else, so doc 29's six HRMS services — whose publisher exposes `emit()` — had **34 domain events invisible to it** while it reported full coverage. They were not dropped (P0-28's generic fallback caught them) but were recorded with `entityId: null` and an `entity` of the event *name*, so no Record History tab could attribute a leave approval, an offer or an expense decision to the record it happened to, and each logged an `audit.unmapped_event` error on every occurrence. Widened to `(?:publish|emit)`; 167 events reported before, 201 now, all mapped from the publishers' real payload keys.

   `check:route-reachability` iterated upstreams **found in the route table**, so a service with no entry was never visited — invisible rather than reported, with "Controllers seen" quietly dropping by however many it had. That is the P0-31 failure mode in the one situation most likely to produce it: adding a new service. P0-31 itself was caught only because the compliance module lived inside audit-service, which already had a route. Now enumerates every service directory and fails on any with public controllers and no route, verified by deleting payroll's entry and watching it go from OK to naming all four controllers.

   A third, found 2026-08-07: `check:notification-templates` read a function **declaration** as a call. Nest's `async upsertPrompt(@Headers('x-tenant-id') …)` parsed as passing the template key `"x-tenant-id"`, and the gate failed demanding a template nobody had ever asked to send. It had been red on `main` since the AI Configuration work landed and was simply not in the set run that session. A gate that invents work is worse than no gate, because the fix it names is the wrong one. Fixed and proven in both directions.

16. **Dead models — schema declared, migrated, and written by nothing. Now gated (`check:dead-models`), and three live defects fixed — 2026-08-07.** `check:field-writers` catches a *field* read with no writer; it is blind by construction to a *model* nobody reads either, because it only ever examines fields appearing in a read. That blind spot produced findings three times (P0-55's `search_documents`, and the six tables behind the three admin pages that turned out not to be honest stubs), so it is now a gate: every Prisma model must have something that can create a row — a delegate write, a nested `create:` through a relation field, a dynamic delegate (reporting-service routes four read models through one `versionedUpsert(name, …)`), or a raw INSERT. It found 15 models with no writer anywhere, of which three were live defects.

    **`review_forms` — a shipped module that could not produce a record.** performance-service offers list-my-reviews, get, submit and calibrate, and nothing in the platform ever created a review form. A tenant could create a review cycle; nothing turned it into reviews. "My reviews" was empty for every person in every tenant and submit/calibrate could never find a row, so the entire performance-review feature was structurally incapable of running. The missing step is now `POST performance/reviews/cycles/:id/launch`. Making it work required `Employee.managerId`: the reporting line was free text — displayable, never actionable — so a manager review had nobody to route to. A portal comment had already recorded the consequence honestly ("offering an id picker here would imply a link the schema cannot hold"); the fix was to make the link real. It is nullable, because most rows arrive from CSV import or the name-only bulk action and two people can share a name, and those employees are reported **by name** in a `skipped` list rather than guessed at — "23 forms created" reads as complete, and "23 created, 11 employees have no linked manager, here they are" is the truth. The roster client deliberately does not fail open, for the same reason payroll's hours client does not: launching against an empty roster would create zero forms and report success, and nobody could tell that from a directory outage.

    **`skill_endorsements` — a counter that could only ever read zero.** The portal renders `TalentSkill.endorsements` beside a thumbs-up icon. Nothing wrote the counter or the detail table, and no endpoint could see a colleague's skills at all, so that number was zero for every skill of every tenant while being presented as if it meant something. Added a colleague-skills read, endorse/withdraw, and a unique index — the counter is denormalized, so it moves in the same transaction as the row that justifies it.

    **`search_click_log` — a DSR section empty by construction.** Read in exactly one place, the GDPR export and erase, and written nowhere: every data-subject export carried a "search click history" heading with nothing under it, and no way to tell "you clicked nothing" from "we never recorded it".

    **The seed-only triage was then done, and found three more — 2026-08-07.** Working through the 33, the shape that matters is a per-tenant catalog written only by a seed that seeds the *demo tenant* and that no deployment runs. Three had real consequences; the rest either degrade correctly (`timesheetSettings` falls back to a 40-hour target, `taskStatusColumn`'s `firstOpenStatus` falls back to `backlog`) or are genuinely tenant data that is legitimately empty until someone enters it (`salesTarget` quotas, `capacityPeriod`).

    **`entity_definitions` — seven of eight entities reported as unwired.** Not the empty catalog it first appeared to be: the baseline migration inserts all eight rows deliberately. What drifted was the `wired` flag, which the Field Manager uses to tell an author whether defining a field will do anything. Doc 23 wired `leads` and registered the rest as `false`; doc 30 and the 2026-08-06 audit wired the other seven and recorded it **only in `prisma/seed.ts`**. `check:custom-fields` compared the seed against service code and found them in agreement — the migration was a third copy nothing diffed. The list now lives in the service and is reconciled on every boot, so a `wired` change ships with the code that caused it. Verified live against a migrated, unseeded database: 7/7, defect reproduced first.

    **`deal_stages` — a deal moved to Won stayed Open.** Per-tenant, seeded for the demo tenant only, with no API to create one, so a real tenant's catalog was empty and unfillable. Three silent consequences: the pipeline board rendered **no columns** (deals were grouped, then discarded for want of a column), the stage picker had no options, and worst, `resolveStage()` returned `{ status: OPEN }` for a stage it could not find — so moving a deal to `won` left it OPEN. The card moved, nothing errored, and forecast and revenue never counted the deal as closed. The product's default stages now live in the service with a tenant row still winning where one exists.

    **`project_statuses` — an empty status filter.** Same shape, milder: a project's status is a validated enum on the DTO, so writes were unaffected, but `filters()` returned `statuses: []`. Now derived from the `ProjectStatus` enum, which also fixed a smaller bug the seed had carried — its hand-written catalog listed six statuses against a seven-value enum, so not even the demo tenant could filter for a cancelled project.

    **What the gate does not cover, stated in the script itself.** It **would not have caught P0-55** — `search_documents` was written by search-service's own seed, which lands it in the seed-only bucket that reports without failing, verified by deleting the real writer and watching the gate stay green. The boundary is deliberate: 33 models are seed-only, and telling a legitimate shipped catalog from the `review_forms` defect wearing a seed needs judgement about what each module promises, which a static check cannot supply; failing on all 33 would produce a suppression list nobody reads. **That seed-only list deserves a triage pass by someone**: these seeds write for a single demo tenant id, so the tables are empty for every real tenant — `dealStage`, `taskStatusColumn`, `projectStatusDef`, `department`, `employeeFeedback` and `capacityPeriod` are all read at runtime. Some readers degrade correctly (task-service's `firstOpenStatus` falls back to `backlog`); a reader without a fallback would render an empty board and call it success. It is printed every run as an un-triaged backlog. The twelve remaining no-writer models are recorded in `ALLOWED` with the reason each is inert — deferred subsystems (webhooks, SLA timers, payment methods, permission sets) and two superseded by what replaced them. The list may shrink, never grow.
17. **Nine permissions no role could be granted — found 2026-08-07, now gated (`check:grant-coverage`).** `check:permissions` proves every enforced key exists in the catalog; it says nothing about whether any *role* grants it. A key that exists, is guarded by a service, and appears in no role is reachable only by a holder of `*` — so the feature 403s for every role a tenant actually assigns, Administrator included, while the admin console still renders the button.

    Doc 27 shipped exactly that: billing credit notes, dunning and usage metering, and tenant suspend/resume/archive, all with controllers, routes and catalog entries that no role granted. Nine keys, each on a surface an administrator is the intended user of. Added to the Administrator role. `payroll.compensation.read|manage` stay Owner-only and are now *recorded* as deliberate with the reason, rather than looking like the same oversight.

    Two notes on building the gate, both worth keeping. **It compiles the catalog rather than parsing it**: role grants are built from spreads over action arrays and template literals, and a regex over the source claimed 179 orphans including `assistant.use`, which the member role plainly grants — reading the real exported values gives 9. And **the first version scanned only decorators**, which is not where every check lives: search-service gates *sharing* a saved view on `search.manage` inside the service body, because the check is conditional on `dto.shared`. Widened to count any catalog-key literal in service source; guarded keys went 273 → 284.

    The reverse direction is reported without being enforced: **56 catalog keys guard nothing**, so a tenant admin can grant them to no effect. Some are legitimately reserved ahead of a feature; others are leftovers (`crm.deal.*` predates deals moving to `sales.*`). Separating them needs judgement, and failing on all 56 would produce a suppression list nobody reads, so the count prints every run.

9. **Marketing site now has a test suite** — it was the only app with no `test` target, no jest config and no specs. 65 tests across 6 suites: `lib/api.ts` 100% (the tolerant fallbacks are load-bearing — a regression there blanks the pricing page into its static copy without any error), `lib/format.ts` 100%, both route handlers 100%, `contact-form.tsx` 100% statements, plus the hand-rolled Markdown renderer including an assertion that it escapes HTML rather than rendering it (true today only because it builds React elements, a property one `dangerouslySetInnerHTML` would quietly cost). Overall 77.6% statements; the remainder is presentational (header/footer/feature-grid/primitives) and static copy. Writing them found **P1-20** and **P2-22**.

   One environment note that would otherwise waste an afternoon: jsdom implements `AbortController` but not the static `AbortSignal.timeout`, which every loader in `lib/api.ts` passes to `fetch`. Without a polyfill the call throws *before* `fetch`, the tolerant `catch` returns the empty fallback, and the tests pass or fail for entirely the wrong reason with the mock never reached. Polyfilled in `jest.setup.js`.
10. **`website/` is a separate repository, not loose files** — the earlier entry here was wrong, and misleadingly so. It has its own `.git`, a clean tree, a single commit, its own `.gitignore` (so of its 435 MB only ~1 MB is tracked material), and a **different remote** (`github.com/yash-jain-1224/Algoryq-One`). It is correctly outside AKechi CRM's npm workspace and CI — those would be the wrong home for another product. Spot-checked while establishing this: its typecheck is clean and its own contrast gate passes 26/26; its `check:links`/`check:content` need the site running on :3500. It has no CI of its own, which is a real gap belonging to that repository, not this one.
11. ~~**CI typechecks `src/**` only.**~~ **Closed** (§2 P1-40): all 31 service/gateway typecheck targets now run the full `tsconfig.json`, so `prisma/**` and `test/**` are covered. The fleet-wide sweep that preceded the change found **zero** further errors — the blind spot had produced exactly one defect (P1-38), but nothing would have caught the next.

---

## 9. Production readiness checklist

| Gate | Status |
|---|---|
| Images execute Prisma | ✅ fixed + verified on a real image |
| Full stack boots from compose | ✅ 43/43 healthy |
| Services report healthy / scrapeable | ✅ fixed + verified |
| Server-side authorization on every route | ✅ 805/805, independently confirmed |
| No duplicate or shadowed routes | ✅ 0 / 0 |
| Migrations run non-root | ✅ proven |
| Migrations match their schemas | ✅ **30/30** — was 9 drifted and CI-red since doc 18 (§2 P1-25) |
| Transactional email delivered | ⚠️ provider fixed (P0-3), the request now reaches the transport (P0-24), **and the transport now addresses a URL that exists (P0-37 — it was posting to a 404)**; end-to-end send is unit-verified only, not yet run live; **requires `SMTP_HOST` per environment** |
| Domain events reach the audit trail | ⚠️ publishers wired (P0-23) **and** the 404 target corrected (P0-37); receiver-side route specs now pin the path in all three subscribers |
| EVENT-triggered workflows can fire | ✅ fixed (P0-36) — was 1 of 30 services, now every tenant-scoped event reaches the engine |
| Responsive at 3 breakpoints | ✅ 0 overflow across every page that rendered, twice |
| Dialog/sheet a11y naming | ✅ 100% |
| Frontend page sizes within API caps | ✅ fixed + CI-gated (`check:page-sizes`) |
| DB connection pools bounded | ✅ fixed; documented for Helm |
| Scheduled sweeps survive a DB blip | ✅ fixed + regression spec |
| WCAG AA — design tokens, both themes | ✅ 240/240 pairs, CI-gated (`check:contrast`) |
| WCAG AA — verified in a real browser | ✅ **0 serious/critical across 405 combinations** |
| Redis outage degrades, not hangs | ✅ fixed + regression spec |
| Colour literals outside the token system | ✅ gated (`check:palette-contrast`), 27 pairs measured (§8.1) |
| Invalid query keys and values caught statically | ✅ gated (`check:query-values`) — resolves service from the gateway table, checks DTO + Prisma enums (§8.2) |
| Cold start deterministic | ✅ one-shot migrator built, wired and **run**: image builds at 324 MB, 30/30 migration sets applied in ~40s against a real Postgres, second run a no-op (§8.4). This row said "image not built" until 2026-08-07; §8.4 had been updated with the live run and the checklist was not. |
| Production secret guards actually enforce | ✅ empty-value hole in `SSO_ENCRYPTION_KEY` closed + 11 specs (§2 P1-19) |
| Marketing app tested | ✅ 65 tests, 6 suites; 100% on both route handlers, `lib/api`, `lib/format`, contact form (§8.9) |
| Gateway authz sweep (API, browser-less) | ✅ **87 passed, 2 skipped, 0 failed** — and now asserts against real endpoints (§8.6) |
| Browser e2e suite | ⚠️ 3/7 pass here; the rest need images rebuilt or a quiet gateway (§8.6) |
| Payment gateway exercised | ❌ never run live |
| Domain event transport | ✅ fixed — was log-only in all 30 services; audit path **verified live**, notification path unit-verified (§2 P0-23, P0-24) |
| GDPR erasure actually erases | ✅ all 12 declared participants now have privacy endpoints and are dispatched (§2 P1-26, P1-27); subject resolved email→userId via identity first, since 4 services key personal data only by user id; 12/12 route prefixes verified against their real controllers |
| DSR reports match what was done | ✅ three outcomes kept distinct — erased, retained-with-basis (billing's statutory refusal, timesheet hours), deferred (the derived search index); an unresolvable subject aborts retryably rather than reporting a zero-row erasure as complete |
| Internal service endpoints have callers | ✅ all 45 `@Internal()` routes swept; the two orphans were P1-26 and `authorization/check-many` (an unused batch optimization, harmless) |
| Every mutation reaches the audit trail | ✅ gated by `check:event-audit` — 167 published events, all mapped or explicitly excluded (§2 P0-28, P1-30); was 35 of 157 before, with the other 122 silently discarded |
| Domain events are in the contract catalog | ✅ gated — 8 events were published as raw strings outside `EventName` and invisible to the first version of that gate (§2 P1-30) |
| Requested notification templates exist | ✅ gated by `check:notification-templates` — 4 shipped features requested keys that were never seeded, and every send threw (§2 P1-29) |
| Every public controller is reachable | ✅ gated by `check:route-reachability` — the 22-route compliance module had no gateway entry and 404'd entirely (§2 P0-31); 62 routes / 189 controllers checked both directions |
| Every service is built and deployed | ✅ gated by `check:deploy-coverage` — 8 of 30 services were built by neither CI workflow, 5 of those also absent from Helm (§2 P0-32); 35 components checked |
| Required env vars are supplied | ✅ folded into `check:deploy-coverage` — 32 required vars (no `.default()`/`.optional()`) across 30 services, checked against compose *and* the Helm chart; clean today |
| Every service has a local database | ✅ folded into `check:deploy-coverage` — DB name read from the compose connection string, not derived; `provision-dbs.mjs` was stale in doc 11 |
| Nav links resolve to real pages | ✅ swept — 90 hrefs across portal/admin/customer, all resolve to a `page.tsx` |
| i18n keys resolve | ✅ swept — every `useTranslations`/`getTranslations` key across the three apps exists in all of en/es/ar, with locale parity |
| Authorization denials are recorded | ✅ `ACCESS_DENIED`/`ACCESS_GRANTED` audit actions; the guard's decision events were dropped by the mapper until P0-28, leaving no record of any permission denial |
| Record History tab has data | ✅ unblocked by the above; audit records now persist per entity |
| Migrator applies all 30 migration sets | ✅ **verified live** — 30/30 against a real Postgres, idempotent on re-run (§8.4) |
| Secrets fail fast in production | ✅ extended to `EMAIL_DRIVER` |

---

## 10. Tooling added

| File | Purpose |
|---|---|
| `scripts/check-contrast.mjs` | **CI gate.** WCAG contrast over 5 token surfaces × both themes (hex, `rgba()`, `oklch()`), 224 pairs. Replaces `check-dark-contrast.mjs`, which read one block of one file |
| `scripts/visual-audit.mjs` | Live crawler: screenshots + axe + overflow + console/network errors, every route × viewport |
| `scripts/audit-inventory.mjs` | Component / overlay / API census → `docs/audit/*.json` |
| `scripts/audit-route-conflicts.mjs` | Duplicate + param-shadowed route detection |
| `scripts/check-palette-contrast.mjs` | **CI gate.** WCAG AA for colour pairs that bypass the tokens (raw Tailwind palette, hex literals), resolved from Tailwind's own `theme.css` and measured against every surface a tint can land on |
| `scripts/check-page-sizes.mjs` | **CI gate.** Every frontend `pageSize` request checked against the `@Max(n)` its service really enforces — the four 422s in P1-9 all typechecked and linted clean |
| `scripts/check-query-values.mjs` | **CI gate.** Resolves the answering service from the gateway route table, then rejects query keys no DTO declares and values outside the DTO's `@IsIn`/`@IsEnum` or the resource's Prisma enum. Closes the rest of P1-9 (§8.2) |
| `scripts/migrate-all.mjs` + `infrastructure/docker/Dockerfile.migrate` | One-shot, sequential migration runner so a cold start does not spawn 30 Prisma schema engines at once (§8.4). Exits 0 on failure by design — it gates 30 services, so it must be an optimizer, never a boot gate; `--strict` inverts that for K8s/CI |
| `packages/common/src/events/event-transport.ts` | Shared domain-event delivery to the `@Internal()` ingest endpoints of audit-, notification- and workflow-service. Replaces the `logger.log` that all 30 services' `EventPublisher` used instead of publishing (§2 P0-23, P0-24, P0-36), and declares the three ingest paths once after all of them were found pointing at a 404 (P0-37) |
| `services/workflow-service/src/modules/instances/event-subject.ts` | Resolves which entity an incoming event is about. Derives `<entity>Id` and names only the 31 exceptions, each taken from audit-service's declared `idKey` rather than by eye; its spec reads that map at run time so the two cannot drift (§2 P0-36) |
| `scripts/check-custom-fields.mjs` | **CI gate.** An entity registered `wired: true` must really have the JSONB column, the GIN index, the validation call and the merge call in its owning service — and one that has all four must not be registered `false`. Written because the flag drove the admin Field Manager's UI and nothing verified it (§2 P1-43) |
| `scripts/check-field-writers.mjs` | **CI gate.** Every Prisma field a service *reads* must be one something can *write*. Parses the TypeScript AST, not regex. Generalises the pattern behind nine findings here; found P0-49 (leave entitlements unwritable, so every employee could take unlimited leave). Scope and limits documented in the script header |
| `scripts/wire-event-transport.mjs` | One-time checked codemod that pointed all 30 publishers at the transport. Requires both target strings verbatim in every file and writes nothing if one differs — a mangled source file has bitten this repo before |
| `scripts/patch-service-dockerfiles.mjs` | Idempotent Dockerfile corrective (openssl + chown) |
| `docker-compose.audit.yml` | Port-remap overlay so the stack coexists with other local stacks |
| `infrastructure/docker/Dockerfile.*-patch` | Audit-only fast paths (**not** the shippable fix) |
| `docs/contrast-audit.md` | Generated evidence for every checked pair (`--write`) |

**182 files changed, +2251 / −532**, plus 33 new source/tooling files.

Verification at the time of writing:

| Check | Result |
|---|---|
| Live crawl — serious/critical a11y | **0** across 405 page/viewport combinations |
| Live crawl — horizontal overflow | **0 px**, max, across the same 405 |
| Gateway authz sweep (browser-less) | **87 passed, 2 skipped, 0 failed** |
| `check:contrast` | 256/256 pairs, 5 token surfaces × both themes, incl. hover states |
| `check:palette-contrast` | 27 non-token pairs, every surface a tint can land on |
| `check:page-sizes` | every frontend request within its service's cap |
| `check:query-values` | 23 raw-path call sites, 4 constrained value pairs, 0 rejections |
| `check:permissions` | 262 keys across 3 apps + 22 services + gateway, all in the 320-key catalog |
| `check:text-integrity` | clean |
| `check:migrations` | **30/30 services** — migrations replay into a shadow DB and match their schemas (was 9 drifted) |
| `docker compose config` | renders; 30 services gate on `migrator` with `service_completed_successfully`, no self-dependency, 30 DB URLs |
| Migrator, live | image built; **30/30 migration sets applied** against a real Postgres; idempotent on re-run; real tables created |
| Domain events, live | real compiled `EventPublisher` → live audit-service → `{"recorded":true}` → row persisted with the correct entity/action/tenant |
| Typecheck | portal, admin, customer, marketing, `@rocketcrm/ui`, `packages/common`, identity-, project-, audit-, crm-, workplace-, reporting-, ops-, notification-service |
| Lint | 0 errors (removed one genuine pre-existing error — an unused `IsEnum` import in workplace-service; the remaining `no-explicit-any` findings are warnings) |
| Unit tests | identity-service 137/137 · `packages/common` 134/134 · `@rocketcrm/ui` 139/139 · `@rocketcrm/sdk` 124/124 · notification-service 86/86 · audit-service 77/77 · marketing 65/65 · project-service 63/63 · crm-service 44/44 · workplace-service 6/6 · reporting-service 10/10 (schedules) · ops-service exports 4/4 |
| Production build | marketing green with the new specs present |
| Fleet | 43/43 containers healthy; all three QA fixture users authenticate through the gateway |

New regression tests were added for every defect that had none and was therefore able to survive: `schedules.runner.spec.ts` (the sweep that crash-looped), `bullmq.queue.spec.ts` (the queue call that hung forever), `configuration.spec.ts` (identity-service's first config spec — the empty-secret hole), and the six marketing suites.

**A closing note, because it says something about the shape of this codebase.** Four of the five remaining §8 items were closed by *writing the thing that would have caught the original defect*, and three of those found new defects while being written. The query-value gate's first version accepted `?status=pending` — the very defect it was built for — because a union across a service's enums swept in an unrelated `ImportRowStatus.PENDING`. Standing up the marketing test suite turned up a contact-form message that had never reached the CRM and an unbounded outbound fetch. Chasing "document the four secrets" into CI and Helm turned up that one of the four was not actually being enforced, and that the audit's own earlier fix had introduced that hole. The pattern is consistent with §1: **the defects live in the seams nobody executes**, and the reliable way to find them is to build the thing that has to run across the seam.

The fifth pass is the sharpest illustration in the whole document. "Domain event transport — log-only" sat in the checklist as a known, accepted architectural deferral, phrased that way because the code says so in a `TODO`. Reading past the TODO to ask *who else covers this* turned it into the largest finding here: nothing did, no domain event had ever left the process that raised it, and a user-facing feature (the record History tab) had been silently empty since it shipped — with a later document having "fixed" the other half of the same gap and reasonably believed the matter closed. Two things generalize. **A TODO is a claim about the future, not a description of the present**, and it deserves the same "what breaks because of this today?" question as any other line. And **a fix that is correct in isolation can still leave the feature broken**; doc 30's mapper work was right, necessary, and insufficient, and only following the data end to end shows that.

The test *suite itself* was a source of findings, not just a detector of them. Its own defects — a 403 sweep asserting against URLs that do not exist, locators matching leftover data, an assertion on the selection-checkbox column, an axe reporter that named no element, a fixture role missing the grants its feature needs, and no tolerance anywhere for the platform's own rate limits — are all fixed. A test that passes for the wrong reason is worse than no test, because it is counted as coverage.
