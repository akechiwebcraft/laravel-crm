/**
 * Doc 30 — one-shot, idempotent client backfill: matches each project's
 * legacy free-text `client` column against crm-service's `Company` rows
 * (same tenant) and sets `clientId`/`clientName`. Cross-database by
 * necessity (database-per-service — projects live in `project`, companies in
 * `crm`), so this cannot be a plain SQL migration.
 *
 * Matching rule (doc 30 §Functional Requirements, client backfill matcher):
 *   1. Exact name match (case-sensitive) — the common case.
 *   2. Else case-insensitive match.
 *   3. Ambiguous (>1 company matches) or no match at all — left unmatched
 *      and listed in the report. Never fuzzy-matched, never guessed.
 *
 * Idempotent: only touches projects with clientId still null and a non-empty
 * `client` text; running it twice is a no-op on the second pass (all real
 * candidates already resolved on the first).
 *
 * Run with: node scripts/backfill-project-clients.mjs [--dry-run]
 */
import { pathToFileURL } from 'node:url';

const ROOT = process.cwd();
const DRY_RUN = process.argv.includes('--dry-run');

async function loadClient(dir, urlEnv, url) {
  process.chdir(dir);
  process.env[urlEnv] = url;
  const { PrismaClient } = await import(pathToFileURL(`${dir}/generated/prisma/index.js`).href);
  return new PrismaClient();
}

const project = await loadClient(
  `${ROOT}/services/project-service`,
  'PROJECT_DATABASE_URL',
  'postgresql://rocketcrm:rocketcrm@localhost:5432/project',
);
const crm = await loadClient(
  `${ROOT}/services/crm-service`,
  'CRM_DATABASE_URL',
  'postgresql://rocketcrm:rocketcrm@localhost:5432/crm',
);

const report = { matchedExact: 0, matchedCaseInsensitive: 0, ambiguous: [], unmatched: [], total: 0 };

try {
  const candidates = await project.project.findMany({
    where: { clientId: null, client: { not: null }, deletedAt: null },
    select: { id: true, tenantId: true, name: true, client: true },
  });
  report.total = candidates.length;
  console.log(`Found ${candidates.length} project(s) with a free-text client and no clientId.`);

  for (const p of candidates) {
    const name = (p.client ?? '').trim();
    if (!name) continue;

    const exact = await crm.company.findMany({
      where: { tenantId: p.tenantId, name, deletedAt: null },
      select: { id: true, name: true },
    });
    let match;
    let kind;
    if (exact.length === 1) {
      match = exact[0];
      kind = 'exact';
    } else if (exact.length > 1) {
      report.ambiguous.push({ projectId: p.id, projectName: p.name, client: name, candidates: exact.map((c) => c.id) });
      continue;
    } else {
      const ci = await crm.company.findMany({
        where: { tenantId: p.tenantId, name: { equals: name, mode: 'insensitive' }, deletedAt: null },
        select: { id: true, name: true },
      });
      if (ci.length === 1) {
        match = ci[0];
        kind = 'case-insensitive';
      } else if (ci.length > 1) {
        report.ambiguous.push({ projectId: p.id, projectName: p.name, client: name, candidates: ci.map((c) => c.id) });
        continue;
      } else {
        report.unmatched.push({ projectId: p.id, projectName: p.name, client: name });
        continue;
      }
    }

    if (kind === 'exact') report.matchedExact++;
    else report.matchedCaseInsensitive++;

    if (!DRY_RUN) {
      await project.project.update({
        where: { id: p.id },
        data: { clientId: match.id, clientName: match.name },
      });
    }
  }

  console.log(`\n=== Backfill report${DRY_RUN ? ' (dry run — no writes)' : ''} ===`);
  console.log(`Total candidates:        ${report.total}`);
  console.log(`Matched (exact):         ${report.matchedExact}`);
  console.log(`Matched (case-insens.):  ${report.matchedCaseInsensitive}`);
  console.log(`Ambiguous (skipped):     ${report.ambiguous.length}`);
  console.log(`Unmatched (skipped):     ${report.unmatched.length}`);
  if (report.ambiguous.length) {
    console.log('\nAmbiguous — multiple companies share this name, resolve by hand:');
    for (const r of report.ambiguous) console.log(`  ${r.projectName} (${r.projectId}) — "${r.client}" → ${r.candidates.length} candidates`);
  }
  if (report.unmatched.length) {
    console.log('\nUnmatched — no company with this name exists yet:');
    for (const r of report.unmatched) console.log(`  ${r.projectName} (${r.projectId}) — "${r.client}"`);
  }
} finally {
  await project.$disconnect();
  await crm.$disconnect();
}
