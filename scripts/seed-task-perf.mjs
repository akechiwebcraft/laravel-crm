/**
 * Doc 30 W8 — seed a realistic task volume so the new indexes can be measured
 * against a plan rather than asserted by construction. Doc 12 did the same for
 * audit/notification cursor pagination (`docs/perf-explain-doc12.md`).
 *
 * Writes into a dedicated perf tenant so it never mixes with real data, and is
 * idempotent: re-running tops up to the target count rather than duplicating.
 *
 *   node scripts/seed-task-perf.mjs [--count 50000] [--clean]
 */
import { pathToFileURL } from 'node:url';
import { randomUUID } from 'node:crypto';

const ROOT = process.cwd();
const args = process.argv.slice(2);
const countArg = args.indexOf('--count');
const TARGET = countArg > -1 ? Number(args[countArg + 1]) : 50_000;
const CLEAN = args.includes('--clean');

/** Fixed so re-runs and EXPLAIN sessions address the same rows. */
const PERF_TENANT = '00000000-0000-4000-8000-0000perf0001'.replace('perf', 'aaaa');
const PROJECT_IDS = Array.from({ length: 20 }, (_, i) =>
  `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`,
);
const STATUSES = ['backlog', 'todo', 'in_progress', 'in_review', 'done'];
const PRIORITIES = ['LOW', 'MEDIUM', 'HIGH', 'URGENT'];
const TYPES = ['TASK', 'STORY', 'BUG'];

process.chdir(`${ROOT}/services/task-service`);
process.env.TASK_DATABASE_URL =
  process.env.TASK_DATABASE_URL ?? 'postgresql://rocketcrm:rocketcrm@localhost:5432/task';
const { PrismaClient } = await import(
  pathToFileURL(`${ROOT}/services/task-service/generated/prisma/index.js`).href
);
const prisma = new PrismaClient();

/** Deterministic pseudo-random so two runs produce the same distribution. */
function rng(seed) {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296;
  };
}

try {
  if (CLEAN) {
    const { count } = await prisma.task.deleteMany({ where: { tenantId: PERF_TENANT } });
    console.log(`Removed ${count} perf task(s) for tenant ${PERF_TENANT}.`);
    process.exit(0);
  }

  const existing = await prisma.task.count({ where: { tenantId: PERF_TENANT } });
  const toCreate = Math.max(0, TARGET - existing);
  console.log(`Perf tenant ${PERF_TENANT}: ${existing} existing, creating ${toCreate}.`);
  if (toCreate === 0) process.exit(0);

  const rand = rng(42);
  const now = Date.now();
  const BATCH = 2_000;

  for (let offset = 0; offset < toCreate; offset += BATCH) {
    const rows = [];
    const n = Math.min(BATCH, toCreate - offset);
    for (let i = 0; i < n; i += 1) {
      const idx = existing + offset + i;
      const status = STATUSES[Math.floor(rand() * STATUSES.length)];
      const isDone = status === 'done';
      // Spread due dates across ±90 days so the overdue/due-soon predicates
      // select a realistic fraction rather than everything or nothing.
      const dueOffsetDays = Math.floor(rand() * 180) - 90;
      rows.push({
        id: randomUUID(),
        tenantId: PERF_TENANT,
        key: `PERF-${idx}`,
        title: `Perf task ${idx}`,
        type: TYPES[Math.floor(rand() * TYPES.length)],
        status,
        priority: PRIORITIES[Math.floor(rand() * PRIORITIES.length)],
        assigneeId: `00000000-0000-4000-8000-${String(idx % 200).padStart(12, '0')}`,
        projectId: PROJECT_IDS[idx % PROJECT_IDS.length],
        depth: 0,
        orderKey: String(idx).padStart(15, '0'),
        dueDate: new Date(now + dueOffsetDays * 86_400_000),
        completedAt: isDone ? new Date(now - Math.floor(rand() * 30) * 86_400_000) : null,
        loggedHours: Math.round(rand() * 40 * 100) / 100,
        customFields: { cf_team: idx % 3 === 0 ? 'platform' : 'product' },
      });
    }
    await prisma.task.createMany({ data: rows, skipDuplicates: true });
    console.log(`  … ${offset + n}/${toCreate}`);
  }

  const total = await prisma.task.count({ where: { tenantId: PERF_TENANT } });
  console.log(`Done. Perf tenant now holds ${total} tasks.`);
} finally {
  await prisma.$disconnect();
}
