/**
 * Server-side data loaders for the dashboard widgets, reading the Laravel
 * API through the same src/server/** modules the list pages use, plus
 * Laravel's `GET /home/dashboard` for the audit-trail parts (activity count,
 * the 7-day series and the latest events) and `GET /notifications/unread-count`.
 *
 * Every loader is TOLERANT: a failing data source (including a section the
 * caller has no permission for) resolves to an empty/`null` result instead
 * of throwing, so widgets render an honest empty state rather than
 * fabricated data.
 *
 * Laravel shows the workspace-wide audit trail only to people who may see
 * the member list (`identity.user.read`); everyone else sees their own
 * events in the activity widgets.
 */
import { cache } from 'react';
import { getSessionUser } from './session';
import { laravel } from '@/server/laravel/client';
import { countProjectsByStatus, listProjects } from '@/server/project/projects.service';
import { pendingProjectRequests } from '@/server/project/project-requests.service';
import { listTasks } from '@/server/task/tasks.service';
import { timesheetSummary } from '@/server/timesheet/timesheets.service';

async function safe<T>(fn: () => Promise<T>, fallback: T): Promise<T> {
  try {
    return await fn();
  } catch {
    return fallback;
  }
}

async function currentTenantId(): Promise<string | null> {
  const user = await getSessionUser();
  return user?.tenantId ?? null;
}

interface HomeDashboard {
  kpis: { activityEvents: number };
  activity: { day: string; events: number }[];
  recentActivity: { id: string; module: string; entity: string; entityId: string | null; action: string; createdAt: string }[];
}

/** One `/home/dashboard` call per server render, shared by the loaders that need it. */
const loadHome = cache((): Promise<HomeDashboard> => laravel<HomeDashboard>('home/dashboard'));

// ── KPIs ────────────────────────────────────────────────────────────────

export interface Kpi {
  key: string;
  label: string;
  /** null = unavailable (source failed or not permitted), never a fake number. */
  value: number | null;
}

export async function loadKpis(): Promise<Kpi[]> {
  const user = await getSessionUser();
  const tenantId = user?.tenantId ?? null;

  const unread = await safe<number | null>(async () => {
    if (!tenantId) return null;
    return (await laravel<{ count: number }>('notifications/unread-count')).count;
  }, null);

  const activity = await safe<number | null>(async () => {
    if (!tenantId) return null;
    return (await loadHome()).kpis.activityEvents;
  }, null);

  const activeProjects = await safe<number | null>(async () => {
    if (!tenantId) return null;
    const res = await listProjects(tenantId, { status: 'active', pageSize: 1 });
    return res.pagination.totalItems;
  }, null);

  const pendingApprovals = await safe<number | null>(async () => {
    if (!tenantId) return null;
    return (await pendingProjectRequests(tenantId)).length;
  }, null);

  return [
    { key: 'projects', label: 'Active projects', value: activeProjects },
    { key: 'approvals', label: 'Pending approvals', value: pendingApprovals },
    { key: 'notifications', label: 'Unread notifications', value: unread },
    { key: 'activity', label: 'Activity events', value: activity },
  ];
}

// ── Recent activity (audit log) ──────────────────────────────────────────

export interface AuditLogItem {
  id: string;
  module: string;
  entity: string;
  entityId: string | null;
  action: string;
  createdAt: string;
}

export async function loadRecentActivity(limit = 6): Promise<AuditLogItem[]> {
  return safe(async () => {
    if (!(await currentTenantId())) return [];
    const rows = (await loadHome()).recentActivity;
    return rows.slice(0, limit).map((r) => ({
      id: r.id,
      module: r.module,
      entity: r.entity,
      entityId: r.entityId ?? null,
      action: r.action,
      createdAt: r.createdAt,
    }));
  }, []);
}

// ── Activity series (last N days, from the audit log) ────────────────────

export interface ActivityPoint {
  day: string; // YYYY-MM-DD
  events: number;
}

export async function loadActivitySeries(days = 7): Promise<ActivityPoint[]> {
  const buckets = new Map<string, number>();
  const now = Date.now();
  for (let i = days - 1; i >= 0; i -= 1) {
    const key = new Date(now - i * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    buckets.set(key, 0);
  }

  await safe(async () => {
    if (!(await currentTenantId())) return;
    for (const point of (await loadHome()).activity) {
      if (buckets.has(point.day)) buckets.set(point.day, point.events);
    }
  }, undefined);

  return [...buckets.entries()].map(([day, events]) => ({ day, events }));
}

// ── Projects summary (counts by status) ──────────────────────────────────

export interface ProjectSummary {
  total: number;
  byStatus: { status: string; count: number }[];
}

export async function loadProjectsSummary(): Promise<ProjectSummary | null> {
  return safe<ProjectSummary | null>(async () => {
    const tenantId = await currentTenantId();
    if (!tenantId) return null;
    const counts = await countProjectsByStatus(tenantId);
    const byStatus = Object.entries(counts).map(([status, count]) => ({ status, count }));
    if (byStatus.length === 0) return null;
    return {
      total: byStatus.reduce((sum, s) => sum + s.count, 0),
      byStatus,
    };
  }, null);
}

// ── Lists (recent projects, today's tasks, pending approvals) ────────────

export interface DashboardListItem {
  id: string;
  title: string;
  subtitle?: string;
  meta?: string;
  href?: string;
}

export async function loadRecentProjects(limit = 6): Promise<DashboardListItem[]> {
  return safe(async () => {
    const tenantId = await currentTenantId();
    if (!tenantId) return [];
    const res = await listProjects(tenantId, { sort: '-updatedAt', pageSize: limit });
    return res.items.map((p) => ({
      id: p.id,
      title: p.name,
      subtitle: p.clientName ?? p.client ?? p.code ?? undefined,
      meta: p.status,
      href: `/portal/project/${encodeURIComponent(p.id)}`,
    }));
  }, []);
}

export async function loadTodaysTasks(limit = 6): Promise<DashboardListItem[]> {
  return safe(async () => {
    const user = await getSessionUser();
    if (!user) return [];
    const start = new Date();
    start.setHours(0, 0, 0, 0);
    const end = new Date(start);
    end.setDate(end.getDate() + 1);

    const res = await listTasks(user.tenantId, user.userId, {
      assigneeId: user.userId,
      dueAfter: start.toISOString(),
      dueBefore: end.toISOString(),
      pageSize: limit,
    });
    return res.items.map((t) => ({
      id: t.id,
      title: t.title,
      subtitle: t.key,
      meta: t.status,
      href: '/portal/tasks',
    }));
  }, []);
}

export async function loadPendingApprovals(limit = 6): Promise<DashboardListItem[]> {
  return safe(async () => {
    const tenantId = await currentTenantId();
    if (!tenantId) return [];
    const rows = await pendingProjectRequests(tenantId);
    return rows.slice(0, limit).map((r) => ({
      id: r.id,
      title: r.title,
      subtitle: r.requestedBy ? `by ${r.requestedBy}` : undefined,
      meta: r.status,
      href: '/portal/project-requests',
    }));
  }, []);
}

// ── Timesheet summary (this week) ────────────────────────────────────────

export interface TimesheetSummary {
  weekHours: number;
  targetHours: number;
  submitted: boolean;
}

export async function loadTimesheetSummary(): Promise<TimesheetSummary | null> {
  return safe<TimesheetSummary | null>(async () => {
    const user = await getSessionUser();
    if (!user) return null;
    const now = new Date();
    const monday = new Date(now);
    monday.setHours(0, 0, 0, 0);
    monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));
    const sunday = new Date(monday);
    sunday.setDate(sunday.getDate() + 6);

    const summary = await timesheetSummary(user.tenantId, {
      userId: user.userId,
      from: monday.toISOString().slice(0, 10),
      to: sunday.toISOString().slice(0, 10),
    });
    return {
      weekHours: summary.weekHours,
      targetHours: summary.targetHours,
      submitted: summary.submitted,
    };
  }, null);
}
