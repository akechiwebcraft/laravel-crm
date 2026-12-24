/**
 * The surface `/portal/timesheets` and `/portal/calendar` use, backed by the
 * Laravel API, which enforces the timesheet permissions and the workspace
 * scope itself, and keeps a person's own entries private to them:
 * - entries in a date range: `GET /timesheets/entries`;
 * - timesheets: `GET /timesheets`;
 * - the summary the dashboard and week view show: built from that list;
 * - saving a whole week from the Week Editor: `PUT /timesheets/week`.
 *
 * Laravel counts time in whole minutes; the shapes here keep hours, as the
 * original did. An approved week stays locked there (409), which the route
 * reports as such.
 */
import { laravel, laravelPage, mapSort } from '../laravel/client';
import type { PaginationMeta } from '../shared/pagination';

export interface TimesheetEntryView {
  id: string;
  date: string;
  projectId?: string;
  projectName?: string;
  taskId?: string;
  taskName?: string;
  taskKey?: string;
  hours: number;
  billable: boolean;
  note?: string;
}

export interface TimesheetView {
  id: string;
  userId: string;
  ownerName?: string;
  periodStart: string;
  periodEnd: string;
  status: string;
  totalHours: number;
  billableHours: number;
  submittedAt: string | null;
  decidedAt: string | null;
  decidedBy?: string;
}

export interface TimesheetSummaryView {
  weekHours: number;
  billableHours: number;
  targetHours: number;
  submitted: boolean;
}

export interface TimesheetRangeQuery {
  userId?: string;
  from?: string;
  to?: string;
  status?: string;
}

export interface TimesheetListQuery extends TimesheetRangeQuery {
  page?: number;
  pageSize?: number;
  sort?: string;
}

interface LaravelEntry {
  id: string;
  date: string;
  minutes: number;
  billable: boolean;
  note: string | null;
  projectId: string | null;
  projectName: string | null;
  taskId: string | null;
  taskKey: string | null;
  taskTitle: string | null;
}

interface LaravelTimesheet {
  id: string;
  userId: string;
  ownerName: string | null;
  periodStart: string;
  periodEnd: string;
  status: string;
  totalMinutes: number;
  billableMinutes: number;
  targetMinutes: number | null;
  submittedAt: string | null;
  decidedAt: string | null;
  decidedByName: string | null;
}

const DEFAULT_TARGET_HOURS = 40;

const SORT = { periodStart: 'periodStart', status: 'status', totalHours: 'totalMinutes' };

function hours(minutes: number | null | undefined): number {
  return Math.round(((minutes ?? 0) / 60) * 100) / 100;
}

function toEntryView(e: LaravelEntry): TimesheetEntryView {
  return {
    id: e.id,
    date: e.date.slice(0, 10),
    projectId: e.projectId ?? undefined,
    projectName: e.projectName ?? undefined,
    taskId: e.taskId ?? undefined,
    taskName: e.taskTitle ?? undefined,
    taskKey: e.taskKey ?? undefined,
    hours: hours(e.minutes),
    billable: e.billable,
    note: e.note ?? undefined,
  };
}

function toTimesheetView(t: LaravelTimesheet): TimesheetView {
  return {
    id: t.id,
    userId: t.userId,
    ownerName: t.ownerName ?? undefined,
    periodStart: t.periodStart.slice(0, 10),
    periodEnd: t.periodEnd.slice(0, 10),
    status: t.status.toLowerCase(),
    totalHours: hours(t.totalMinutes),
    billableHours: hours(t.billableMinutes),
    submittedAt: t.submittedAt,
    decidedAt: t.decidedAt,
    decidedBy: t.decidedByName ?? undefined,
  };
}

export async function listEntries(_tenantId: string, query: TimesheetRangeQuery): Promise<TimesheetEntryView[]> {
  const rows = await laravel<LaravelEntry[]>('timesheets/entries', {
    query: { from: query.from?.slice(0, 10), to: query.to?.slice(0, 10), status: query.status },
  });
  return rows.map(toEntryView);
}

export interface TimesheetListResult {
  items: TimesheetView[];
  pagination: PaginationMeta;
}

export async function listTimesheets(_tenantId: string, query: TimesheetListQuery = {}): Promise<TimesheetListResult> {
  const { items, pagination } = await laravelPage<LaravelTimesheet>('timesheets', {
    userId: query.userId,
    from: query.from?.slice(0, 10),
    to: query.to?.slice(0, 10),
    status: query.status,
    page: query.page,
    pageSize: query.pageSize,
    sort: mapSort(query.sort, SORT) ?? '-periodStart',
  });
  return { items: items.map(toTimesheetView), pagination };
}

/** Hours on the timesheets lying wholly inside [from, to], and whether any of them is submitted or approved. */
export async function timesheetSummary(_tenantId: string, query: TimesheetRangeQuery = {}): Promise<TimesheetSummaryView> {
  const from = query.from?.slice(0, 10);
  const to = query.to?.slice(0, 10);
  const { items } = await laravelPage<LaravelTimesheet>('timesheets', { userId: query.userId, from, to, pageSize: 100 });
  const inside = items.filter(
    (t) => (!from || t.periodStart.slice(0, 10) >= from) && (!to || t.periodEnd.slice(0, 10) <= to),
  );
  const target = inside.find((t) => typeof t.targetMinutes === 'number')?.targetMinutes;
  return {
    weekHours: hours(inside.reduce((sum, t) => sum + t.totalMinutes, 0)),
    billableHours: hours(inside.reduce((sum, t) => sum + t.billableMinutes, 0)),
    targetHours: typeof target === 'number' ? hours(target) : DEFAULT_TARGET_HOURS,
    submitted: inside.some((t) => ['SUBMITTED', 'APPROVED'].includes(t.status.toUpperCase())),
  };
}

export interface SaveWeekEntryInput {
  date: string;
  hours: number;
  projectId?: string;
  taskId?: string;
  taskName?: string;
  billable?: boolean;
  note?: string;
}

export interface SaveWeekInput {
  periodStart: string;
  periodEnd: string;
  projectId?: string;
  status?: string;
  entries: SaveWeekEntryInput[];
}

/** Replaces the caller's week with `input.entries` (0-hour rows dropped); `status: submitted` also submits it. */
export async function saveWeek(
  _tenantId: string,
  _userId: string,
  _ownerName: string | undefined,
  input: SaveWeekInput,
): Promise<TimesheetView> {
  const saved = await laravel<LaravelTimesheet>('timesheets/week', {
    method: 'PUT',
    body: {
      periodStart: input.periodStart.slice(0, 10),
      periodEnd: input.periodEnd.slice(0, 10),
      projectId: input.projectId,
      status: input.status,
      entries: input.entries.map((e) => ({ ...e, date: e.date.slice(0, 10) })),
    },
  });
  return toTimesheetView(saved);
}
