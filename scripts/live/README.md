# Live verification for crm.akechiwebcraft.com

`crm-live-test.sh` runs 70 checks against the real production deployment with
plain `curl` and no deployment-protection bypass — public pages, route
aliases, anonymous gating, the auth API, data APIs, cookie flags, the token
lifecycle, and transport.

```bash
TEST_EMAIL=someone@example.com TEST_PASSWORD='...' bash scripts/live/crm-live-test.sh
# or against another origin:
BASE=https://preview.example.vercel.app TEST_EMAIL=... TEST_PASSWORD=... bash scripts/live/crm-live-test.sh
```

Without credentials, sections 7–12 fail and the ~30 unauthenticated checks
still run. Mint an account with `npm run prisma:seed` from `packages/db` with
`DATABASE_URL`, `SEED_ADMIN_EMAIL` and `SEED_ADMIN_PASSWORD` set; the seed is
idempotent and never rewrites an existing password.

## Expectations that look like failures but are correct

Do not "fix" these — each one is the intended behaviour:

- **`/api/leads` and `/api/timesheets` return 405 on GET.** They export `POST`
  only. The suite probes them with malformed JSON (expect 400) so no row is
  ever written to production.
- **`/blog` renders a "No posts yet" empty state.** There is no detail page to
  test until posts exist.
- **`/api/consent` is public** — anonymous visitors consent before login.
- **`/app` 404s deliberately.** `computeBranches` requires that an external
  customer never sees an internal shell, so it must not forward to `/portal`.
  It is unreachable anyway: no catalog role slug contains "customer".
- **`/api/auth/session` returns 200 with `data: null`** when signed out, not
  401. Callers branch on `data`, not the status code.
- **401 from `/api/notes`, `/api/notifications`, `/api/tenant/tenants`** is
  access control working. Removing it would expose tenant data publicly.

## Gotchas

- A one-off `000`, or an apparently missing header, is usually a transient
  fetch, not a regression — retry before believing it. The HSTS check retries
  three times for exactly this reason.
- `vercel logs <deployment>` is where server render errors are legible; a 500
  page's HTML will not tell you what threw.
- Do not pipe `vercel deploy` through `tail`: it truncates the build error and
  the command can still exit 0, so a failed deploy looks successful.

## Browser + integration suite

`e2e/specs/prod-smoke.spec.ts` complements this script: it drives a real
browser across three viewports and adds the layers curl cannot reach.

```bash
cd e2e
PROD_EMAIL=... PROD_PASSWORD=... npx playwright test specs/prod-smoke.spec.ts
```

It found two things no status-code sweep could:

- **`/portal/calendar` prefetched `/portal/help`, which 404'd.** The dead link
  was on a tenth route that nothing else referenced, so checking the nine
  portal routes returned 200 across the board while a console 404 fired on
  every calendar visit.
- **The client/server split only fails at request time.** `/portal/tasks`
  returned 500 on every request while `tsc`, `nx build` and jest all passed.

Two assertion traps it already encodes, so you don't rediscover them:

- Assert portal pages by **document title**, not visible heading. The headings
  are not page names and several are state-dependent — dashboard renders
  "Welcome, <name>", projects renders "No Data Found" when empty, calendar
  renders the current month, notes and timesheets render none.
- Don't use a page-wide `getByText` for a page name: the sidebar carries a nav
  link per page and is `hidden md:block`, so the match resolves to a hidden
  element and fails on mobile for a correctly-behaving layout.
- The lead-capture leg asserts the lead **name**, because `lead-table.tsx`
  renders `l.company ?? l.email` and so never shows the email of a lead that
  has a company.

Each run leaves one `E2E Smoke <timestamp>` lead behind (no delete endpoint
exists). Sweep with
`DELETE FROM leads WHERE email LIKE 'e2e-smoke-%@example.invalid';`

## Component + integration suite

`e2e/specs/prod-components.spec.ts` (44 checks x 3 viewports) drives the
components themselves and asserts the API traffic each interaction produces,
so a component that renders but is wired to nothing still fails.

```bash
cd e2e
PROD_EMAIL=... PROD_PASSWORD=... npx playwright test specs/prod-components.spec.ts
```

**Two integration styles exist, and only one is an XHR.** `src/lib/api-client.ts`
is an SDK wrapper, not `fetch` — grepping for `fetch(` finds only the marketing
contact form and misses the whole portal. Everything else (leads, projects,
tasks, requests toolbars) holds no local state: a control pushes a query param
and the server re-renders. There, the thing to assert is the URL and the rows
that come back, not a request.

**Interact only after hydration.** Every `goto` waits for `networkidle`. With
`domcontentloaded` the controlled inputs exist and `fill()` succeeds, but no
React handler is attached yet, so the value is set and the URL never changes —
which reads as "search is broken" when the page simply was not ready. This
cost four false failures.

**Scope selectors to `main`.** An unscoped `getByPlaceholder(/search/i)` also
matches the command palette's "Search pages and actions…" input.

**Known-and-deliberate gaps asserted as such**, so new ones still fail:

- `/api/assistant` returns **404** and the AI assistant widget says "I'm not
  connected in this environment yet". Its own header documents this; the test
  asserts the graceful message AND the 404.
- Three detail routes are unported ("list-only this pass") while each list
  links at the forward-compatible path, so Next prefetches a 404 once rows
  exist: `/portal/leads/:id`, `/portal/project/:id` (singular, intentional) and
  `/portal/project-requests/:id`. Clicking a lead row, project card or request
  card lands on a 404 today.
- The timesheet CSV export is disabled when the week has no entries; it builds
  the file client-side, so there is no request to assert — check the download.
- "Mark all read" is disabled when nothing is unread, which earlier tests in
  the same run legitimately cause. The test asserts both states.
