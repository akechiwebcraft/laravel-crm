/**
 * Doc 30 FR17 / Known Risks — drift detector for the `Task.loggedHours` cache.
 *
 * `loggedHours` is a *cache*: the authoritative total is the sum of
 * `TimesheetEntry.hours` for a task, which lives in a different database
 * (database-per-service — tasks in `task`, entries in `timesheet`), so it
 * cannot be a SQL constraint or a plain migration. entries.service pushes the
 * absolute total on every entry write, but a push can fail (it is deliberately
 * non-blocking so a transient task-service outage never fails a timesheet
 * write) and nothing retries it. That is the drift this script finds.
 *
 * Three drift classes, all reported separately because they mean different
 * things:
 *   STALE   — task exists, cached value != summed value. The normal case;
 *             --fix corrects it.
 *   ORPHAN  — entries reference a taskId with no live task row (hard-deleted
 *             task). Not fixable here; reported so someone decides whether the
 *             entries should be re-pointed or the time written off.
 *   PHANTOM — task has loggedHours > 0 but zero entries sum to it. Usually a
 *             deleted entry whose rollback push failed; --fix zeroes it.
 *
 * Read-only by default. Run with:
 *   node scripts/reconcile-task-time.mjs [--fix] [--tenant <uuid>]
 *
 * Exit code is 1 when drift is found and --fix was not passed, so this can be
 * wired into a scheduled job as a real alarm rather than an advisory log line.
 */
import { pathToFileURL } from 'node:url';

const ROOT = process.cwd();
const FIX = process.argv.includes('--fix');
const tenantArgIndex = process.argv.indexOf('--tenant');
const TENANT = tenantArgIndex > -1 ? process.argv[tenantArgIndex + 1] : null;

/**
 * Hours are Float in both schemas, so an exact `!==` would report drift from
 * ordinary binary-float summation noise (0.1 + 0.2). One hundredth of an hour
 * is 36 seconds — below any granularity a human logs time at.
 */
const EPSILON = 0.005;

async function loadClient(dir, urlEnv, url) {
  process.chdir(dir);
  process.env[urlEnv] = url;
  const { PrismaClient } = await import(pathToFileURL(`${dir}/generated/prisma/index.js`).href);
  return new PrismaClient();
}

const timesheet = await loadClient(
  `${ROOT}/services/timesheet-service`,
  'TIMESHEET_DATABASE_URL',
  process.env.TIMESHEET_DATABASE_URL ?? 'postgresql://rocketcrm:rocketcrm@localhost:5432/timesheet',
);
const task = await loadClient(
  `${ROOT}/services/task-service`,
  'TASK_DATABASE_URL',
  process.env.TASK_DATABASE_URL ?? 'postgresql://rocketcrm:rocketcrm@localhost:5432/task',
);

const stale = [];
const orphan = [];
const phantom = [];
let checked = 0;

try {
  const tenantFilter = TENANT ? { tenantId: TENANT } : {};

  // Authoritative side: sum entry hours per (tenant, task).
  const sums = await timesheet.timesheetEntry.groupBy({
    by: ['tenantId', 'taskId'],
    where: { taskId: { not: null }, ...tenantFilter },
    _sum: { hours: true },
  });
  const summed = new Map();
  for (const row of sums) {
    summed.set(`${row.tenantId}:${row.taskId}`, row._sum.hours ?? 0);
  }

  // Cached side: every live task. Soft-deleted tasks are skipped — their cache
  // value is not read anywhere and correcting it would be noise.
  const tasks = await task.task.findMany({
    where: { deletedAt: null, ...tenantFilter },
    select: { id: true, tenantId: true, key: true, title: true, loggedHours: true },
  });
  const liveTaskIds = new Set(tasks.map((t) => `${t.tenantId}:${t.id}`));

  for (const t of tasks) {
    checked++;
    const composite = `${t.tenantId}:${t.id}`;
    const actual = summed.get(composite) ?? 0;
    const cached = t.loggedHours ?? 0;
    if (Math.abs(actual - cached) <= EPSILON) continue;

    const record = { ...t, cached, actual, delta: actual - cached };
    if (actual === 0 && cached > 0) phantom.push(record);
    else stale.push(record);
  }

  for (const [composite, hours] of summed) {
    if (!liveTaskIds.has(composite)) {
      const [tenantId, taskId] = composite.split(':');
      orphan.push({ tenantId, taskId, hours });
    }
  }

  if (FIX) {
    for (const r of [...stale, ...phantom]) {
      await task.task.update({ where: { id: r.id }, data: { loggedHours: r.actual } });
    }
  }

  const fmt = (n) => n.toFixed(2);
  console.log(`\n=== Task time reconcile${FIX ? '' : ' (read-only — pass --fix to correct)'} ===`);
  console.log(`Tenant scope:        ${TENANT ?? 'all tenants'}`);
  console.log(`Live tasks checked:  ${checked}`);
  console.log(`Stale cache:         ${stale.length}${FIX ? ' (corrected)' : ''}`);
  console.log(`Phantom hours:       ${phantom.length}${FIX ? ' (zeroed to the real sum)' : ''}`);
  console.log(`Orphaned entries:    ${orphan.length} (never auto-fixed)`);

  if (stale.length) {
    console.log('\nStale — cached loggedHours disagrees with the timesheet sum:');
    for (const r of stale) {
      console.log(`  ${r.key ?? r.id} "${r.title}" — cached ${fmt(r.cached)}h, actual ${fmt(r.actual)}h (${r.delta > 0 ? '+' : ''}${fmt(r.delta)})`);
    }
  }
  if (phantom.length) {
    console.log('\nPhantom — task claims logged hours but no entries reference it:');
    for (const r of phantom) {
      console.log(`  ${r.key ?? r.id} "${r.title}" — cached ${fmt(r.cached)}h, no entries`);
    }
  }
  if (orphan.length) {
    console.log('\nOrphaned — entries point at a task that no longer exists (decide by hand):');
    for (const r of orphan) {
      console.log(`  task ${r.taskId} (tenant ${r.tenantId}) — ${fmt(r.hours)}h stranded`);
    }
  }

  const drift = stale.length + phantom.length + orphan.length;
  if (drift === 0) {
    console.log('\nNo drift. Every live task\'s cached total matches its timesheet entries.');
  } else if (!FIX) {
    console.log(`\n${drift} discrepancy(ies) found. Re-run with --fix to correct stale/phantom values.`);
    process.exitCode = 1;
  } else if (orphan.length) {
    console.log(`\nFixed ${stale.length + phantom.length}; ${orphan.length} orphan(s) still need a human decision.`);
    process.exitCode = 1;
  } else {
    console.log(`\nFixed ${stale.length + phantom.length} task(s).`);
  }
} finally {
  await timesheet.$disconnect();
  await task.$disconnect();
}
