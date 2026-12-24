# Perf Baseline (doc 11)

Recorded 2026-07-12T02:24:59.913Z against a locally-booted (no-Docker, local Postgres) subset of
the stack: gateway, identity, tenant, authorization, audit, notification.
Gateway health: 10 connections / 15s (autocannon
duration mode). Audit + notifications: 1 connection / 40 total
requests (autocannon amount mode — see "A real finding" below for why). Run
via `node scripts/load-baseline.mjs`. This is a **baseline to compare future
runs against**, not a CI gate — the doc 11 scope note says "gateway load-test
baseline," not a hard pass/fail threshold; promote to a CI gate once run
against the full stack under representative data volume.

## Results

| Target | req/s | p50 (ms) | p95 (ms) | p99 (ms) | max (ms) | non-2xx/errors/timeouts |
|---|---|---|---|---|---|---|
| Gateway health (no auth) | 70.1 | 140 | 187 | 192 | 235 | 0 |
| Audit logs (GET /api/v1/audit/logs) | 20.0 | 47 | 83 | 83 | 83 | 2 |
| Notifications (GET /api/v1/notifications) | 20.0 | 48 | 87 | 87 | 87 | 0 |

## A real finding: the general rate limit is IP-keyed, across every route

The first version of this script ran all three targets in duration mode (10
connections, 10-15s) and saw 118/32087 2xx on audit and 0/38602 2xx on
notifications. That is **not a backend failure** — `curl -i` on the exact
same route with the exact same token returns a clean 200 with
`RateLimit-Policy: 120;w=60`. The gateway's general limiter
(`apps/gateway/src/main.ts`, doc 10) is mounted on `/api` with no custom
`keyGenerator`, so `express-rate-limit` defaults to keying by `req.ip` —
one shared 120-req/60s budget for **every** `/api/*` route combined, not
per-route and not per-token. A single-machine load test blows through that
budget in well under a second on a backend this fast (audit ~35ms p50,
notifications ~2ms p50) and spends the rest of the window measuring 429
fast-rejections. `/health` is exempt (mounted outside `/api`), which is why
its own duration-based run above shows zero non-2xx at real concurrency.

This is worth carrying forward, not working around: a legitimate multi-user
load test against this gateway needs either distinct source IPs (a real
distributed load rig) or a coordinated, temporary rate-limit override in a
dedicated load-test environment — never a relaxation of the production
default. The amount-capped runs above report genuine backend latency,
comfortably inside the budget.

The audit run above shows 2 connection-level errors (autocannon's `errors`
counter — socket resets, not HTTP 4xx/5xx responses; the same run's
`non2xx` count is 0) out of 40 sequential single-connection requests. Not
investigated further in this session; if it reproduces on a re-run, look at
the keep-alive timeout on the audit-service's HTTP server vs. the gap
between autocannon's sequential requests on a single connection.

## Thresholds (initial, revisit once run against the full stack)

- p95 latency should stay **under 200ms** for audit/notifications and
  **under 300ms** for the gateway health rollup under this profile, on
  commodity CI hardware.
- **Zero** non-2xx responses, connection errors, or timeouts within the
  amount-capped (in-budget) runs — those requests should always reach a real
  backend and get a real answer.
- req/s is recorded for trend-watching, not gated — it depends heavily on the
  host machine and isn't comparable across CI runners without more careful
  control (dedicated runner, warm caches, seeded data volume). It is also
  capped low-and-artificial for the amount-mode targets by design (single
  connection, small N) — not a throughput ceiling, just enough to stay
  inside the rate-limit budget for a clean latency read.

## Known limitations of this run

- Ran against a **6-service subset** (gateway + identity + tenant +
  authorization + audit + notification) on a local dev machine, not the full
  22-service stack under docker-compose or the CI `compose-boot` job — no
  Redis (gateway rate limiting fails open to in-memory, doc 10), no other 16
  services competing for the same Postgres instance's connection pool.
- Data volume is whatever the demo seed produces (a handful of rows per
  service) — not representative of a production-scale audit/notification
  table. Re-run once realistic data volume exists.
- Single run, single machine — no statistical confidence interval across
  multiple runs/machines.
