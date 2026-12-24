#!/usr/bin/env node
/**
 * check-dead-models — every Prisma model must have something that can create a
 * row in it.
 *
 * ── Why this is a separate gate from check-field-writers ─────────────────
 *
 * `check-field-writers` catches a *field* that is read with no writer. It is
 * blind by construction to a *model* that nobody reads either, because it only
 * ever examines fields that appear in a read. That blind spot has now produced
 * findings three times:
 *
 *  - `search_documents` (P0-55): queried by SearchService, pointed at by a
 *    search page and a Cmd-K palette in four frontends, and written by nothing
 *    except the demo seed. Global search reported success and could not return
 *    a record any user had created.
 *  - `search_synonyms`, `search_entity_types`, `search_index_status`,
 *    `search_settings` — an admin Search Configuration page sat on all four,
 *    and no code path wrote or applied any of them.
 *  - `assistant_settings`, `assistant_prompts` — same shape, AI Configuration.
 *
 * In each case the model was declared, migrated, shipped, and inert. Nothing
 * failed; a table simply stayed empty forever while a UI implied otherwise.
 * That is the most expensive kind of defect here because it looks finished.
 *
 * ── What counts as a writer ──────────────────────────────────────────────
 *
 * A Prisma write call naming the model's delegate (`prisma.searchDocument
 * .create/.createMany/.upsert`), a nested `create:`/`connectOrCreate:` inside
 * another model's write, or a raw `INSERT INTO "<table>"`. Seeds count only
 * when the model is ALSO written by service code — a model whose only writer
 * is `prisma/seed.ts` is exactly the search_documents defect, so counting the
 * seed would have let that one through.
 *
 * ── What this does not prove, stated plainly ─────────────────────────────
 *
 * **This gate would not have caught P0-55.** `search_documents` was written by
 * search-service's own seed, so it lands in the seed-only bucket below, which
 * reports but does not fail. Verified by deleting the real writer and watching
 * the gate stay green. That is a deliberate boundary, not an oversight — see
 * the note printed with the seed-only list — but nobody should read this
 * gate's OK as "the search_documents defect cannot recur".
 *
 * It also does not prove the writer is reachable from an API, or that anything
 * reads the rows. It proves only that a row can come into existence from
 * non-seed code. That is a floor, and the three findings above were below it.
 *
 * The seed-only half is where the remaining risk lives, and it is larger than
 * it looks: these seeds write for a single demo tenant id, so a seed-only
 * table is empty for every real tenant. Whether that is a defect depends on
 * whether the reader degrades — task-service's `firstOpenStatus` falls back to
 * `backlog` and is fine; a reader with no fallback would render an empty board
 * and call it success.
 */
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const SERVICES = path.join(ROOT, 'services');

/**
 * Models with no first-party writer, each with the reason it is legitimate.
 * An unexplained entry is how a real finding gets silenced, so the reason is
 * required and printed in the report.
 */
const ALLOWED = new Map([
  ['PrismaMigration', 'written by the Prisma CLI, not application code'],

  // ── Schema that landed ahead of its feature ────────────────────────────
  //
  // Each of these is inert: nothing writes it and nothing reads it, so no
  // surface is currently lying about it — unlike `review_forms`, which was
  // read by a shipped module that could therefore never work. They are listed
  // rather than deleted because each names a decided-on feature whose table
  // shape was reviewed at the time, and re-deriving it later is wasted work.
  //
  // The rule this enforces: the list may shrink, never grow. A NEW model with
  // no writer fails, which is the case that has actually bitten.
  ['WebhookSubscription', 'webhook delivery (blueprint I5) — endpoints/deliveries exist, subscriptions await the dispatcher'],
  ['RosterEntry', 'shift rostering — attendance ships check-in/out and regularization, not published rosters'],
  ['PermissionSet', 'role templates (blueprint §5.6) — doc 06 shipped overrides/delegations/access-requests, not sets'],
  ['PermissionSetItem', 'child of PermissionSet, same deferral'],
  ['PaymentMethodRecord', 'payment gateway is explicitly deferred — no provider credentials exist to exercise it'],
  ['TaxRate', 'same deferral; tax needs a jurisdiction source AKechi CRM deliberately does not ship (see payroll)'],
  ['SlaPolicy', 'SLA timers (blueprint I2) — the workflow engine has no timer step yet'],
  ['HelpTicketWatcher', 'ticket watching — replies notify assignee + reporter today; watchers need a subscribe control'],
  ['HelpArticleFeedback', 'help-service ships a lightweight article store; the live KB is knowledge-base-service'],
  ['AssistantFeedback', 'thumbs up/down on an AI answer — no rating control exists in any assistant surface'],
  ['SearchDocumentTag', 'superseded by SearchDocument.keywords, which the indexers populate and search matches'],
  ['SearchSetting', 'superseded by the typed SearchEntityType/SearchSynonym config the admin page now writes'],
]);

/** `model X { … }` → { name, table, body } for one schema file. */
function models(schemaSrc) {
  const found = [];
  const re = /^model\s+(\w+)\s*\{([\s\S]*?)^\}/gm;
  let m;
  while ((m = re.exec(schemaSrc))) {
    const [, name, body] = m;
    const mapped = /@@map\("([^"]+)"\)/.exec(body);
    found.push({ name, table: mapped?.[1] ?? name, body });
  }
  return found;
}

/** The Prisma delegate name for a model: `SearchDocument` → `searchDocument`. */
function delegate(model) {
  return model.charAt(0).toLowerCase() + model.slice(1);
}

function walk(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (['node_modules', 'dist', 'generated', 'prisma-client'].includes(entry.name)) continue;
      walk(full, out);
    } else if (entry.name.endsWith('.ts')) {
      out.push(full);
    }
  }
  return out;
}

const WRITE_METHODS = ['create', 'createMany', 'createManyAndReturn', 'upsert'];

/**
 * Does `src` contain a write to this model?
 *
 * Nested writes are matched by the relation-field name rather than the model
 * name, because that is what appears in the source: `activity: { create: … }`
 * writes a `HelpTicketActivity`. So the caller passes every relation field
 * that points at the model.
 */
function hasWriter(src, model, table, relationNames) {
  const d = delegate(model);
  for (const method of WRITE_METHODS) {
    // `prisma.searchDocument.create(`, `this.prisma.searchDocument.upsert(`,
    // and `tx.searchDocument.createMany(` all end the same way.
    if (new RegExp(`\\b${d}\\s*\\.\\s*${method}\\s*\\(`).test(src)) return true;
  }
  // Nested write through a relation: `entries: { create: … }`.
  for (const relation of relationNames) {
    if (new RegExp(`\\b${relation}\\s*:\\s*\\{\\s*(?:create|connectOrCreate|createMany)\\b`).test(src)) return true;
  }
  // Dynamic delegate: reporting-service routes four read models through one
  // `versionedUpsert(delegate, …)` doing `this.prisma[delegate].upsert(…)`,
  // so the model name only ever appears as a string literal. Requiring the
  // dynamic-access form too keeps this from matching any incidental string.
  if (/prisma\s*\[/.test(src) && new RegExp(`['"\`]${d}['"\`]`).test(src)) return true;
  // Raw SQL.
  if (new RegExp(`INSERT\\s+INTO\\s+"?${table}"?`, 'i').test(src)) return true;
  return false;
}

/**
 * Relation fields on other models that point at `model`.
 *
 * A nested `create:` is written under the *relation field's* name, so without
 * this every child model written only through its parent would look dead.
 */
function relationsTo(allModels, model) {
  const names = new Set();
  for (const other of allModels) {
    for (const line of other.body.split('\n')) {
      const m = /^\s*(\w+)\s+(\w+)(\[\])?\s*(\?)?/.exec(line);
      if (m && m[2] === model) names.add(m[1]);
    }
  }
  return names;
}

const dead = [];
const allowedSeen = [];
let modelCount = 0;
let serviceCount = 0;

for (const entry of fs.readdirSync(SERVICES, { withFileTypes: true })) {
  if (!entry.isDirectory()) continue;
  const schemaPath = path.join(SERVICES, entry.name, 'prisma', 'schema.prisma');
  if (!fs.existsSync(schemaPath)) continue;
  serviceCount += 1;

  const schema = fs.readFileSync(schemaPath, 'utf8');
  const declared = models(schema);
  const sources = walk(path.join(SERVICES, entry.name, 'src')).map((f) => fs.readFileSync(f, 'utf8'));
  // The seed is read separately: it is evidence a model is *reachable*, but
  // never evidence it is *used*, so it only downgrades the diagnosis.
  const seedPath = path.join(SERVICES, entry.name, 'prisma', 'seed.ts');
  const seed = fs.existsSync(seedPath) ? fs.readFileSync(seedPath, 'utf8') : '';

  for (const { name, table } of declared) {
    modelCount += 1;
    if (ALLOWED.has(name)) {
      allowedSeen.push({ service: entry.name, model: name, reason: ALLOWED.get(name) });
      continue;
    }
    const relations = relationsTo(declared, name);
    if (sources.some((src) => hasWriter(src, name, table, relations))) continue;

    dead.push({
      service: entry.name,
      model: name,
      table,
      seedOnly: seed ? hasWriter(seed, name, table, relations) : false,
    });
  }
}

const seedOnly = dead.filter((d) => d.seedOnly);
const noWriter = dead.filter((d) => !d.seedOnly);

console.log(`Services scanned         : ${serviceCount}`);
console.log(`Models declared          : ${modelCount}`);
console.log(`Models with a writer     : ${modelCount - dead.length - allowedSeen.length}`);
if (allowedSeen.length) {
  console.log(`Allowed without a writer : ${allowedSeen.map((a) => `${a.model} (${a.reason})`).join(', ')}`);
}

if (seedOnly.length) {
  console.log(`\nWRITTEN ONLY BY A SEED — ${seedOnly.length} model(s), reported but NOT enforced:`);
  for (const d of seedOnly) {
    console.log(`  ${d.model.padEnd(30)} ${d.service}  (${d.table})`);
  }
  console.log(
    '\n  This list is an UN-TRIAGED BACKLOG, not a clean bill of health. Some are legitimate\n' +
      '  shipped catalogs a tenant is not meant to extend (status columns, pipeline stages,\n' +
      '  skill categories). Others are the `review_forms` defect wearing a seed: a module whose\n' +
      '  records a real tenant can never create, whose UI therefore shows the demo tenant\n' +
      '  something and everyone else nothing.\n\n' +
      '  Telling those apart needs judgement about what each module promises, which a static\n' +
      '  check cannot supply — and failing on all of them would produce a suppression list\n' +
      '  nobody reads, which is how a gate stops meaning anything. So this half informs; the\n' +
      '  half below enforces.',
  );
}

if (noWriter.length) {
  console.log('\nNO WRITER ANYWHERE — these tables cannot hold a row from any code path:');
  for (const d of noWriter) {
    console.log(`  ${d.model.padEnd(30)} ${d.service}  (${d.table})`);
  }
  console.log(
    `\ncheck-dead-models: FAIL — ${noWriter.length} model(s) nothing can write. Wire a writer, delete ` +
      'the model, or add it to ALLOWED with the reason it is legitimately inert. A table that cannot ' +
      'hold a row is a feature that reports success while doing nothing.',
  );
  process.exit(1);
}

console.log(
  `\ncheck-dead-models: OK — every declared model has a writer, or a recorded reason for having none.` +
    (seedOnly.length ? ` ${seedOnly.length} seed-only model(s) reported above are not enforced.` : ''),
);
