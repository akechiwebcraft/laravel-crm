/**
 * CI guard: every permission key referenced by a frontend must exist in the
 * authorization-service permission catalog (the seeded source of truth), and
 * no legacy `resource:action` colon-dialect key may remain.
 *
 * Scans apps/{portal,admin,customer}/src (non-spec .ts/.tsx) for:
 *   - `permission: '<key>'` / `permission="<key>"`  (nav registries, RbacGuard)
 *   - `can('<key>')` / `can(<expr>, '<key>')` / `rbac.can('<key>')`
 *
 * Catalog keys come from `prisma/print-permission-keys.ts` in the
 * authorization service (pure data — no database needed).
 *
 * Run from the repo root:  npm run check:permissions
 */
import { execSync } from 'node:child_process';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(fileURLToPath(import.meta.url), '..', '..');
const APPS = ['portal', 'admin', 'customer'];
// Doc 03: server-side guard decorators + gateway route hints are checked too.
const SERVICES_DIR = join(fileURLToPath(import.meta.url), '..', '..', 'services');
const GATEWAY_SRC = join(fileURLToPath(import.meta.url), '..', '..', 'apps', 'gateway', 'src');
const AUTHZ_DIR = join(ROOT, 'services', 'authorization-service');

// --- 1. Load the catalog ------------------------------------------------------

function loadCatalogKeys() {
  const out = execSync('npx ts-node --transpile-only prisma/print-permission-keys.ts', {
    cwd: AUTHZ_DIR,
    encoding: 'utf8',
  });
  return new Set(JSON.parse(out.trim()));
}

// --- 2. Collect referenced keys -----------------------------------------------

/** permission: '<key>' | permission="<key>" | permission={'<key>'} */
const PERMISSION_PROP = /\bpermission\s*[:=]\s*\{?\s*['"]([^'"]+)['"]/g;
/** can('<key>') | can(expr, '<key>') | rbac.can('<key>') — first string arg wins. */
const CAN_CALL = /\bcan(?:All|Any)?\(\s*(?:[^,()'"]+,\s*)?['"]([^'"]+)['"]/g;

function* walk(dir) {
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) {
      yield* walk(full);
    } else if (/\.(ts|tsx)$/.test(entry) && !/\.spec\./.test(entry)) {
      yield full;
    }
  }
}

/** All quoted keys inside @RequirePermission(...)/@RequireAnyPermission([...])/@RequireOwnershipOr('key', ...) and gateway 'permission:' hints. */
const DECORATOR_CALL = /@Require(?:Any)?Permission\(([^)]*)\)/g;
const OWNERSHIP_CALL = /@RequireOwnershipOr\(\s*['"]([^'"]+)['"]/g;

function collectServiceReferences(refs) {
  const roots = [SERVICES_DIR, GATEWAY_SRC];
  for (const root of roots) {
    for (const file of walk(root)) {
      if (file.includes('node_modules') || file.includes('generated') || file.includes('dist')) continue;
      const text = readFileSync(file, 'utf8');
      DECORATOR_CALL.lastIndex = 0;
      for (const m of text.matchAll(DECORATOR_CALL)) {
        for (const q of m[1].matchAll(/['"]([^'"]+)['"]/g)) {
          if (!refs.has(q[1])) refs.set(q[1], []);
          refs.get(q[1]).push(file.slice(ROOT.length + 1));
        }
      }
      OWNERSHIP_CALL.lastIndex = 0;
      for (const m of text.matchAll(OWNERSHIP_CALL)) {
        if (!refs.has(m[1])) refs.set(m[1], []);
        refs.get(m[1]).push(file.slice(ROOT.length + 1));
      }
      PERMISSION_PROP.lastIndex = 0;
      if (file.includes(join('gateway', 'src'))) {
        for (const m of text.matchAll(PERMISSION_PROP)) {
          if (!refs.has(m[1])) refs.set(m[1], []);
          refs.get(m[1]).push(file.slice(ROOT.length + 1));
        }
      }
    }
  }
}

function collectReferences() {
  const refs = new Map(); // key -> [file, ...]
  for (const app of APPS) {
    const src = join(ROOT, 'apps', app, 'src');
    for (const file of walk(src)) {
      const text = readFileSync(file, 'utf8');
      for (const re of [PERMISSION_PROP, CAN_CALL]) {
        re.lastIndex = 0;
        for (const match of text.matchAll(re)) {
          const key = match[1];
          if (!refs.has(key)) refs.set(key, []);
          refs.get(key).push(file.slice(ROOT.length + 1));
        }
      }
    }
  }
  collectServiceReferences(refs);
  return refs;
}

// --- 3. Validate ---------------------------------------------------------------

/** True when `key` is the wildcard dialect and covers ≥1 catalog key. */
function wildcardMatchesCatalog(key, catalog) {
  if (key === '*') return true;
  if (!key.endsWith('.*')) return false;
  const prefix = key.slice(0, -1);
  for (const known of catalog) if (known.startsWith(prefix)) return true;
  return false;
}

const catalog = loadCatalogKeys();
const refs = collectReferences();
const failures = [];

for (const [key, files] of refs) {
  if (key.includes(':')) {
    failures.push(`LEGACY colon-dialect key '${key}' in:\n    ${[...new Set(files)].join('\n    ')}`);
  } else if (!catalog.has(key) && !wildcardMatchesCatalog(key, catalog)) {
    failures.push(`UNKNOWN key '${key}' (not in the seeded catalog) in:\n    ${[...new Set(files)].join('\n    ')}`);
  }
}

if (failures.length > 0) {
  console.error(`check-permission-keys: ${failures.length} problem(s)\n`);
  for (const f of failures) console.error(`  - ${f}\n`);
  console.error(
    'Every frontend permission reference must exist in ' +
      'services/authorization-service/prisma/permission-catalog.ts (dot dialect). ' +
      'Seed new keys there — never invent keys in frontend code.',
  );
  process.exit(1);
}

console.log(
  `check-permission-keys: OK — ${refs.size} distinct key(s) across ${APPS.length} apps + 22 services + gateway, all present in the ${catalog.size}-key catalog.`,
);
