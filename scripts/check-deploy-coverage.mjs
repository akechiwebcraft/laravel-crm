#!/usr/bin/env node
/**
 * check:deploy-coverage — every service must be built by CI and deployed by Helm.
 *
 * ── Why this gate exists ─────────────────────────────────────────────────
 *
 * A service reaches production through three independent lists that nothing
 * kept in sync:
 *
 *   1. `services/<name>/Dockerfile`                        — it can be built
 *   2. the image matrix in .github/workflows/{deploy,build-images}.yml
 *                                                          — it *is* built
 *   3. `services:` in infrastructure/kubernetes/helm/…/values.yaml
 *                                                          — it is deployed
 *
 * Adding a service touches the repo, docker-compose.full.yml and the gateway
 * route table, all of which are exercised locally — and misses these two,
 * neither of which any local run or unit test covers.
 *
 * On 2026-08-06 **eight of thirty services** had a Dockerfile and appeared in
 * neither workflow: metadata (doc 27), workflow (doc 24), reporting (doc 25),
 * and all five doc-29 HRMS services. Three of those eight *were* listed in the
 * Helm chart, so a production deploy would pull an image tag that had never
 * been pushed (ImagePullBackOff). The other five were missing from the chart
 * too, so they were simply absent — and because the gateway's env schema
 * defaults each service URL to `http://localhost:30xx`, the gateway booted
 * cleanly and proxied every one of their routes to its own pod, where nothing
 * was listening. A valid-but-wrong default turns a config error at boot into a
 * connection error at request time.
 *
 * None of that is visible from the compose stack, which lists all thirty.
 *
 * Frontends (apps/*) are checked the same way, since they ship as images too.
 */
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const WORKFLOWS = ['.github/workflows/deploy.yml', '.github/workflows/build-images.yml'];
const HELM_VALUES = 'infrastructure/kubernetes/helm/rocketcrm/values.yaml';

const fail = (msg) => {
  console.error(`\ncheck-deploy-coverage: FAIL — ${msg}`);
  process.exit(1);
};

/** Everything with a Dockerfile: services/* and apps/*. */
function buildable() {
  const out = [];
  for (const group of ['services', 'apps']) {
    const dir = path.join(ROOT, group);
    if (!fs.existsSync(dir)) continue;
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      if (!e.isDirectory()) continue;
      if (fs.existsSync(path.join(dir, e.name, 'Dockerfile'))) out.push(e.name);
    }
  }
  return out.sort();
}

/** Image names in a workflow matrix — both the inline and block YAML forms. */
function imagesIn(file) {
  const p = path.join(ROOT, file);
  if (!fs.existsSync(p)) fail(`${file} not found`);
  const src = fs.readFileSync(p, 'utf8');
  const names = new Set();
  for (const m of src.matchAll(/\{\s*image:\s*([a-z0-9-]+)/g)) names.add(m[1]);
  for (const m of src.matchAll(/^\s*-\s*image:\s*([a-z0-9-]+)\s*$/gm)) names.add(m[1]);
  return names;
}

/** `- name: x` entries under the `services:` list in Helm values. */
function helmDeployed() {
  const p = path.join(ROOT, HELM_VALUES);
  if (!fs.existsSync(p)) fail(`${HELM_VALUES} not found`);
  const src = fs.readFileSync(p, 'utf8');
  const start = src.indexOf('\nservices:');
  if (start === -1) fail('no `services:` list in Helm values');
  const names = new Set();
  for (const m of src.slice(start).matchAll(/^\s*-\s*name:\s*([a-z0-9-]+)\s*$/gm)) {
    names.add(m[1]);
  }
  return names;
}

/**
 * Required env vars declared in a zod schema chunk — those with neither
 * `.default()` nor `.optional()`, so an absent value stops the service at boot.
 *
 * The slice handed in MUST include the block's closing `})`. A first draft cut
 * it off, so the terminating lookahead never matched and the last key of every
 * `.extend({})` block was silently dropped — which is almost always the
 * `<SERVICE>_DATABASE_URL`, the single most important one. It reported a clean
 * result for entirely the wrong reason.
 */
function requiredEnvKeys(src) {
  const keys = new Set();
  for (const m of src.matchAll(
    /^\s{2,}([A-Z][A-Z0-9_]*)\s*:\s*z\.([\s\S]*?)(?=\n\s{2,}[A-Z][A-Z0-9_]*\s*:|\n\s*\}\))/gm,
  )) {
    if (!/\.default\(|\.optional\(/.test(m[2])) keys.add(m[1]);
  }
  return keys;
}

/** Required env vars per service, resolving the shared @rocketcrm/config schemas. */
function requiredEnv() {
  const cfgPath = path.join(ROOT, 'packages/config/src/env.ts');
  if (!fs.existsSync(cfgPath)) fail('packages/config/src/env.ts not found');
  const cfgSrc = fs.readFileSync(cfgPath, 'utf8');

  const shared = {};
  for (const name of ['baseEnvSchema', 'redisEnvSchema', 'corsEnvSchema', 'rateLimitEnvSchema', 'jwtEnvSchema']) {
    const i = cfgSrc.indexOf(`export const ${name} = z.object({`);
    shared[name] = i === -1 ? new Set() : requiredEnvKeys(cfgSrc.slice(i, cfgSrc.indexOf('});', i) + 3));
  }

  const out = new Map();
  for (const e of fs.readdirSync(path.join(ROOT, 'services'), { withFileTypes: true })) {
    if (!e.isDirectory()) continue;
    const f = path.join(ROOT, 'services', e.name, 'src/config/configuration.ts');
    if (!fs.existsSync(f)) continue;
    const src = fs.readFileSync(f, 'utf8');
    const keys = new Set();
    for (const [name, set] of Object.entries(shared)) {
      if (src.includes(name)) for (const k of set) keys.add(k);
    }
    const i = src.indexOf('.extend({');
    if (i !== -1) {
      const end = src.indexOf('\n  });', i);
      for (const k of requiredEnvKeys(end === -1 ? src.slice(i) : src.slice(i, end + 6))) keys.add(k);
    }
    out.set(e.name, keys);
  }
  return out;
}

/** Uppercase env keys a YAML file supplies (values, `${VAR}` refs, portEnv, documented secret keys). */
function envKeysIn(file, { comments = false } = {}) {
  const p = path.join(ROOT, file);
  if (!fs.existsSync(p)) fail(`${file} not found`);
  const src = fs.readFileSync(p, 'utf8');
  const keys = new Set([...src.matchAll(/^\s{2,}([A-Z][A-Z0-9_]*):\s/gm)].map((m) => m[1]));
  for (const m of src.matchAll(/\$\{([A-Z][A-Z0-9_]*)/g)) keys.add(m[1]);
  for (const m of src.matchAll(/portEnv:\s*([A-Z][A-Z0-9_]*)/g)) keys.add(m[1]);
  // Helm secrets are supplied out-of-band via `existingSecret`; the chart
  // documents their names in comments rather than listing values.
  if (comments) {
    // The trailing `(?![A-Z0-9_])` is load-bearing: without it the greedy class
    // backtracks and matches JWT_ACCESS_SECRET inside JWT_ACCESS_SECRET_X, so a
    // renamed or typo'd key would still read as "supplied" — the gate would
    // report a pass on exactly the drift it exists to catch.
    for (const m of src.matchAll(/#\s*([A-Z][A-Z0-9_]*(?:_SECRET|_KEY|_DATABASE_URL))(?![A-Z0-9_])/g)) {
      keys.add(m[1]);
    }
  }
  return keys;
}

/** Local databases created by scripts/provision-dbs.mjs. */
function provisionedDbs() {
  const p = path.join(ROOT, 'scripts/provision-dbs.mjs');
  if (!fs.existsSync(p)) return null;
  const src = fs.readFileSync(p, 'utf8');
  return new Set([...src.matchAll(/'([a-z][a-z0-9_]*)'/g)].map((m) => m[1]));
}

const all = buildable();
if (all.length === 0) fail('found nothing with a Dockerfile — the scan is broken, not the repo');

const perWorkflow = WORKFLOWS.map((w) => ({ file: w, images: imagesIn(w) }));
const helm = helmDeployed();

const problems = [];
for (const name of all) {
  const missingFrom = perWorkflow.filter((w) => !w.images.has(name)).map((w) => path.basename(w.file));
  const notDeployed = !helm.has(name);
  if (missingFrom.length || notDeployed) {
    problems.push({ name, missingFrom, notDeployed });
  }
}

// A Helm entry with no Dockerfile would deploy an image that cannot exist.
const phantom = [...helm].filter((n) => !all.includes(n)).sort();

// ── Every required env var must be supplied by compose AND by Helm ────────
//
// Same root cause as the image/deployment gaps: a service is added, and one of
// the fleet-wide lists is not updated. The compose stack is booted by a CI job
// so it is partly self-checking; the Helm chart is run nowhere, and P0-32
// showed it drifting by five whole services.
const required = requiredEnv();
const composeEnv = envKeysIn('docker-compose.full.yml');
const helmEnv = envKeysIn(HELM_VALUES, { comments: true });
const requiredCount = [...required.values()].reduce((n, s) => n + s.size, 0);
if (requiredCount === 0) {
  fail('parsed zero required env vars across all services — the parser is broken, not the code');
}

const envGaps = [];
for (const [svc, keys] of [...required].sort()) {
  const compose = [...keys].filter((k) => !composeEnv.has(k));
  // Per-service DATABASE_URLs come from the out-of-band Secret; the chart
  // documents the `<SERVICE>_DATABASE_URL` convention rather than listing thirty.
  const chart = [...keys].filter((k) => !helmEnv.has(k) && !/_DATABASE_URL$/.test(k));
  if (compose.length || chart.length) envGaps.push({ svc, compose, chart });
}

// ── The event subscribers must be addressable from every service ──────────
//
// These three are the fan-out targets of `@rocketcrm/common`'s event transport.
// Unlike the vars above they are deliberately *optional* at runtime — an unset
// URL degrades to logging rather than failing a boot — which means nothing
// above checks them, and an absent one silently switches off a whole platform
// capability with no error anywhere.
//
// That is not hypothetical. `NOTIFICATION_SERVICE_URL` was known to nothing but
// the gateway, so no transactional email was ever sent (P0-24), and
// `WORKFLOW_SERVICE_URL` was likewise absent from the shared env, so 29 of 30
// services could not start a workflow (P0-36). Both were invisible precisely
// because "not configured" and "configured and working" look identical.
//
// Checked in the *shared* compose env, not per-service: they belong to the
// anchor every service merges, and finding them on one service's block only
// would be the same drift in a new place.
const SUBSCRIBER_URLS = ['AUDIT_SERVICE_URL', 'NOTIFICATION_SERVICE_URL', 'WORKFLOW_SERVICE_URL'];
const composeSharedEnv = (() => {
  const src = fs.readFileSync(path.join(ROOT, 'docker-compose.full.yml'), 'utf8');
  const start = src.indexOf('&common-env');
  if (start === -1) fail('docker-compose.full.yml has no &common-env anchor — the parser is stale');
  // The anchor block runs to the first top-level key after it.
  const end = src.slice(start).search(/\n[a-z]/);
  return end === -1 ? src.slice(start) : src.slice(start, start + end);
})();
const subscriberGaps = SUBSCRIBER_URLS.flatMap((key) => {
  const gaps = [];
  if (!new RegExp(`^\\s+${key}:`, 'm').test(composeSharedEnv)) gaps.push(`${key} (compose shared env)`);
  if (!helmEnv.has(key)) gaps.push(`${key} (Helm values)`);
  return gaps;
});

// ── Every service needs a local database to develop against ───────────────
//
// scripts/provision-dbs.mjs was found stale in doc 11 (7 of 22 missing) — the
// same drift, in the local-dev list.
//
// The database name is read from the connection string compose actually uses,
// NOT derived from the variable name. A first draft derived it and reported
// api-management-service as missing, because its var is
// API_MANAGEMENT_DATABASE_URL while the database is called `apimgmt`. The
// abbreviation is real and deliberate; the derivation was the bug.
const dbs = provisionedDbs();
const dbGaps = [];
if (dbs) {
  const composeSrc = fs.readFileSync(path.join(ROOT, 'docker-compose.full.yml'), 'utf8');
  const dbNameFor = new Map();
  for (const m of composeSrc.matchAll(
    /([A-Z][A-Z0-9_]*_DATABASE_URL):\s*postgres(?:ql)?:\/\/[^\s]*?\/([a-z0-9_]+)\?/g,
  )) {
    dbNameFor.set(m[1], m[2]);
  }
  for (const [svc, keys] of required) {
    const dbVar = [...keys].find((k) => /_DATABASE_URL$/.test(k));
    if (!dbVar) continue;
    const dbName = dbNameFor.get(dbVar);
    if (!dbName) {
      dbGaps.push({ svc, dbVar, detail: 'no connection string in docker-compose.full.yml' });
    } else if (!dbs.has(dbName)) {
      dbGaps.push({ svc, dbVar, detail: `compose uses database '${dbName}', which provision-dbs.mjs does not create` });
    }
  }
}

console.log(`Buildable (Dockerfile) : ${all.length}`);
for (const w of perWorkflow) {
  console.log(`  ${path.basename(w.file).padEnd(20)} builds ${w.images.size}`);
}
console.log(`Helm deploys           : ${helm.size}`);
console.log(`Required env vars      : ${requiredCount} across ${required.size} service(s)`);
console.log(`Local databases        : ${dbs ? dbs.size : 'provision-dbs.mjs not found'}`);

if (problems.length) {
  console.error('\nShipped in the repo but missing from the production path:');
  for (const p of problems) {
    const bits = [];
    if (p.missingFrom.length) bits.push(`not built by ${p.missingFrom.join(' + ')}`);
    if (p.notDeployed) bits.push('not deployed by Helm');
    console.error(`  ${p.name.padEnd(26)} ${bits.join('; ')}`);
  }
}
if (phantom.length) {
  console.error('\nDeployed by Helm but has no Dockerfile — the image cannot exist:');
  for (const n of phantom) console.error(`  ${n}`);
}
if (envGaps.length) {
  console.error('\nRequired env vars a service would fail to boot without:');
  for (const g of envGaps) {
    if (g.compose.length) console.error(`  ${g.svc.padEnd(26)} compose missing: ${g.compose.join(', ')}`);
    if (g.chart.length) console.error(`  ${g.svc.padEnd(26)} helm missing:    ${g.chart.join(', ')}`);
  }
}
if (dbGaps.length) {
  console.error('\nServices with no local database in scripts/provision-dbs.mjs:');
  for (const g of dbGaps) console.error(`  ${g.svc.padEnd(26)} ${g.detail} (${g.dbVar})`);
}
if (subscriberGaps.length) {
  console.error('\nEvent-subscriber URLs missing — the capability switches off silently:');
  for (const g of subscriberGaps) console.error(`  ${g}`);
}

if (problems.length || phantom.length || envGaps.length || dbGaps.length || subscriberGaps.length) {
  const bits = [];
  if (problems.length) bits.push(`${problems.length} component(s) missing from the build/deploy path`);
  if (phantom.length) bits.push(`${phantom.length} phantom Helm entry(s)`);
  if (envGaps.length) bits.push(`${envGaps.length} service(s) with unsupplied required env vars`);
  if (dbGaps.length) bits.push(`${dbGaps.length} service(s) with no local database`);
  if (subscriberGaps.length) bits.push(`${subscriberGaps.length} unaddressable event subscriber(s)`);
  fail(
    `${bits.join(', ')}. A service must appear in every fleet-wide list: both workflow ` +
      'matrices, the Helm `services:` list, docker-compose.full.yml and scripts/provision-dbs.mjs.',
  );
}

console.log(
  `\ncheck-deploy-coverage: OK — all ${all.length} buildable components are built by CI and deployed by ` +
    'Helm, every required env var is supplied by compose and the chart, every service has a local database, ' +
    `and all ${SUBSCRIBER_URLS.length} event subscribers are addressable from the shared env.`,
);
