#!/usr/bin/env node
/**
 * Apply every service's committed migrations, once, in sequence.
 *
 * The problem this solves (audit §8.4): all 30 services run
 * `prisma migrate deploy` in their own start command, so a cold
 * `docker compose up` has 30 containers each spawn a Prisma schema engine and
 * open a connection pool at the same instant. On a constrained host that is
 * enough to make several lose their database connection mid-start and
 * crash-loop for a few minutes before the restart policy settles them. Postgres
 * itself stays healthy at ~10 connections throughout — it is host saturation,
 * not the pool exhaustion of P1-7 — but it makes cold-start timing
 * non-deterministic, which is exactly what you do not want when CI starts
 * measuring it.
 *
 * Running the migrations here, serially and before anything else starts, makes
 * the sequence deterministic. The per-service `migrate deploy` stays in place:
 * it is idempotent, so after this has run it is a fast no-op, and it remains the
 * authority. That layering is deliberate — see EXIT SEMANTICS below.
 *
 * ── EXIT SEMANTICS ───────────────────────────────────────────────────────
 *
 * By default this exits 0 even when a migration fails, and reports the failures
 * loudly. That looks wrong at first glance, so: in compose this runs as a
 * `service_completed_successfully` dependency for all 30 services, which means a
 * non-zero exit here stops the *entire platform* from starting. Since each
 * service still applies its own migrations and fails visibly on its own if
 * something is genuinely broken, a hard failure here would only ever convert a
 * problem affecting one service into a total outage. So this job is an
 * optimizer, never a gate.
 *
 * Pass `--strict` to invert that — appropriate for a Kubernetes pre-upgrade Job
 * or CI, where failing before any pod rolls is the point.
 *
 * Usage:
 *   node scripts/migrate-all.mjs [--strict] [--dry-run] [--only=a,b]
 */
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO_ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const args = process.argv.slice(2);
const STRICT = args.includes('--strict');
const DRY_RUN = args.includes('--dry-run');
const ONLY = args.find((a) => a.startsWith('--only='))?.slice('--only='.length).split(',').filter(Boolean);

/** Every service with committed migrations, and the env var its schema reads. */
function discoverServices() {
  const out = [];
  for (const name of readdirSync(join(REPO_ROOT, 'services')).sort()) {
    const schema = join(REPO_ROOT, 'services', name, 'prisma/schema.prisma');
    if (!existsSync(schema)) continue;
    // Read the datasource rather than deriving the name from the directory:
    // the mapping is a convention (tenant-service → TENANT_DATABASE_URL) and a
    // convention is exactly the kind of thing that holds for 29 of 30.
    const m = /datasource\s+\w+\s*\{[^}]*url\s*=\s*env\("([^"]+)"\)/s.exec(readFileSync(schema, 'utf8'));
    if (!m) {
      out.push({ name, schema, envVar: null });
      continue;
    }
    out.push({ name, schema, envVar: m[1], hasMigrations: existsSync(join(REPO_ROOT, 'services', name, 'prisma/migrations')) });
  }
  return out;
}

const services = discoverServices().filter((s) => !ONLY || ONLY.includes(s.name));

if (services.length === 0) {
  console.error('migrate-all: no services found under services/*/prisma/schema.prisma');
  process.exit(1);
}

const unresolved = services.filter((s) => !s.envVar);
if (unresolved.length > 0) {
  console.error(
    `migrate-all: could not read a datasource url from: ${unresolved.map((s) => s.name).join(', ')}.\n` +
      'Their migrations would be skipped silently, so this is fatal regardless of --strict.',
  );
  process.exit(1);
}

console.log(`migrate-all: ${services.length} service(s), sequential${DRY_RUN ? ' (dry run)' : ''}${STRICT ? ', strict' : ''}\n`);

const failed = [];
const skipped = [];
let applied = 0;

for (const [i, svc] of services.entries()) {
  const label = `[${String(i + 1).padStart(2)}/${services.length}] ${svc.name.padEnd(26)}`;
  const url = process.env[svc.envVar];

  if (!url) {
    console.log(`${label} SKIP — ${svc.envVar} is not set`);
    skipped.push(svc.name);
    continue;
  }
  if (!svc.hasMigrations) {
    console.log(`${label} SKIP — no prisma/migrations directory`);
    skipped.push(svc.name);
    continue;
  }
  if (DRY_RUN) {
    console.log(`${label} would run: prisma migrate deploy  (${svc.envVar} set)`);
    applied += 1;
    continue;
  }

  const started = Date.now();
  const res = spawnSync(
    process.platform === 'win32' ? 'npx.cmd' : 'npx',
    ['prisma', 'migrate', 'deploy', `--schema=${svc.schema}`],
    { cwd: join(REPO_ROOT, 'services', svc.name), env: { ...process.env, DATABASE_URL: url }, encoding: 'utf8' },
  );

  const seconds = ((Date.now() - started) / 1000).toFixed(1);
  if (res.status === 0) {
    console.log(`${label} OK   (${seconds}s)`);
    applied += 1;
  } else {
    console.error(`${label} FAIL (${seconds}s)`);
    const detail = `${res.stdout ?? ''}${res.stderr ?? ''}`.trim();
    if (detail) console.error(detail.split('\n').map((l) => `      ${l}`).join('\n'));
    failed.push(svc.name);
  }
}

console.log(`\nmigrate-all: ${applied} applied · ${skipped.length} skipped · ${failed.length} failed`);
if (skipped.length > 0) console.log(`  skipped: ${skipped.join(', ')}`);

if (failed.length > 0) {
  console.error(`  failed:  ${failed.join(', ')}`);
  if (STRICT) process.exit(1);
  console.error(
    '\nExiting 0 anyway: each service applies its own migrations at start and will\n' +
      'report this itself. Failing here would block the whole platform from booting\n' +
      'over one service. Pass --strict where a hard stop is what you want.',
  );
}
