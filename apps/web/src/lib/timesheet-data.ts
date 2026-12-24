/**
 * Server-side data access for `/portal/timesheets` and `/portal/calendar`.
 *
 * Now a DIRECT-DB loader against `src/server/timesheet/timesheets.service.ts`,
 * which queries the consolidated `@rocketcrm/db` schema. It previously went
 * through `getSdk().timesheet.*` to timesheet-service over the gateway — the
 * TRANSITIONAL path src/lib/env.ts's `serverEnv.gatewayUrl` comment describes.
 * The range, filter and aggregate logic are ported verbatim in the service.
 *
 * SELF-SCOPED: every read here is the caller's own time, so the queries pin
 * `userId` to the session rather than accepting one from the caller. The
 * gateway path relied on timesheet-service's own guards for that; with the
 * service call now in-process there is no second gate behind this one, so the
 * scoping has to be applied here. A supervisor view over someone else's
 * timesheets would need its own permission-gated loader — see
 * `src/server/shared/auth/with-auth.ts` for how the API routes express that.
 *
 * TOLERANT, unchanged: a failure resolves to an empty/null result rather than
 * throwing. SERVER-ONLY (imports getSessionUser, which reads next/headers).
 */
import type { Timesheet, TimesheetEntry, TimesheetQuery, TimesheetSummary } from '@rocketcrm/sdk';
import { getSessionUser } from './session';
import {
  listEntries,
  listTimesheets,
  timesheetSummary,
} from '@/server/timesheet/timesheets.service';

async function safe<T>(fn: () => Promise<T>, fallback: T): Promise<T> {
  try {
    return await fn();
  } catch {
    return fallback;
  }
}

export async function loadEntries(query: TimesheetQuery): Promise<TimesheetEntry[]> {
  const user = await getSessionUser();
  if (!user) return [];
  return safe(
    () =>
      listEntries(user.tenantId, {
        userId: user.userId,
        from: query.from,
        to: query.to,
        status: query.status,
      }),
    [],
  );
}

export async function loadTimesheets(query: TimesheetQuery): Promise<Timesheet[]> {
  const user = await getSessionUser();
  if (!user) return [];
  return safe(async () => {
    const res = await listTimesheets(user.tenantId, {
      userId: user.userId,
      from: query.from,
      to: query.to,
      status: query.status,
      page: query.page,
      pageSize: query.pageSize,
      sort: query.sort,
    });
    return res.items;
  }, []);
}

export async function loadTimesheetSummary(
  query: TimesheetQuery,
): Promise<TimesheetSummary | null> {
  const user = await getSessionUser();
  if (!user) return null;
  return safe<TimesheetSummary | null>(
    () =>
      timesheetSummary(user.tenantId, {
        userId: user.userId,
        from: query.from,
        to: query.to,
      }),
    null,
  );
}
