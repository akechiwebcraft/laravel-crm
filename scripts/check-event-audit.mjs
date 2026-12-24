#!/usr/bin/env node
/**
 * check:event-audit — every published domain event must reach the audit trail.
 *
 * ── Why this gate exists ─────────────────────────────────────────────────
 *
 * Working rule #5 is "every mutation emits a contract event → audit +
 * notification". The services complied; the consumer did not. `mapEventToRecord`
 * was a hand-written switch covering **35 of 157 published events**, whose
 * `default` returned `{ type: 'none' }` — so 122 events, including `InvoicePaid`,
 * `LeadDeleted`, `ApiKeyRevoked`, `TenantSuspended` and every authorization
 * decision, were accepted by audit-service and silently discarded.
 *
 * Nothing writes to `POST audit/logs`, so the mapper is the only path into the
 * audit log. An event it does not name is an action with no record anywhere —
 * and neither end reports a problem, which is why this went unnoticed.
 *
 * The failure mode was silence, so the fix has to be something that speaks up.
 * This fails the build when a service publishes an event that appears in neither
 * `EVENT_AUDIT_MAP` nor `NON_AUDITABLE`.
 *
 * It also checks the reverse: a mapping for an event nobody publishes is dead
 * weight that makes the map look more complete than it is.
 */
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const SERVICES = path.join(ROOT, 'services');
const MAP_FILE = path.join(
  SERVICES,
  'audit-service/src/modules/audit/event-audit-map.ts',
);
const MAPPER_FILE = path.join(
  SERVICES,
  'audit-service/src/modules/audit/event-mapper.ts',
);

const fail = (msg) => {
  console.error(`\ncheck-event-audit: FAIL — ${msg}`);
  process.exit(1);
};

/** Raw-string publishes whose value is in no catalog entry. */
const uncatalogued = [];

/**
 * Reverse index of the contract catalog: wire value -> constant name, so a
 * `publish('workflow.definition.created')` written as a raw string resolves to
 * the same event as `publish(EventName.WorkflowDefinitionCreated)`.
 */
function catalogByValue() {
  const src = fs.readFileSync(
    path.join(ROOT, 'packages/contracts/src/events/event-names.ts'),
    'utf8',
  );
  const byValue = new Map();
  for (const m of src.matchAll(/^\s*([A-Za-z0-9_]+)\s*:\s*'([^']+)'/gm)) {
    byValue.set(m[2], m[1]);
  }
  return byValue;
}

/**
 * Every `publish(...)` call site, with the service that raises it.
 *
 * Both forms are collected. The first version of this gate matched only
 * `publish(EventName.X` and reported "all 159 published events reach the audit
 * trail" while **six** more were published as raw string literals from
 * workflow- and reporting-service — events that were not in the contract
 * catalog at all, and so were invisible to both `tsc` and to this check. A gate
 * that only sees the disciplined form audits the code that was never going to
 * be the problem.
 *
 * The *method name* was the second version of the same mistake. Doc 29's six
 * HRMS services (leave, attendance, performance, recruitment, workplace, and
 * now payroll) gave their `EventPublisher` an `emit()` method rather than
 * `publish()`. They raise **34 domain events between them and not one matched
 * this regex**, so the gate went on reporting full coverage while every leave
 * approval, offer, goal, expense and asset assignment arrived at audit-service
 * unmapped — recorded by the generic fallback with `entityId: null`, which is
 * a row in the log that no Record History tab can attribute to the record it
 * happened to. Matching the verb rather than the intent is how a gate ends up
 * grading only the code that already behaves.
 *
 * Hence `(?:publish|emit)`. Verified safe: no service uses `EventEmitter`, and
 * no service has any other raw-string `.emit(...)` call site.
 */
function collectPublished() {
  const published = new Map();
  const byValue = catalogByValue();
  const add = (name, service) => {
    if (!published.has(name)) published.set(name, new Set());
    published.get(name).add(service);
  };

  const walk = (dir, service) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (entry.name === 'node_modules' || entry.name === 'dist') continue;
      const p = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(p, service);
        continue;
      }
      if (!entry.name.endsWith('.ts') || entry.name.includes('.spec.')) continue;
      const src = fs.readFileSync(p, 'utf8');
      for (const m of src.matchAll(/\b(?:publish|emit)\s*\(\s*EventName\.([A-Za-z0-9_]+)/g)) {
        add(m[1], service);
      }
      for (const m of src.matchAll(/\b(?:publish|emit)\s*\(\s*'([a-z][a-z0-9._-]+)'/g)) {
        const known = byValue.get(m[1]);
        if (known) {
          add(known, service);
        } else {
          // Not in the catalog, so nothing types it and no consumer can match
          // it by constant. Surface it rather than skip it.
          uncatalogued.push({ value: m[1], service, file: path.relative(ROOT, p) });
        }
      }
    }
  };
  for (const s of fs.readdirSync(SERVICES, { withFileTypes: true })) {
    if (!s.isDirectory()) continue;
    const src = path.join(SERVICES, s.name, 'src');
    if (fs.existsSync(src)) walk(src, s.name);
  }
  return published;
}

/**
 * Events the shared authz guard emits from inside every service. They are not
 * `publish(...)` calls — the emitter POSTs straight to audit-service — so the
 * scan above cannot see them, and they are the single most important thing in
 * the trail. Named explicitly so they can never be dropped again.
 */
function collectAuthzEmitted() {
  const emitter = path.join(ROOT, 'packages/authz/src/audit.emitter.ts');
  if (!fs.existsSync(emitter)) return [];
  const src = fs.readFileSync(emitter, 'utf8');
  return [...src.matchAll(/EventName\.([A-Za-z0-9_]+)/g)].map((m) => m[1]);
}

if (!fs.existsSync(MAP_FILE)) fail(`${path.relative(ROOT, MAP_FILE)} not found`);
const mapSrc = fs.readFileSync(MAP_FILE, 'utf8');

const mapBody = mapSrc.slice(mapSrc.indexOf('EVENT_AUDIT_MAP'));
const mapped = new Set(
  [...mapBody.matchAll(/\[EventName\.([A-Za-z0-9_]+)\]\s*:/g)].map((m) => m[1]),
);
const nonAuditableBody = mapSrc.slice(
  mapSrc.indexOf('NON_AUDITABLE'),
  mapSrc.indexOf('EVENT_AUDIT_MAP'),
);
const nonAuditable = new Set(
  [...nonAuditableBody.matchAll(/EventName\.([A-Za-z0-9_]+)/g)].map((m) => m[1]),
);

/** Events handled by an explicit `case` in the mapper still count as covered. */
const cased = new Set(
  [...fs.readFileSync(MAPPER_FILE, 'utf8').matchAll(/case EventName\.([A-Za-z0-9_]+)/g)].map(
    (m) => m[1],
  ),
);

const published = collectPublished();
for (const name of collectAuthzEmitted()) {
  if (!published.has(name)) published.set(name, new Set(['@rocketcrm/authz']));
}

const covered = (n) => mapped.has(n) || nonAuditable.has(n) || cased.has(n);

const unmapped = [...published.keys()].filter((n) => !covered(n)).sort();
const dead = [...mapped].filter((n) => !published.has(n)).sort();

console.log(`Published events            : ${published.size}`);
console.log(`  explicit mapper cases     : ${cased.size}`);
console.log(`  declarative map entries   : ${mapped.size}`);
console.log(`  deliberately non-auditable: ${nonAuditable.size}`);

if (uncatalogued.length) {
  console.error('\nPublished as a raw string with no entry in @rocketcrm/contracts:');
  for (const u of uncatalogued) {
    console.error(`  ${u.value.padEnd(38)} ${u.service}  (${u.file})`);
  }
  fail(
    `${uncatalogued.length} event(s) published outside the contract catalog. ` +
      'Add each to EventName and publish it as EventName.X — an uncatalogued event ' +
      'is untyped, unmappable by consumers, and invisible to this gate.',
  );
}

if (unmapped.length) {
  console.error('\nPublished but unaudited — these actions would leave no record:');
  for (const n of unmapped) {
    console.error(`  ${n.padEnd(34)} published by ${[...published.get(n)].sort().join(', ')}`);
  }
  fail(
    `${unmapped.length} published event(s) reach no audit record. ` +
      'Add each to EVENT_AUDIT_MAP, or to NON_AUDITABLE with a reason.',
  );
}

if (dead.length) {
  console.error('\nMapped but never published — the map overstates its coverage:');
  for (const n of dead) console.error(`  ${n}`);
  fail(`${dead.length} mapping(s) for events nothing publishes.`);
}

console.log(
  `\ncheck-event-audit: OK — all ${published.size} published events reach the audit trail.`,
);
