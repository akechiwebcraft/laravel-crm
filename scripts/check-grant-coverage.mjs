#!/usr/bin/env node
/**
 * check-grant-coverage — a permission a route enforces must be grantable to
 * somebody other than the Owner.
 *
 * ── The gap this closes ──────────────────────────────────────────────────
 *
 * `check:permissions` proves every enforced key exists in the catalog. It says
 * nothing about whether any *role* grants it. A key that exists, is enforced,
 * and appears in no role is reachable only by a holder of `*` — so the feature
 * behind it 403s for every role a tenant actually assigns, including
 * Administrator, and the admin console renders a button that always fails.
 *
 * Doc 27 produced exactly that: billing credit notes, dunning, usage metering
 * and tenant suspend/resume/archive all shipped with controllers, routes and
 * catalog entries, and no role could be given any of them.
 *
 * ── Reads the catalog, does not parse it ─────────────────────────────────
 *
 * Role grants are built from spreads over action arrays and template literals.
 * A regex over the source reported 179 orphans including `assistant.use`,
 * which the member role plainly grants — so this compiles the module with the
 * TypeScript API and reads the real exported values.
 *
 * ── What it does not check ───────────────────────────────────────────────
 *
 * The reverse direction — catalog keys no route enforces — is reported but not
 * enforced. Some are deliberately reserved ahead of a feature, and failing on
 * them would mean a suppression list nobody reads. They are printed so the
 * count stays visible.
 */
import fs from 'node:fs';
import path from 'node:path';
import ts from 'typescript';

const ROOT = path.resolve(import.meta.dirname, '..');
const CATALOG = path.join(ROOT, 'services/authorization-service/prisma/permission-catalog.ts');

/**
 * Keys deliberately withheld from every role, with the reason. An entry here
 * is a decision; an entry missing from here is a bug.
 */
const DELIBERATELY_OWNER_ONLY = new Map([
  [
    'payroll.compensation.read',
    "seeing every employee's salary is a separate decision a tenant makes explicitly, not something bundled into Administrator",
  ],
  [
    'payroll.compensation.manage',
    'same reasoning as payroll.compensation.read — setting salaries is not implied by running pay cycles',
  ],
]);

const fail = (msg) => {
  console.error(`\ncheck-grant-coverage: FAIL — ${msg}`);
  process.exit(1);
};

/** Compile and evaluate the catalog module, returning its exports. */
function loadCatalog() {
  const source = fs.readFileSync(CATALOG, 'utf8');
  const js = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const module = { exports: {} };
  // The catalog is a pure data module with no imports — evaluating it is how
  // the spreads and template literals get resolved, which is the whole point.
  new Function('module', 'exports', 'require', js)(module, module.exports, () => {
    throw new Error('permission-catalog.ts is expected to have no imports');
  });
  return module.exports;
}

function walk(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) {
      if (['node_modules', 'dist', 'generated', 'prisma-client'].includes(e.name)) continue;
      walk(p, out);
    } else if (e.name.endsWith('.ts') && !e.name.includes('.spec.')) out.push(p);
  }
  return out;
}

/**
 * Every key a service uses to guard something.
 *
 * Decorators are the common case, but not the only one: search-service gates
 * *sharing* a saved view on `search.manage` inside the service body, because
 * the check is conditional on `dto.shared` and a decorator cannot express
 * that. A decorator-only scan called it unenforced and would have missed it as
 * an orphan, so any catalog-key literal appearing in service source counts —
 * including one assigned to a constant and used elsewhere.
 */
function enforcedKeys(catalogKeys) {
  const found = new Map();
  const add = (key, svc) => {
    if (!found.has(key)) found.set(key, new Set());
    found.get(key).add(svc);
  };
  for (const svc of fs.readdirSync(path.join(ROOT, 'services'), { withFileTypes: true })) {
    if (!svc.isDirectory()) continue;
    for (const file of walk(path.join(ROOT, 'services', svc.name, 'src'))) {
      const src = fs.readFileSync(file, 'utf8');
      for (const m of src.matchAll(/@Require(?:Any)?Permission\(\s*([^)]*)\)/g)) {
        for (const lit of m[1].matchAll(/'([a-z][a-z0-9.*_-]+)'/g)) add(lit[1], svc.name);
      }
      // Any bare catalog key in service source — covers in-body checks and
      // keys held in constants. The catalog is the allow-list, so this cannot
      // pick up arbitrary strings.
      for (const lit of src.matchAll(/'([a-z][a-z0-9.*_-]+)'/g)) {
        if (catalogKeys.has(lit[1])) add(lit[1], svc.name);
      }
    }
  }
  return found;
}

const covers = (grant, key) =>
  grant === '*' || grant === key || (grant.endsWith('.*') && key.startsWith(grant.slice(0, -1)));

const { PERMISSIONS, ROLES } = loadCatalog();
if (!Array.isArray(PERMISSIONS) || !Array.isArray(ROLES) || ROLES.length === 0) {
  fail('could not read PERMISSIONS/ROLES from the catalog — the loader is broken, not the code');
}

const catalogKeySet = new Set(PERMISSIONS.map((p) => p.key));
const enforced = enforcedKeys(catalogKeySet);
if (enforced.size === 0) {
  fail('found zero enforced permissions — the scanner is broken, not the code');
}

const grantingRoles = ROLES.filter((r) => !r.keys.includes('*'));
const orphans = [];
const allowed = [];
for (const [key, services] of enforced) {
  if (key.includes('*')) continue;
  if (grantingRoles.some((r) => r.keys.some((g) => covers(g, key)))) continue;
  if (DELIBERATELY_OWNER_ONLY.has(key)) {
    allowed.push({ key, reason: DELIBERATELY_OWNER_ONLY.get(key) });
    continue;
  }
  orphans.push({ key, services: [...services].join(', ') });
}

const catalogKeys = PERMISSIONS.map((p) => p.key);
const unenforced = catalogKeys.filter((k) => !enforced.has(k) && !k.includes('*'));

console.log(`Roles                  : ${ROLES.map((r) => `${r.slug}(${r.keys.length})`).join(', ')}`);
console.log(`Catalog permissions    : ${catalogKeys.length}`);
console.log(`Guarded by a service   : ${enforced.size} (decorators + in-body checks)`);
if (allowed.length) {
  console.log(`\nDeliberately Owner-only (${allowed.length}):`);
  for (const a of allowed) console.log(`  ${a.key.padEnd(34)} ${a.reason}`);
}

if (unenforced.length) {
  console.log(`\nIn the catalog, guarding nothing — ${unenforced.length}, reported not enforced:`);
  console.log(`  ${unenforced.slice(0, 12).join(', ')}${unenforced.length > 12 ? `, … +${unenforced.length - 12}` : ''}`);
  console.log(
    '  A tenant admin can grant these and nothing changes. Some are reserved ahead of a\n' +
      '  feature, which is legitimate; telling those from leftovers needs judgement, and\n' +
      '  failing on all of them would produce a suppression list nobody reads.',
  );
}

if (orphans.length) {
  console.log('\nEnforced but grantable to NOBODY except an Owner:');
  for (const o of orphans) console.log(`  ${o.key.padEnd(34)} ${o.services}`);
  fail(
    `${orphans.length} enforced permission(s) no role can be given. Add each to a role, or to ` +
      'DELIBERATELY_OWNER_ONLY with the reason. Otherwise the feature 403s for every role a ' +
      'tenant actually assigns, including Administrator.',
  );
}

console.log('\ncheck-grant-coverage: OK — every enforced permission is grantable to some role.');
