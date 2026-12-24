/**
 * The project list, backed by the Laravel API (`/projects`), which enforces
 * `project.read` and the workspace scope itself.
 *
 * Shape notes against Laravel's answer:
 * - status and priority are returned UPPERCASE (ACTIVE, HIGH, ...), as the
 *   Prisma enums the original returned were;
 * - money: Laravel's `budgetCents` becomes the major-unit `budget`;
 * - Laravel keeps only a linked client (`clientName`), so the free-text
 *   `client` is always null;
 * - dates come back as full ISO timestamps (Laravel sends YYYY-MM-DD).
 * Filters Laravel has no equivalent for (`tag`) are ignored, and so is a
 * sort on `startDate`.
 */
import { centsToAmount, dateToIso, laravel, laravelPage, mapSort } from '../laravel/client';
import type { PaginationMeta } from '../shared/pagination';

export interface ProjectView {
  id: string;
  name: string;
  code: string | null;
  client: string | null;
  clientId: string | null;
  clientName: string | null;
  description: string | null;
  status: string;
  priority: string;
  progress: number;
  budget: number | null;
  currency: string;
  startDate: string | null;
  dueDate: string | null;
  isInternal: boolean;
  memberCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface ProjectListFilter {
  page?: number;
  pageSize?: number;
  search?: string;
  status?: string;
  priority?: string;
  internal?: boolean;
  tag?: string;
  sort?: string;
}

interface LaravelProject {
  id: string;
  name: string;
  code: string | null;
  clientId: string | null;
  clientName: string | null;
  description: string | null;
  status: string;
  priority: string;
  progress: number;
  budgetCents: number | null;
  currency: string;
  startDate: string | null;
  dueDate: string | null;
  isInternal: boolean;
  memberCount: number | null;
  createdAt: string;
  updatedAt: string;
}

const SORT = {
  name: 'name',
  createdAt: 'createdAt',
  updatedAt: 'updatedAt',
  dueDate: 'dueDate',
  progress: 'progress',
  status: 'status',
};

function normalizeKey(value: string): string {
  return value.replace(/[\s-]+/g, '_').toUpperCase();
}

function toView(p: LaravelProject): ProjectView {
  return {
    id: p.id,
    name: p.name,
    code: p.code,
    client: null,
    clientId: p.clientId,
    clientName: p.clientName,
    description: p.description,
    status: normalizeKey(p.status),
    priority: normalizeKey(p.priority),
    progress: p.progress,
    budget: centsToAmount(p.budgetCents) ?? null,
    currency: p.currency,
    startDate: dateToIso(p.startDate),
    dueDate: dateToIso(p.dueDate),
    isInternal: p.isInternal,
    memberCount: p.memberCount ?? 0,
    createdAt: p.createdAt,
    updatedAt: p.updatedAt,
  };
}

export interface ProjectListResult {
  items: ProjectView[];
  pagination: PaginationMeta;
}

export async function listProjects(_tenantId: string, query: ProjectListFilter = {}): Promise<ProjectListResult> {
  const { items, pagination } = await laravelPage<LaravelProject>('projects', {
    page: query.page,
    pageSize: query.pageSize,
    search: query.search,
    status: query.status ? normalizeKey(query.status) : undefined,
    priority: query.priority ? normalizeKey(query.priority) : undefined,
    isInternal: query.internal,
    sort: mapSort(query.sort, SORT) ?? '-updatedAt',
  });
  return { items: items.map(toView), pagination };
}

/** Project counts keyed by UPPERCASE status, e.g. `{ ACTIVE: 3, COMPLETED: 1 }`. */
export async function countProjectsByStatus(_tenantId: string): Promise<Record<string, number>> {
  const home = await laravel<{ projects: { byStatus: { status: string; count: number }[] } | null }>('home/dashboard');
  return Object.fromEntries((home.projects?.byStatus ?? []).map((s) => [normalizeKey(s.status), s.count]));
}
