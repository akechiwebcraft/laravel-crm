/**
 * CI guard (doc 04 B3): a schema.prisma change without a corresponding
 * migration must not merge. For every service, replays the committed
 * `prisma/migrations` into a shadow database and diffs the result against the
 * schema datamodel — any difference is drift and fails the build.
 *
 * Requires a reachable Postgres for the shadow database:
 *   DRIFT_SHADOW_DATABASE_URL (default: local postgres/1234, db prisma_drift_shadow)
 *
 * Run from the repo root:  node tools/check-migration-drift.mjs
 */
import { execSync, spawnSync } from 'node:child_process';
import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(fileURLToPath(import.meta.url), '..', '..');
const SHADOW_URL =
  process.env.DRIFT_SHADOW_DATABASE_URL ??
  'postgresql://postgres:1234@localhost:5432/prisma_drift_shadow';

const services = readdirSync(join(ROOT, 'services')).filter((s) =>
  existsSync(join(ROOT, 'services', s, 'prisma', 'schema.prisma')),
);

// Ensure the shadow database exists (idempotent).
const adminUrl = SHADOW_URL.replace(/\/[^/?]+(\?.*)?$/, '/postgres');
const dbName = SHADOW_URL.match(/\/([^/?]+)(\?.*)?$/)[1];
try {
  execSync(
    `npx prisma db execute --url "${adminUrl}" --stdin`,
    { input: `CREATE DATABASE ${dbName};`, cwd: join(ROOT, 'services', services[0]), stdio: ['pipe', 'ignore', 'ignore'] },
  );
} catch {
  // already exists — fine
}

let drifted = 0;
for (const svc of services) {
  const cwd = join(ROOT, 'services', svc);
  const res = spawnSync(
    'npx',
    [
      'prisma', 'migrate', 'diff',
      '--from-migrations', 'prisma/migrations',
      '--to-schema-datamodel', 'prisma/schema.prisma',
      '--shadow-database-url', SHADOW_URL,
      '--exit-code',
    ],
    { cwd, encoding: 'utf8', shell: process.platform === 'win32' },
  );
  if (res.status === 0) {
    console.log(`ok        ${svc}`);
  } else if (res.status === 2) {
    console.error(`DRIFT     ${svc} — schema.prisma differs from prisma/migrations; run 'npx prisma migrate dev' in services/${svc}`);
    drifted++;
  } else {
    console.error(`ERROR     ${svc} — ${res.stderr?.trim() || res.stdout?.trim() || 'migrate diff failed'}`);
    drifted++;
  }
}

if (drifted) {
  console.error(`\ncheck-migration-drift: ${drifted} service(s) drifted or failed.`);
  process.exit(1);
}
console.log(`\ncheck-migration-drift: OK — ${services.length} services, migrations match schemas.`);
