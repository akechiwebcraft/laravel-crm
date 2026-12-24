/**
 * `POST /api/timesheets` — save-as-draft / submit-for-approval for the
 * caller's own current week, which `components/timesheet/week-editor.tsx`'s
 * `persist()` posts to.
 *
 * Now a DIRECT-DB route: it calls `src/server/timesheet/timesheets.service.ts`'s
 * `saveWeek` against the consolidated `@rocketcrm/db` schema. It previously
 * used `src/lib/gateway.ts`'s `forwardRequest` to relay the body to
 * timesheet-service, which is what made a write from this app require a second
 * deployable and a second database.
 *
 * Two things change for the better in the process:
 *
 *  1. It is now permission-gated here. The old `forwardRequest` was a dumb
 *     pipe that deliberately enforced nothing, because authorization happened
 *     downstream at the gateway/timesheet-service. With the write in-process
 *     there is no downstream left, so the gate has to be on this route —
 *     `withAuth` re-verifies the JWT and re-resolves grants from scratch.
 *     `timesheet.create` is the key timesheet-service's own `@Post()` requires.
 *
 *  2. The body it accepts is the one the client actually sends. See
 *     `saveWeek`'s comment: the editor posts a whole week
 *     (`periodStart`/`periodEnd`/`status`/`entries[]`), which did not match
 *     timesheet-service's `CreateTimesheetDto` at all, so this never worked
 *     end to end on the gateway path.
 *
 * The owner is taken from the session, never the body — otherwise any signed-in
 * user could log time against somebody else's week.
 */
import { NextResponse, type NextRequest } from 'next/server';
import { withAuth } from '@/server/shared/auth/with-auth';
import { saveWeek, type SaveWeekEntryInput } from '@/server/timesheet/timesheets.service';
import { getSessionUser } from '@/lib/session';
import type { ApiResponse, AuthenticatedUser } from '@/lib/types';

export const dynamic = 'force-dynamic';

function fail(status: number, message: string, code: string): NextResponse {
  const body: ApiResponse = {
    success: false,
    message,
    data: null,
    errors: [{ code, message }],
    meta: {},
  };
  return NextResponse.json(body, { status });
}

/** An ISO calendar date, the only form the week grid emits. */
function isDate(value: unknown): value is string {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}/.test(value);
}

function parseEntries(raw: unknown): SaveWeekEntryInput[] | null {
  if (!Array.isArray(raw)) return null;
  const out: SaveWeekEntryInput[] = [];
  for (const item of raw) {
    if (typeof item !== 'object' || item === null) return null;
    const e = item as Record<string, unknown>;
    if (!isDate(e.date)) return null;
    const hours = Number(e.hours);
    // A non-finite or negative value is a malformed row, not an empty one —
    // `saveWeek` drops zero/blank rows itself, so reaching here with one of
    // these means the client sent something it should not have.
    if (!Number.isFinite(hours) || hours < 0) return null;
    out.push({
      date: e.date,
      hours,
      projectId: typeof e.projectId === 'string' ? e.projectId : undefined,
      taskId: typeof e.taskId === 'string' ? e.taskId : undefined,
      taskName: typeof e.taskName === 'string' ? e.taskName : undefined,
      billable: typeof e.billable === 'boolean' ? e.billable : undefined,
      note: typeof e.note === 'string' ? e.note : undefined,
    });
  }
  return out;
}

export const POST = withAuth(
  async (req: NextRequest, _ctx: unknown, user: AuthenticatedUser) => {
    let body: unknown;
    try {
      body = await req.json();
    } catch {
      return fail(400, 'Request body must be JSON', 'INVALID_BODY');
    }

    const b = body as Record<string, unknown>;
    if (!isDate(b.periodStart) || !isDate(b.periodEnd)) {
      return fail(400, 'periodStart and periodEnd must be ISO dates', 'INVALID_PERIOD');
    }

    const entries = parseEntries(b.entries ?? []);
    if (!entries) {
      return fail(400, 'entries must be an array of { date, hours }', 'INVALID_ENTRIES');
    }

    // `ownerName` is a display snapshot on the timesheet row. It is composed
    // from the session rather than taken from the request body, for the same
    // reason the owner id is. Falls back to the email when no name is set, so
    // an approver always has something to identify the week by; `undefined`
    // leaves the column null rather than writing a placeholder.
    const session = await getSessionUser();
    const ownerName =
      [session?.firstName, session?.lastName].filter(Boolean).join(' ') || session?.email;

    const saved = await saveWeek(user.tenantId, user.userId, ownerName, {
      periodStart: b.periodStart,
      periodEnd: b.periodEnd,
      projectId: typeof b.projectId === 'string' ? b.projectId : undefined,
      status: typeof b.status === 'string' ? b.status : undefined,
      entries,
    });

    const ok: ApiResponse = {
      success: true,
      message: 'Timesheet saved',
      data: saved,
      errors: [],
      meta: {},
    };
    return NextResponse.json(ok, { status: 200 });
  },
  { permission: 'timesheet.create' },
);
