#!/usr/bin/env node
/**
 * Fails when a frontend sends a query parameter its service will reject.
 *
 * This is the third and last gate in the family opened by the 2026-08-05 audit's
 * P1-9 finding — "seven data surfaces send requests their API rejects, 422 on
 * every load, and render as *no data yet*". That finding had three distinct
 * shapes, and until now only one of them was gated:
 *
 *   1. `pageSize` above the service's `@Max(n)`      → `check:page-sizes` ✅
 *   2. a query key the DTO never declares            → nothing ❌   (this file)
 *   3. a query value outside the allowed set         → nothing ❌   (this file)
 *
 * Shape 2 was the portal's "Today's tasks" widget sending `?due=today`. No DTO
 * anywhere declares `due`, so `forbidNonWhitelisted` rejected it with a 422 on
 * every single render since the widget was written. Shape 3 was
 * `?status=pending` against `ProjectRequestStatus`, whose members are DRAFT,
 * SUBMITTED, IN_REVIEW, APPROVED, REJECTED and CANCELLED — no PENDING. Both
 * typecheck, both lint, both read correctly in review, and both were wrapped in
 * a `safe()` helper that turned the rejection into a convincing empty state.
 *
 * ── Why the scope is what it is ──────────────────────────────────────────
 *
 * Most frontend calls go through the SDK's *typed* methods, where `tsc` already
 * rejects a bad value. The hole is the untyped escape hatch — a hand-written
 * path string handed to `sdk.client.get()`, `api.get()`, `gatewayJson()` or
 * `forwardRequest()`. That is precisely where both shipped defects lived, so
 * that is what this checks. It is a small surface, deliberately: a gate that
 * covers the one place types cannot reach beats a broad one that guesses.
 *
 * Dynamic values (`?status=${key}`) are skipped — their value is not knowable
 * here. The runtime authority for those remains the live crawl.
 *
 * ── Where "allowed" comes from ───────────────────────────────────────────
 *
 * Never hard-coded. Three sources, in order:
 *   a. `@IsIn([...])` / `@IsEnum(X)` on the DTO field — the explicit contract.
 *   b. the Prisma enum, for fields the DTO types as a free `string` and the
 *      service normalizes (`toProjectStatus()` upper-cases and then throws on
 *      anything not in `ProjectStatus`). This is the case that catches
 *      `?status=pending`, and it is why (a) alone is not enough.
 *   c. nothing — the parameter is unconstrained and only its *name* is checked.
 *
 * Usage: node scripts/check-query-values.mjs
 */
import { readFileSync, readdirSync, existsSync, statSync } from 'node:fs';
import { dirname, join, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO_ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const SKIP_DIRS = /^(node_modules|\.next|dist|coverage|generated|storybook-static|migrations|\.turbo|\.nx)$/;
const rel = (p) => p.slice(REPO_ROOT.length + 1).split(sep).join('/');

function walk(dir, out = []) {
  let entries;
  try {
    entries = readdirSync(dir, { withFileTypes: true });
  } catch {
    return out;
  }
  for (const e of entries) {
    const p = join(dir, e.name);
    if (e.isDirectory()) {
      if (!SKIP_DIRS.test(e.name)) walk(p, out);
    } else if (/\.tsx?$/.test(e.name)) {
      out.push(p);
    }
  }
  return out;
}

// ── 1. Gateway route table → which service answers a path ────────────────
/**
 * Parsed, not duplicated. If a new prefix is added to the gateway and this
 * script cannot resolve its service directory, it fails loudly rather than
 * skipping the routes silently.
 */
function loadRouteTable() {
  const src = readFileSync(join(REPO_ROOT, 'apps/gateway/src/proxy/routes.ts'), 'utf8');
  const routes = [];
  for (const m of src.matchAll(/prefix:\s*'([^']+)'\s*,\s*upstream:\s*'([^']+)'/g)) {
    routes.push({ prefix: m[1], upstream: m[2] });
  }
  // The table is order-sensitive (specific before general); preserve it, but
  // resolve longest-match-first so `/auth/mfa` beats `/auth`.
  routes.sort((a, b) => b.prefix.length - a.prefix.length);
  return routes;
}

const kebab = (s) => s.replace(/([a-z0-9])([A-Z])/g, '$1-$2').toLowerCase();

const ROUTES = loadRouteTable();
if (ROUTES.length === 0) {
  console.error('check-query-values: FAIL — parsed no routes from apps/gateway/src/proxy/routes.ts.');
  process.exit(1);
}

const upstreamDirs = new Map();
const unresolvedUpstreams = new Set();
for (const { upstream } of ROUTES) {
  if (upstreamDirs.has(upstream)) continue;
  const dir = `${kebab(upstream)}-service`;
  if (existsSync(join(REPO_ROOT, 'services', dir))) upstreamDirs.set(upstream, dir);
  else unresolvedUpstreams.add(upstream);
}
if (unresolvedUpstreams.size > 0) {
  console.error(
    `check-query-values: FAIL — gateway upstream(s) with no services/ directory: ${[...unresolvedUpstreams].join(', ')}.\n` +
      'Either the naming convention changed or a service was renamed; this script would otherwise skip those routes silently.',
  );
  process.exit(1);
}

/** '/projects?status=active' (relative to /api/v1) → service directory name. */
function serviceForPath(path) {
  const clean = '/api/v1' + path.split('?')[0];
  const hit = ROUTES.find((r) => clean === r.prefix || clean.startsWith(r.prefix + '/'));
  return hit ? upstreamDirs.get(hit.upstream) : null;
}

// ── 2. What each service accepts ─────────────────────────────────────────
const NORMALIZE = (v) => v.trim().replace(/[\s-]+/g, '_').toUpperCase();

/**
 * Parameters every list endpoint inherits from the shared pagination/sort base
 * DTOs. Collected from the DTOs themselves would be ideal, but these live in
 * `@rocketcrm/common` and are mixed in by extension, so they are named here.
 * Being present in this list only relaxes the *name* check — values are still
 * checked wherever a constraint is declared.
 */
const UNIVERSAL_PARAMS = new Set([
  'page', 'pageSize', 'limit', 'offset', 'cursor', 'sort', 'order', 'orderBy',
  'q', 'search', 'query', 'from', 'to', 'startDate', 'endDate', 'include', 'fields',
]);

/**
 * Param names whose DTO type is a bare `string` but which the service funnels
 * through a `toXStatus()`-style normalizer into a Prisma enum. Kept to the
 * three proven cases rather than every `*Type` enum in the schema — a wider net
 * would start guessing, and a gate that cries wolf gets deleted.
 */
const PRISMA_ENUM_FAMILIES = { status: 'Status', priority: 'Priority', stage: 'Stage' };

/**
 * `/project-requests` → `ProjectRequest`, so `status` there resolves to
 * `ProjectRequestStatus` and not to every `*Status` enum project-service owns.
 *
 * That distinction is the whole check. The first version of this script took
 * the union of all `*Status` enums per service, and project-service's
 * `ImportRowStatus` happens to contain `PENDING` — so the union accepted
 * `?status=pending`, the exact defect the gate exists to catch. Resolving the
 * resource first is what makes it land on `ProjectRequestStatus`
 * (DRAFT/SUBMITTED/IN_REVIEW/APPROVED/REJECTED/CANCELLED) where it belongs.
 */
function resourceEnumName(path, suffix) {
  const segment = path.split('?')[0].split('/').filter(Boolean)[0];
  if (!segment) return null;
  const singular = segment.replace(/ies$/, 'y').replace(/s$/, '');
  const pascal = singular
    .split('-')
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join('');
  return pascal + suffix;
}

function parsePrismaEnums(serviceDir) {
  const schema = join(REPO_ROOT, 'services', serviceDir, 'prisma/schema.prisma');
  const enums = new Map();
  if (!existsSync(schema)) return enums;
  const text = readFileSync(schema, 'utf8');
  for (const m of text.matchAll(/enum\s+(\w+)\s*\{([^}]*)\}/g)) {
    const values = m[2]
      .split('\n')
      .map((l) => l.replace(/\/\/.*$/, '').trim())
      .filter((l) => /^\w+$/.test(l));
    if (values.length > 0) enums.set(m[1], new Set(values.map(NORMALIZE)));
  }
  return enums;
}

/** String literals inside an array-literal source fragment. */
const literalsOf = (fragment) => [...fragment.matchAll(/['"]([^'"]+)['"]/g)].map((m) => m[1]);

function buildServiceCatalog(serviceDir) {
  const srcDir = join(REPO_ROOT, 'services', serviceDir, 'src');
  const declared = new Set();
  const constrained = new Map(); // param -> Set<normalized allowed value>
  const stringTyped = new Set(); // params declared as a plain `string`
  const tsEnums = new Map();
  const tsConstArrays = new Map();

  const files = existsSync(srcDir) ? walk(srcDir) : [];

  // Pass 1 — every enum and const string-array the service declares, so an
  // `@IsEnum(Foo)` / `@IsIn(BAR)` reference can be resolved instead of ignored.
  for (const file of files) {
    const text = readFileSync(file, 'utf8');
    for (const m of text.matchAll(/enum\s+(\w+)\s*\{([^}]*)\}/g)) {
      const members = [...m[2].matchAll(/(\w+)\s*=\s*['"]([^'"]+)['"]/g)].map((x) => x[2]);
      const bare = [...m[2].matchAll(/^\s*(\w+)\s*,?\s*$/gm)].map((x) => x[1]);
      const values = members.length > 0 ? members : bare;
      if (values.length > 0) tsEnums.set(m[1], new Set(values.map(NORMALIZE)));
    }
    for (const m of text.matchAll(/(?:const|readonly)\s+(\w+)\s*(?::[^=]+)?=\s*\[([^\]]*)\]/g)) {
      const values = literalsOf(m[2]);
      if (values.length > 0) tsConstArrays.set(m[1], new Set(values.map(NORMALIZE)));
    }
  }

  // Pass 2 — DTO fields and their constraints.
  for (const file of files.filter((f) => /\.dto\.ts$/.test(f))) {
    const text = readFileSync(file, 'utf8');
    // A field is its decorator block plus the declaration line. Decorators may
    // be stacked over several lines or crammed onto one; both are matched by
    // scanning declarations and looking back at the preceding block.
    const lines = text.split(/\r?\n/);
    lines.forEach((line, i) => {
      const decl = /^\s*(?:readonly\s+)?([a-zA-Z_$][\w$]*)[?!]?\s*:\s*([^;=]+)[;=]/.exec(line);
      if (!decl) return;
      const name = decl[1];
      const type = decl[2].trim();
      if (['constructor', 'if', 'for', 'return', 'function'].includes(name)) return;
      declared.add(name);
      if (/^string(\s*\|\s*undefined)?$/.test(type)) stringTyped.add(name);

      // Look back over the contiguous decorator block above the declaration,
      // plus the declaration line itself (single-line decorator style).
      let block = line;
      for (let j = i - 1; j >= 0; j--) {
        const prev = lines[j].trim();
        if (prev === '' || prev.startsWith('//') || prev.startsWith('*') || prev.startsWith('/*')) continue;
        if (!prev.startsWith('@')) break;
        block = lines[j] + '\n' + block;
      }

      let allowed = null;
      const isIn = /@IsIn\(\s*(\[[^\]]*\]|\w+)/.exec(block);
      const isEnum = /@IsEnum\(\s*(\[[^\]]*\]|\w+)/.exec(block);
      const ref = isIn?.[1] ?? isEnum?.[1];
      if (ref) {
        if (ref.startsWith('[')) {
          const values = literalsOf(ref);
          if (values.length > 0) allowed = new Set(values.map(NORMALIZE));
        } else {
          allowed = tsEnums.get(ref) ?? tsConstArrays.get(ref) ?? null;
        }
      }
      if (allowed) {
        const existing = constrained.get(name);
        // Same name on two DTOs → accept the union. Conservative on purpose:
        // whitelisting is per-endpoint, but resolving which endpoint answers a
        // path is not something this script can do reliably.
        if (existing) for (const v of allowed) existing.add(v);
        else constrained.set(name, new Set(allowed));
      }
    });
  }

  return {
    declared,
    constrained,
    stringTyped,
    prismaEnums: parsePrismaEnums(serviceDir),
    hasDtos: files.some((f) => /\.dto\.ts$/.test(f)),
  };
}

/**
 * The allowed set for one parameter on one path, or null if unconstrained.
 * Precision order: the DTO's own `@IsIn`/`@IsEnum`, then the Prisma enum named
 * after the path's resource, then — only when neither exists — the union of the
 * service's enums in that family. The union is deliberately last: it is loose
 * enough to miss a plausible-looking wrong value, so it is a backstop, not the
 * mechanism.
 */
function allowedValues(catalog, key, path) {
  const explicit = catalog.constrained.get(key);
  if (explicit) return { values: explicit, source: 'DTO constraint' };

  const suffix = PRISMA_ENUM_FAMILIES[key];
  if (!suffix || !catalog.stringTyped.has(key)) return null;

  const specific = catalog.prismaEnums.get(resourceEnumName(path, suffix));
  if (specific) return { values: specific, source: `${resourceEnumName(path, suffix)} (Prisma)` };

  const union = new Set();
  for (const [enumName, values] of catalog.prismaEnums) {
    if (enumName.endsWith(suffix)) for (const v of values) union.add(v);
  }
  return union.size > 0 ? { values: union, source: `any *${suffix} enum in the service` } : null;
}

const catalogs = new Map();
for (const dir of upstreamDirs.values()) {
  if (!catalogs.has(dir)) catalogs.set(dir, buildServiceCatalog(dir));
}

// ── 3. Raw-path call sites in the frontends ──────────────────────────────
const APP_FILES = [];
for (const app of readdirSync(join(REPO_ROOT, 'apps'))) {
  const srcDir = join(REPO_ROOT, 'apps', app, 'src');
  if (!existsSync(srcDir)) continue;
  for (const file of walk(srcDir)) {
    if (!/\.spec\.tsx?$/.test(file)) APP_FILES.push(file);
  }
}

/**
 * Local helpers that take a request path and forward it — `loadList(path, …)`
 * in the portal's dashboard loaders, `getData(url, …)` in the marketing site's.
 * Discovered rather than listed: a function whose first parameter is a path or
 * url and whose file reaches a backend is, for this script's purposes, one of
 * the escape hatches. Listing them by hand is how `authz-coverage.spec.ts` went
 * stale (doc 30 finding 7) — the sweep silently stopped covering new
 * controllers because nobody remembered to append to an array.
 */
function discoverPathHelpers() {
  const names = new Set();
  for (const file of APP_FILES) {
    const text = readFileSync(file, 'utf8');
    if (!/sdk\.client\.|gatewayJson\(|fetch\(/.test(text)) continue;
    const param = String.raw`(?:path|url)`;
    for (const m of text.matchAll(new RegExp(String.raw`function\s+(\w+)\s*(?:<[^>]*>)?\s*\(\s*(?:\r?\n\s*)?${param}:\s*string`, 'g'))) {
      names.add(m[1]);
    }
    for (const m of text.matchAll(new RegExp(String.raw`(?:const|let)\s+(\w+)\s*=\s*(?:async\s*)?\(\s*(?:\r?\n\s*)?${param}:\s*string`, 'g'))) {
      names.add(m[1]);
    }
  }
  return names;
}

/**
 * Reduce a call-site literal to a path relative to `/api/v1`, or null when it
 * is not a backend call at all.
 *
 * Three shapes reach a service, and all three appear in this repo:
 *   `/projects?…`                              gateway-relative (SDK)
 *   `/api/notifications?…`                     this app's own BFF proxy
 *   `${serverConfig.billingUrl}/api/v1/…?…`    marketing, straight to a service
 *
 * The third is why this exists: the marketing site bypasses the gateway
 * entirely, so its query strings were invisible to every check until now.
 */
function toGatewayPath(literal) {
  const apiV1 = literal.indexOf('/api/v1/');
  if (apiV1 >= 0) return literal.slice(apiV1 + '/api/v1'.length);
  if (literal.startsWith('/api/')) return literal.slice('/api'.length);
  if (literal.startsWith('/')) return literal;
  return null;
}

const PATH_HELPERS = discoverPathHelpers();

/**
 * The untyped escape hatches. Everything else reaching the gateway does so via
 * a typed SDK method, where `tsc` is already the gate. Navigation (`href=`,
 * `router.push`, `new URL`) never matches these, which is what keeps page links
 * like `/employees?view=table` out of the results — they are portal routes that
 * merely share a name with a gateway prefix.
 */
const ANCHORS = [
  String.raw`sdk\.client\s*\.\s*(?:get|post|patch|put|del|delete)`,
  String.raw`\bapi\s*\.\s*(?:get|post|patch|put|del|delete)`,
  String.raw`\bgatewayJson`,
  String.raw`\bforwardRequest`,
  String.raw`\bfetch`,
  ...[...PATH_HELPERS].map((n) => String.raw`\b${n}`),
];
const ANCHOR_RE = new RegExp(`(?:${ANCHORS.join('|')})`, 'g');

/**
 * Call sites whose target genuinely accepts the parameter, where the mapping
 * this script uses cannot see it. Each needs a reason — an empty allow-list is
 * the goal, and an unexplained entry is how a gate rots.
 */
const ALLOW = [];

const findings = [];
let checkedPairs = 0;
let skippedDynamic = 0;
const callSites = [];

/**
 * From the end of an anchor, the path literal is the first quoted string that
 * follows — across whitespace, an optional generic argument and the open paren.
 * Scanning forward beats one large regex here: `api\n  .get<{ items: T[] }>(…)`
 * spans lines and carries braces, and a regex that tolerates both is unreadable
 * and easy to get subtly wrong.
 */
function literalAfter(text, from) {
  const window = text.slice(from, from + 600);
  let i = 0;
  const skipSpace = () => {
    while (i < window.length && /\s/.test(window[i])) i += 1;
  };

  skipSpace();
  // An optional generic argument. It routinely contains braces and brackets
  // (`api.get<{ items?: Notification[] } | Notification[]>(…)`), so it has to be
  // consumed by matching angle brackets rather than rejected on sight — an
  // earlier version tested the span for `}` and silently skipped every typed
  // call, which is most of them.
  if (window[i] === '<') {
    let depth = 0;
    while (i < window.length) {
      if (window[i] === '<') depth += 1;
      else if (window[i] === '>') {
        depth -= 1;
        if (depth === 0) { i += 1; break; }
      } else if (window[i] === ';') return null;
      i += 1;
    }
    skipSpace();
  }

  if (window[i] !== '(') return null;
  i += 1;
  skipSpace();

  // Allow earlier positional arguments — `forwardRequest(req, '/path')` — but
  // only simple identifiers, so this cannot wander into a nested call.
  const argPrefix = /^[\w.$]+\s*,\s*/.exec(window.slice(i));
  if (argPrefix) i += argPrefix[0].length;

  const quote = window[i];
  if (!/['"`]/.test(quote)) return null;
  const rest = window.slice(i + 1);
  const end = rest.indexOf(quote);
  if (end < 0) return null;
  return rest.slice(0, end);
}

const lineOf = (text, index) => text.slice(0, index).split(/\r?\n/).length;

for (const file of APP_FILES) {
  const text = readFileSync(file, 'utf8');
  ANCHOR_RE.lastIndex = 0;
  let m;
  while ((m = ANCHOR_RE.exec(text))) {
    const literal = literalAfter(text, m.index + m[0].length);
    if (!literal || !literal.includes('?')) continue;
    const path = toGatewayPath(literal);
    if (!path) continue;
    const service = serviceForPath(path);
    const line = lineOf(text, m.index);
    callSites.push({ file: rel(file), line, path, service });
    if (!service) continue;
    const catalog = catalogs.get(service);
    if (!catalog || !catalog.hasDtos) continue;

    const queryString = path.slice(path.indexOf('?') + 1);
    for (const pair of queryString.split('&')) {
      const eq = pair.indexOf('=');
      if (eq < 0) continue;
      const key = pair.slice(0, eq);
      const value = pair.slice(eq + 1);
      if (!/^[a-zA-Z_$][\w$]*$/.test(key)) continue;
      if (ALLOW.some((a) => a.file === rel(file) && a.key === key)) continue;

      if (!UNIVERSAL_PARAMS.has(key) && !catalog.declared.has(key)) {
        findings.push({
          file: rel(file), line, path, service, key,
          kind: 'undeclared',
          detail: `no DTO in ${service} declares "${key}" — forbidNonWhitelisted rejects the request with HTTP 422`,
        });
        continue;
      }

      // A `${...}` value is only knowable at runtime.
      if (/[$`{]/.test(value)) { skippedDynamic += 1; continue; }
      const allowed = allowedValues(catalog, key, path);
      if (!allowed) continue;
      checkedPairs += 1;
      if (!allowed.values.has(NORMALIZE(decodeURIComponent(value)))) {
        findings.push({
          file: rel(file), line, path, service, key,
          kind: 'value',
          detail:
            `"${value}" is not accepted for "${key}" — ${allowed.source} allows ` +
            `${[...allowed.values].sort().join(', ')}`,
        });
      }
    }
  }
}

// ── 4. Report ────────────────────────────────────────────────────────────
const resolved = callSites.filter((c) => c.service).length;
console.log(`Gateway prefixes parsed: ${ROUTES.length}  ·  services catalogued: ${catalogs.size}`);
console.log(`Path-forwarding helpers discovered: ${[...PATH_HELPERS].join(', ') || '(none)'}`);
console.log(`Raw-path call sites with a literal query string: ${callSites.length} (${resolved} resolved to a service)`);
console.log(`Value pairs checked against a declared constraint: ${checkedPairs}  ·  dynamic values skipped: ${skippedDynamic}\n`);

if (findings.length > 0) {
  console.error(`check-query-values: FAIL — ${findings.length} request(s) their service will reject:\n`);
  for (const f of findings) {
    console.error(`  ${f.file}:${f.line}`);
    console.error(`      ${f.path}`);
    console.error(`      ${f.kind === 'undeclared' ? 'undeclared key' : 'disallowed value'}: ${f.detail}`);
  }
  console.error(
    '\nThese fail at runtime only — they typecheck and lint. If the parameter is genuinely\n' +
      'supported, declare it on the service DTO; if this script cannot see that, add the call\n' +
      'site to ALLOW with a reason.',
  );
  process.exit(1);
}

console.log('check-query-values: OK — every literal query parameter is one its service declares and accepts.');
