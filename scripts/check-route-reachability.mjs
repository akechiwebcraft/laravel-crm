#!/usr/bin/env node
/**
 * check:route-reachability — a public controller must be reachable, and a
 * gateway route must point at something real.
 *
 * ── Why this gate exists ─────────────────────────────────────────────────
 *
 * The gateway is the single public entry point: browsers reach services only
 * through `ROUTES` in apps/gateway/src/proxy/routes.ts, and an unmatched prefix
 * falls through to a Nest 404. So a service can ship a complete, guarded,
 * tested API and have it be unreachable by every frontend because one line is
 * missing from a table in a different app. Nothing fails at build time, no test
 * covers the seam, and the service's own specs all pass.
 *
 * That is what happened to the doc 28 compliance module. audit-service exposed
 * 22 routes — DSR requests, consent records, retention policies, legal holds,
 * access reviews, hash-chain verification — the SDK had typed methods for them,
 * the admin Compliance Center had a five-tab UI calling them, and there was no
 * `/api/v1/compliance` entry. Every call 404'd. The page has a graceful error
 * state, so it rendered "the compliance module could not be reached" forever
 * rather than crashing, and a live page crawl counted it as OK.
 *
 * ── What is checked ──────────────────────────────────────────────────────
 *
 * 1. Every non-internal controller is covered by some gateway route prefix.
 * 2. Every gateway route has a controller in its upstream that could serve it.
 *
 * Controllers whose routes are *all* `@Internal()` are excluded: those are
 * service-to-service only and are deliberately not exposed. `@Public()`-only
 * controllers still need a route — public means "no token", not "no gateway".
 */
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const ROUTES_FILE = path.join(ROOT, 'apps/gateway/src/proxy/routes.ts');

const fail = (msg) => {
  console.error(`\ncheck-route-reachability: FAIL — ${msg}`);
  process.exit(1);
};

/** `upstream: 'knowledgeBase'` -> `services/knowledge-base-service`. */
const upstreamDir = (name) =>
  `services/${name.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}-service`;

if (!fs.existsSync(ROUTES_FILE)) fail('gateway route table not found');

const routesSrc = fs.readFileSync(ROUTES_FILE, 'utf8');
const routes = [];
for (const entry of routesSrc.matchAll(/\{[^{}]*prefix:\s*'([^']+)'[^{}]*\}/g)) {
  const upstream = /upstream:\s*'([A-Za-z]+)'/.exec(entry[0])?.[1];
  if (upstream) routes.push({ prefix: entry[1], upstream });
}
if (routes.length === 0) fail('parsed zero gateway routes — the parser is broken, not the code');

/**
 * Controller prefixes in a service. Three decorator forms are in use and all
 * three matter — missing one produces a false "unreachable", which is how a
 * first draft of this check reported three phantom problems:
 *   @Controller('crm/leads')                          -> 'crm/leads'
 *   @Controller()                                     -> ''  (routes sit at the root)
 *   @Controller({ path: 'scim/v2/Users', version: … }) -> 'scim/v2/Users'
 */
function controllersOf(serviceDir) {
  const out = [];
  const walk = (dir) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      if (e.name === 'node_modules' || e.name === 'dist') continue;
      const p = path.join(dir, e.name);
      if (e.isDirectory()) {
        walk(p);
        continue;
      }
      if (!e.name.endsWith('.controller.ts') || e.name.includes('.spec.')) continue;
      const src = fs.readFileSync(p, 'utf8');
      const verbs = [...src.matchAll(/@(?:Get|Post|Put|Patch|Delete)\(/g)].length;
      const internal = [...src.matchAll(/@Internal\(\)/g)].length;
      const meta = { file: path.relative(ROOT, p), verbs, allInternal: verbs > 0 && internal >= verbs };

      let matched = false;
      for (const m of src.matchAll(/@Controller\(\s*'([^']*)'\s*\)/g)) {
        out.push({ prefix: m[1], versioned: true, ...meta });
        matched = true;
      }
      for (const m of src.matchAll(/@Controller\(\s*\{([^}]*)\}\s*\)/g)) {
        const p = /path:\s*'([^']*)'/.exec(m[1])?.[1];
        if (p === undefined) continue;
        // SCIM mounts at /api/scim/... with no version segment, so building
        // /api/v1/<prefix> for it would report a phantom unreachable route.
        out.push({ prefix: p, versioned: !/VERSION_NEUTRAL/.test(m[1]), ...meta });
        matched = true;
      }
      if (!matched && /@Controller\(\s*\)/.test(src)) {
        out.push({ prefix: '', versioned: true, ...meta });
      }
    }
  };
  const src = path.join(ROOT, serviceDir, 'src');
  if (fs.existsSync(src)) walk(src);
  return out;
}

/** Infrastructure surfaces that are scraped in-cluster, never proxied. */
const NOT_PUBLIC = /^(health|metrics)(\/|$)/;

const unreachable = [];
const dangling = [];
let controllerCount = 0;

/**
 * Services that ship public controllers but appear in no gateway route at all.
 *
 * The loop below iterates upstreams *found in the route table*, so a service
 * with no entry was never visited — it was invisible rather than reported, and
 * "Controllers seen" quietly dropped by however many it had. That is the P0-31
 * failure mode (a whole module 404ing because nothing routed to it) in the one
 * situation most likely to produce it: adding a new service. P0-31 itself was
 * caught only because the compliance module lived inside audit-service, which
 * already had a route; a new *service* would have sailed through.
 *
 * Verified by deleting payroll-service's route entry and watching the gate go
 * from OK to naming it.
 */
const routedDirs = new Set(routes.map((r) => upstreamDir(r.upstream)));
const unrouted = [];
for (const entry of fs.readdirSync(path.join(ROOT, 'services'), { withFileTypes: true })) {
  if (!entry.isDirectory()) continue;
  const dir = `services/${entry.name}`;
  if (routedDirs.has(dir)) continue;
  if (!fs.existsSync(path.join(ROOT, dir, 'src'))) continue;
  const publicControllers = controllersOf(dir).filter(
    (c) => c.prefix !== '' && !NOT_PUBLIC.test(c.prefix) && !c.allInternal,
  );
  if (publicControllers.length) {
    unrouted.push({ dir, controllers: publicControllers });
  }
}

for (const upstream of [...new Set(routes.map((r) => r.upstream))]) {
  const dir = upstreamDir(upstream);
  if (!fs.existsSync(path.join(ROOT, dir))) {
    fail(`upstream '${upstream}' maps to ${dir}, which does not exist`);
  }
  const controllers = controllersOf(dir);
  const upRoutes = routes.filter((r) => r.upstream === upstream);
  controllerCount += controllers.length;

  for (const c of controllers) {
    if (c.prefix === '' || NOT_PUBLIC.test(c.prefix) || c.allInternal) continue;
    const full = c.versioned ? `/api/v1/${c.prefix}` : `/api/${c.prefix}`;
    const covered = upRoutes.some((r) => full.startsWith(r.prefix) || r.prefix.startsWith(full));
    if (!covered) unreachable.push({ upstream, full, ...c });
  }

  for (const r of upRoutes) {
    // Strip `/api/` and an optional version segment to compare against the
    // controller prefix (services use setGlobalPrefix('api') + URI versioning).
    const tail = r.prefix.replace(/^\/api\/(?:v\d+\/)?/, '');
    const head = tail.split('/')[0];
    const served = controllers.some(
      (c) => c.prefix === '' || tail.startsWith(c.prefix) || c.prefix.startsWith(head),
    );
    if (!served) dangling.push(r);
  }
}

console.log(`Gateway routes    : ${routes.length}`);
console.log(`Controllers seen  : ${controllerCount + unrouted.reduce((n, u) => n + u.controllers.length, 0)}`);
console.log(`Services routed   : ${routedDirs.size}`);

if (unrouted.length) {
  console.error('\nServices with public controllers and NO gateway route — every route in them 404s:');
  for (const u of unrouted) {
    console.error(`  ${u.dir.padEnd(34)} ${u.controllers.length} public controller(s)`);
    for (const c of u.controllers) console.error(`      ${c.prefix}`);
  }
}

if (unreachable.length) {
  console.error('\nPublic controllers no gateway route covers — unreachable by every frontend:');
  for (const u of unreachable) {
    console.error(`  ${u.upstream.padEnd(14)} ${u.full.padEnd(40)} ${String(u.verbs).padStart(2)} route(s)  ${u.file}`);
  }
}
if (dangling.length) {
  console.error('\nGateway routes whose upstream has no such controller — these 404:');
  for (const d of dangling) console.error(`  ${d.upstream.padEnd(14)} ${d.prefix}`);
}
if (unreachable.length || dangling.length || unrouted.length) {
  fail(
    `${unreachable.length} unreachable controller(s), ${dangling.length} dangling route(s), ` +
      `${unrouted.length} unrouted service(s). ` +
      'Add the missing entry to apps/gateway/src/proxy/routes.ts, or mark the routes @Internal().',
  );
}

console.log(
  '\ncheck-route-reachability: OK — every public controller is routed, and every route has an upstream that serves it.',
);
