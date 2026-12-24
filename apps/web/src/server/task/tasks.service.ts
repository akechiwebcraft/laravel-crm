/**
 * The task list and sprints, backed by the Laravel API (`/tasks`,
 * `/tasks/sprints`), which enforces `task.read` and the workspace scope.
 *
 * Shape notes against Laravel's answer:
 * - Laravel tasks have no epics, subtasks, estimates, logged time or lexorank
 *   key, so `epicId`/`parentId` are null, `depth` 0, `loggedHours` 0 and
 *   `orderKey` is the board position, zero-padded so it still sorts;
 * - `checklist` is not part of Laravel's list answer and comes back empty;
 * - dates come back as full ISO timestamps (Laravel sends YYYY-MM-DD).
 * The default order is the board position, as the original's `orderKey asc`.
 * Laravel's page holds at most 100 tasks, the same cap as before.
 */
import { dateToIso, laravel, laravelPage, mapSort } from '../laravel/client';
import type { PaginationMeta } from '../shared/pagination';

export interface TaskView {
  id: string;
  key?: string;
  title: string;
  description?: string;
  type: string;
  status: string;
  priority?: string;
  assigneeId?: string;
  assigneeName?: string;
  projectId?: string;
  sprintId: string | null;
  epicId: string | null;
  parentId: string | null;
  depth: number;
  orderKey: string;
  storyPoints?: number;
  labels: string[];
  startDate: string | null;
  dueDate: string | null;
  completedAt: string | null;
  estimateHours?: number;
  remainingHours?: number;
  loggedHours: number;
  blockedReason?: string;
  archivedAt: string | null;
  checklist: { id: string; text: string; done: boolean }[];
  createdAt: string;
  updatedAt: string;
}

export interface SprintView {
  id: string;
  name: string;
  goal?: string;
  status: string;
  startDate: string | null;
  endDate: string | null;
}

export interface TaskListFilter {
  page?: number;
  pageSize?: number;
  search?: string;
  status?: string;
  type?: string;
  projectId?: string;
  sprintId?: string;
  epicId?: string;
  assigneeId?: string;
  priority?: string;
  labels?: string;
  parentId?: string;
  includeSubtasks?: boolean;
  dueBefore?: string;
  dueAfter?: string;
  overdue?: boolean;
  archived?: boolean;
  scope?: string;
  sort?: string;
}

interface LaravelTask {
  id: string;
  key: string;
  title: string;
  description: string | null;
  type: string;
  status: string;
  priority: string | null;
  projectId: string | null;
  sprintId: string | null;
  assigneeId: string | null;
  assigneeName: string | null;
  storyPoints: number | null;
  position: number;
  startDate: string | null;
  dueDate: string | null;
  completedAt: string | null;
  labels: string[] | null;
  createdAt: string;
  updatedAt: string;
}

interface LaravelSprint {
  id: string;
  name: string;
  goal: string | null;
  status: string;
  startDate: string | null;
  endDate: string | null;
}

const SORT = {
  title: 'title',
  status: 'status',
  priority: 'priority',
  position: 'position',
  orderKey: 'position',
  dueDate: 'dueDate',
  createdAt: 'createdAt',
  updatedAt: 'updatedAt',
};

const PRIORITY_ALIAS: Record<string, string> = { critical: 'urgent', normal: 'medium', med: 'medium' };

function normalizeKey(value: string): string {
  return value.replace(/[\s-]+/g, '_').toLowerCase();
}

/** Laravel due dates are calendar days: the last day still on or before `iso`. */
function dayOnOrBefore(iso: string): string {
  return new Date(iso).toISOString().slice(0, 10);
}

/** ...and the first day on or after `iso`. */
function dayOnOrAfter(iso: string): string {
  const d = new Date(iso);
  const day = d.toISOString().slice(0, 10);
  return d.getTime() === new Date(`${day}T00:00:00.000Z`).getTime()
    ? day
    : new Date(d.getTime() + 86_400_000).toISOString().slice(0, 10);
}

function toView(t: LaravelTask): TaskView {
  return {
    id: t.id,
    key: t.key,
    title: t.title,
    description: t.description ?? undefined,
    type: t.type.toLowerCase(),
    status: t.status,
    priority: t.priority ? t.priority.toLowerCase() : undefined,
    assigneeId: t.assigneeId ?? undefined,
    assigneeName: t.assigneeName ?? undefined,
    projectId: t.projectId ?? undefined,
    sprintId: t.sprintId,
    epicId: null,
    parentId: null,
    depth: 0,
    orderKey: String(t.position).padStart(10, '0'),
    storyPoints: t.storyPoints ?? undefined,
    labels: t.labels ?? [],
    startDate: dateToIso(t.startDate),
    dueDate: dateToIso(t.dueDate),
    completedAt: t.completedAt,
    loggedHours: 0,
    archivedAt: null,
    checklist: [],
    createdAt: t.createdAt,
    updatedAt: t.updatedAt,
  };
}

export interface TaskListResult {
  items: TaskView[];
  pagination: PaginationMeta;
}

export async function listTasks(
  _tenantId: string,
  _callerUserId: string,
  query: TaskListFilter = {},
): Promise<TaskListResult> {
  // Laravel tasks have no subtasks: asking for a parent's children finds none.
  if (query.parentId) {
    return {
      items: [],
      pagination: { page: 1, pageSize: query.pageSize ?? 20, totalItems: 0, totalPages: 0, hasNextPage: false, hasPreviousPage: false },
    };
  }
  const priority = query.priority ? normalizeKey(query.priority) : undefined;
  const { items, pagination } = await laravelPage<LaravelTask>('tasks', {
    page: query.page,
    pageSize: query.pageSize,
    search: query.search,
    status: query.status,
    type: query.type ? normalizeKey(query.type) : undefined,
    projectId: query.projectId,
    sprintId: query.sprintId,
    assigneeId: query.assigneeId,
    priority: priority ? (PRIORITY_ALIAS[priority] ?? priority) : undefined,
    labels: query.labels,
    dueBefore: query.dueBefore ? dayOnOrBefore(query.dueBefore) : undefined,
    dueAfter: query.dueAfter ? dayOnOrAfter(query.dueAfter) : undefined,
    overdue: query.overdue || undefined,
    archived: query.archived || undefined,
    scope: query.scope,
    sort: mapSort(query.sort, SORT) ?? 'position',
  });
  // An epic filter matches nothing: Laravel tasks have no epics.
  return query.epicId ? { items: [], pagination: { ...pagination, totalItems: 0, totalPages: 0 } } : { items: items.map(toView), pagination };
}

export async function listSprints(_tenantId: string): Promise<SprintView[]> {
  const rows = await laravel<LaravelSprint[]>('tasks/sprints');
  return rows.map((s) => ({
    id: s.id,
    name: s.name,
    goal: s.goal ?? undefined,
    status: s.status.toLowerCase(),
    startDate: dateToIso(s.startDate),
    endDate: dateToIso(s.endDate),
  }));
}

/** Tasks not completed yet, optionally only one person's. */
export async function countOpenTasks(_tenantId: string, assigneeId?: string): Promise<number> {
  const [all, done] = await Promise.all([
    laravelPage<LaravelTask>('tasks', { pageSize: 1, assigneeId }),
    laravelPage<LaravelTask>('tasks', { pageSize: 1, assigneeId, status: 'done' }),
  ]);
  return all.pagination.totalItems - done.pagination.totalItems;
}
