#!/usr/bin/env node
/**
 * CI gate — an entity that claims custom fields are wired must actually have
 * them.
 *
 * ── Why this exists ──────────────────────────────────────────────────────
 *
 * metadata-service's entity registry carries a `wired` flag that the admin
 * Field Manager reads to tell an author whether defining a field will do
 * anything. Nothing verified it. Doc 23 wired `leads`, doc 30 wired `tasks`,
 * and the other six sat at `wired: false` for two documents while the feature
 * read, from the outside, like a platform capability.
 *
 * The failure mode a stale flag produces is the worst kind: a tenant admin
 * defines a field, the UI accepts it, and the value is silently dropped on
 * every write because the owning service has no column for it.
 *
 * ── What "wired" is checked to mean ──────────────────────────────────────
 *
 * Three things, each of which alone would leave the feature broken:
 *   1. the owning service's schema declares a `customFields` JSONB column on
 *      some model, GIN-indexed (without the index, `cf.` filters table-scan);
 *   2. its code calls `validateCustomFields` — values reaching the database
 *      unchecked is the thing custom fields exist to prevent;
 *   3. its code calls `mergeCustomFields` — without it a PATCH naming one key
 *      clears every other, which is data loss that looks like a no-op.
 *
 * The reverse direction is checked too: a service that has all three but is
 * registered `wired: false` is under-claiming, which sends authors away from a
 * feature that works.
 */
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
// The catalog moved out of `prisma/seed.ts` and into the service, which now
// reconciles it at startup. It had been a third copy of the same list — the
// baseline migration, the seed and the service code — and the `wired` flags
// only ever got corrected in the seed, which no deployment runs.
const REGISTRY = 'services/metadata-service/src/modules/fields/entity-registry.ts';

const fail = (msg) => {
  console.error(`\ncheck-custom-fields: FAIL — ${msg}`);
  process.exit(1);
};

/** Parse ENTITY_REGISTRY out of metadata-service's source. */
function registry() {
  const src = fs.readFileSync(path.join(ROOT, REGISTRY), 'utf8');
  const rows = [];
  for (const m of src.matchAll(
    /\{\s*key:\s*'([a-z_]+)',\s*label:\s*'[^']*',\s*service:\s*'([a-z-]+)',\s*wired:\s*(true|false)/g,
  )) {
    rows.push({ key: m[1], service: m[2], wired: m[3] === 'true' });
  }
  // A parser that silently reads zero rows would report "OK — every entity
  // agrees" while checking nothing, which is the failure mode this whole gate
  // exists to prevent.
  if (rows.length === 0) {
    fail(`parsed zero entities from ${REGISTRY} — the parser is broken, not the code`);
  }
  return rows;
}

/** Read every .ts file under a service's src/, concatenated. */
function serviceSource(service) {
  const dir = path.join(ROOT, 'services', service, 'src');
  if (!fs.existsSync(dir)) return null;
  let out = '';
  const walk = (d) => {
    for (const entry of fs.readdirSync(d, { withFileTypes: true })) {
      const full = path.join(d, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.name.endsWith('.ts') && !entry.name.endsWith('.spec.ts')) {
        out += fs.readFileSync(full, 'utf8');
      }
    }
  };
  walk(dir);
  return out;
}

function schemaOf(service) {
  const file = path.join(ROOT, 'services', service, 'prisma', 'schema.prisma');
  return fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : null;
}

const entities = registry();
if (entities.length === 0) {
  fail(`parsed zero entities from ${SEED} — the parser is broken, not the code`);
}

const problems = [];
const byService = new Map();
for (const e of entities) {
  if (!byService.has(e.service)) byService.set(e.service, []);
  byService.get(e.service).push(e);
}

for (const [service, list] of byService) {
  const schema = schemaOf(service);
  const src = serviceSource(service);
  if (schema === null || src === null) {
    problems.push(`${service}: registered by ${list.map((e) => e.key).join(', ')} but the service does not exist`);
    continue;
  }

  const hasColumn = /customFields\s+Json\s+@default\("\{\}"\)\s+@map\("custom_fields"\)/.test(schema);
  const hasGin = /@@index\(\[customFields\(ops: JsonbPathOps\)\], type: Gin\)/.test(schema);
  const validates = /validateCustomFields\(/.test(src);
  const merges = /mergeCustomFields\(/.test(src);
  const wiredHere = hasColumn && hasGin && validates && merges;

  for (const e of list) {
    if (e.wired && !wiredHere) {
      const missing = [
        !hasColumn && 'no customFields JSONB column',
        !hasGin && 'no GIN index (cf. filters would table-scan)',
        !validates && 'never calls validateCustomFields (values would land unchecked)',
        !merges && 'never calls mergeCustomFields (a PATCH would clear other keys)',
      ].filter(Boolean);
      problems.push(`${e.key} (${service}) claims wired: ${missing.join('; ')}`);
    }
    if (!e.wired && wiredHere) {
      problems.push(
        `${e.key} (${service}) is registered wired: false but ${service} has the column, index, validation and merge — ` +
          'under-claiming sends authors away from a feature that works',
      );
    }
  }
}

console.log(`Registered entities   : ${entities.length}`);
console.log(`Owning services       : ${byService.size}`);
console.log(`Claimed wired         : ${entities.filter((e) => e.wired).length}`);

if (problems.length) {
  console.error('\nEntities whose `wired` flag does not match their service:');
  for (const p of problems) console.error(`  ${p}`);
  fail(`${problems.length} entity/entities disagree with their owning service.`);
}

console.log(
  `\ncheck-custom-fields: OK — every entity's \`wired\` flag matches its owning service's schema and code.`,
);
