/**
 * Server-side data access for `/portal/tasks`.
 *
 * Now a DIRECT-DB loader against `src/server/task/tasks.service.ts`, which
 * queries the consolidated `@rocketcrm/db` schema. It previously went through
 * `getSdk().task.list()` / `.sprints()` to task-service over the gateway — the
 * TRANSITIONAL path src/lib/env.ts's `serverEnv.gatewayUrl` comment describes.
 * The filters, sort allowlist and ordering are ported verbatim in the service,
 * so the Backlog renders the same rows in the same order as before.
 *
 * TOLERANT, unchanged: an error resolves to an empty array rather than
 * throwing, matching the source's own `safe()` wrapper. The Backlog view never
 * had real pagination (see the Tasks page's own comment), so `loadTasks` still
 * returns a plain array and asks the service for a single generous page rather
 * than inventing a pager the UI has nowhere to render.
 *
 * SERVER-ONLY (imports getSessionUser, which reads next/headers).
 */
import type { Sprint, Task, TaskQuery } from '@rocketcrm/sdk';
import { getSessionUser } from './session';
import {
  listSprints,
  listTasks,
  type SprintView,
  type TaskView,
} from '@/server/task/tasks.service';

/**
 * The Backlog is an unpaginated list. `normalizePagination` clamps pageSize at
 * MAX_PAGE_SIZE (100), so this asks for that ceiling rather than a larger
 * number that would be silently reduced — the same cap the gateway applied.
 */
const BACKLOG_PAGE_SIZE = 100;

async function safe<T>(fn: () => Promise<T>, fallback: T): Promise<T> {
  try {
    return await fn();
  } catch {
    return fallback;
  }
}

/** Widen the service's view onto the SDK's optional-heavy `Task`. */
function toSdkTask(t: TaskView): Task {
  return {
    id: t.id,
    key: t.key,
    title: t.title,
    description: t.description,
    type: t.type,
    status: t.status,
    priority: t.priority,
    assigneeId: t.assigneeId,
    assigneeName: t.assigneeName,
    projectId: t.projectId,
    sprintId: t.sprintId,
    epicId: t.epicId,
    parentId: t.parentId,
    depth: t.depth,
    orderKey: t.orderKey,
    storyPoints: t.storyPoints,
    labels: t.labels,
    startDate: t.startDate,
    dueDate: t.dueDate,
    completedAt: t.completedAt,
    estimateHours: t.estimateHours,
    remainingHours: t.remainingHours,
    loggedHours: t.loggedHours,
    blockedReason: t.blockedReason,
    archivedAt: t.archivedAt,
    checklist: t.checklist,
    createdAt: t.createdAt,
    updatedAt: t.updatedAt,
  };
}

function toSdkSprint(s: SprintView): Sprint {
  return {
    id: s.id,
    name: s.name,
    goal: s.goal,
    status: s.status,
    startDate: s.startDate,
    endDate: s.endDate,
  };
}

export async function loadTasks(query: TaskQuery): Promise<Task[]> {
  const user = await getSessionUser();
  if (!user) return [];
  return safe(async () => {
    const res = await listTasks(user.tenantId, user.userId, {
      pageSize: BACKLOG_PAGE_SIZE,
      search: query.search,
      status: query.status,
      type: query.type,
      projectId: query.projectId,
      sprintId: query.sprintId,
      epicId: query.epicId,
      assigneeId: query.assigneeId,
      priority: query.priority,
      labels: query.labels,
      parentId: query.parentId,
      includeSubtasks: query.includeSubtasks,
      dueBefore: query.dueBefore,
      dueAfter: query.dueAfter,
      overdue: query.overdue,
      archived: query.archived,
      scope: query.scope,
      sort: query.sort,
    });
    return res.items.map(toSdkTask);
  }, []);
}

export async function loadSprints(): Promise<Sprint[]> {
  const user = await getSessionUser();
  if (!user) return [];
  return safe(async () => (await listSprints(user.tenantId)).map(toSdkSprint), []);
}
