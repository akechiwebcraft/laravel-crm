#!/usr/bin/env node
/**
 * check:notification-templates — a requested template must actually exist.
 *
 * ── Why this gate exists ─────────────────────────────────────────────────
 *
 * notification-service resolves a template by the composite key
 * `(key, channel, locale)` and **throws NotFoundException when it misses** —
 * before the Notification row is created. So a template that was never seeded
 * is not a degraded notification, it is no notification at all. And because
 * every caller requests one by publishing a fire-and-forget `NotificationRequested`
 * event, the throw happens inside notification-service where the publisher
 * cannot see it: the publishing service records a successful operation.
 *
 * Four shipped features requested keys that were never seeded — async CSV export
 * completion, import completion (four services), the help-desk reply that the
 * blueprint specifically flagged as "dying into email", and scheduled report
 * delivery. Every one of those notifications failed on every send.
 *
 * The same class of gap hit `email-verification`, which the seed file records as
 * "referenced by identity-service's register() since it was first built, but
 * never seeded until doc 07". It was fixed by hand, and then recurred four
 * times, which is what a missing gate looks like.
 *
 * ── What is checked ──────────────────────────────────────────────────────
 *
 * 1. Every template key referenced in service code exists in the seed.
 * 2. Where a `channel:` literal sits in the same object literal as the
 *    template, the (key, channel) pair exists — a key seeded only for IN_APP
 *    fails identically when requested on EMAIL.
 *
 * Not checked: seeded templates nothing references. An unused template is inert,
 * and tenants may add their own; failing on it would punish a harmless state.
 */
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const SEED = path.join(ROOT, 'services/notification-service/prisma/seed.ts');

/** Joins a key and channel into one set entry. Explicit, so the separator
 *  cannot be mistaken for — or silently become — whitespace. */
const pairKey = (key, channel) => `${key}::${channel}`;

const fail = (msg) => {
  console.error(`\ncheck-notification-templates: FAIL — ${msg}`);
  process.exit(1);
};

if (!fs.existsSync(SEED)) fail('notification-service seed not found');

/** Seeded template keys, and their key/channel pairs. */
const seededKeys = new Set();
const seededPairs = new Set();
{
  const src = fs.readFileSync(SEED, 'utf8');
  // Each entry is `{ key: '…', channel: 'X' as const, … }`.
  for (const m of src.matchAll(/key:\s*'([^']+)'[\s\S]{0,120}?channel:\s*'([A-Z_]+)'/g)) {
    seededKeys.add(m[1]);
    seededPairs.add(pairKey(m[1], m[2]));
  }
}
if (seededKeys.size === 0) {
  fail('parsed zero templates from the seed — the parser is broken, not the code');
}

/**
 * Functions that take a template key as a parameter, so a key passed
 * positionally (`requestNotification(t, u, e, 'password-reset', …)`,
 * `scan(…, 'task.due-soon')`) is found too, not just object properties.
 */
function helperNames(files) {
  const names = new Set();
  for (const { src } of files) {
    for (const m of src.matchAll(
      /(?:async\s+)?(?:private\s+|public\s+)?([A-Za-z0-9_]+)\s*\(([^)]*)\)/g,
    )) {
      if (/\b(?:template|templateKey)\s*:\s*string/.test(m[2])) names.add(m[1]);
    }
  }
  return names;
}

/**
 * Is this `name(...)` the helper's own definition rather than a call to it?
 *
 * Two independent signals, either of which is conclusive:
 *  - a declaration keyword immediately before the name (`async`, `function`,
 *    an access modifier), or
 *  - typed parameters / parameter decorators inside the parens, which only
 *    appear in a signature — `foo: string`, `@Headers('x-tenant-id') t`.
 */
function isDeclaration(src, index, params) {
  const before = src.slice(Math.max(0, index - 40), index);
  if (/\b(?:async|function|private|public|protected|static|readonly|get|set)\s+$/.test(before)) return true;
  if (/@[A-Z][A-Za-z]*\s*\(/.test(params)) return true;
  if (/[A-Za-z0-9_?]\s*:\s*(?:string|number|boolean|Date|unknown|any)\b/.test(params)) return true;
  return false;
}

const files = [];
const walk = (dir, service) => {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name === 'dist') continue;
    const p = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walk(p, service);
      continue;
    }
    if (!entry.name.endsWith('.ts') || entry.name.includes('.spec.')) continue;
    files.push({ file: path.relative(ROOT, p), service, src: fs.readFileSync(p, 'utf8') });
  }
};
for (const s of fs.readdirSync(path.join(ROOT, 'services'), { withFileTypes: true })) {
  if (!s.isDirectory()) continue;
  const src = path.join(ROOT, 'services', s.name, 'src');
  if (fs.existsSync(src)) walk(src, s.name);
}

const helpers = helperNames(files);
const KEY_SHAPE = /^[a-z][a-z0-9]*(?:[.-][a-z0-9]+)+$/;
const CHANNEL_NEAR = /channel:\s*(?:NotificationChannel\.)?'?([A-Z_]+)'?/;

/** references: { key, channel|null, service, file } */
const references = [];
for (const { file, service, src } of files) {
  // (a) `template: '…'` / `templateKey: '…'`, with the channel from the same
  //     object literal when it is a literal.
  for (const m of src.matchAll(/(?:template|templateKey):\s*'([^']+)'/g)) {
    const before = src.slice(Math.max(0, m.index - 300), m.index);
    const after = src.slice(m.index, m.index + 300);
    const channel = CHANNEL_NEAR.exec(before)?.[1] ?? CHANNEL_NEAR.exec(after)?.[1] ?? null;
    references.push({ key: m[1], channel, service, file });
  }
  // (b) literals passed to a function that declares a template parameter.
  for (const name of helpers) {
    const re = new RegExp(`\\b${name}\\s*\\(([^;]{0,400}?)\\)`, 'gs');
    for (const call of src.matchAll(re)) {
      // A *declaration* of the helper matches this regex just as well as a
      // call to it, and its own parameter list is not a list of arguments.
      // Nest controllers made that concrete: `async upsertPrompt(@Headers(
      // 'x-tenant-id') …)` was read as passing the template key
      // "x-tenant-id", and the gate failed demanding a template nobody had
      // ever asked to send. A gate that invents work is worse than no gate,
      // because the fix it names is the wrong one.
      if (isDeclaration(src, call.index, call[1])) continue;
      for (const lit of call[1].matchAll(/'([^']+)'/g)) {
        if (KEY_SHAPE.test(lit[1]) && !lit[1].includes('/')) {
          references.push({ key: lit[1], channel: null, service, file });
        }
      }
    }
  }
}

const missingKey = [];
const missingPair = [];
for (const r of references) {
  if (!seededKeys.has(r.key)) {
    missingKey.push(r);
  } else if (r.channel && !seededPairs.has(pairKey(r.key, r.channel))) {
    missingPair.push(r);
  }
}

const distinct = new Set(references.map((r) => r.key));
console.log(
  `Seeded templates          : ${seededKeys.size} key(s), ${seededPairs.size} key/channel pair(s)`,
);
console.log(
  `Template references found : ${references.length} call site(s), ${distinct.size} distinct key(s)`,
);
console.log(`Helpers taking a template : ${[...helpers].join(', ') || '(none)'}`);

const dedupe = (rows) => {
  const seen = new Map();
  for (const r of rows) {
    const k = pairKey(r.key, r.channel ?? '');
    if (!seen.has(k)) seen.set(k, { ...r, files: new Set() });
    seen.get(k).files.add(r.file);
  }
  return [...seen.values()];
};

if (missingKey.length) {
  console.error('\nRequested but never seeded — every send throws NotFoundException:');
  for (const r of dedupe(missingKey)) {
    const where = [...r.files].join(', ');
    console.error(`  ${r.key.padEnd(30)} ${r.channel ?? '(channel not literal)'}  ${where}`);
  }
}
if (missingPair.length) {
  console.error('\nSeeded, but not for the channel requested — also throws:');
  for (const r of dedupe(missingPair)) {
    console.error(`  ${r.key.padEnd(30)} wants ${r.channel}  ${[...r.files].join(', ')}`);
  }
}
if (missingKey.length || missingPair.length) {
  const count = dedupe(missingKey).length + dedupe(missingPair).length;
  fail(
    `${count} template(s) cannot be resolved at send time. ` +
      'Add them to services/notification-service/prisma/seed.ts.',
  );
}

console.log(
  '\ncheck-notification-templates: OK — every referenced template resolves for the channel it is requested on.',
);
