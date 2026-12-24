/**
 * Project requests, backed by the Laravel API (`/projects/requests`), which
 * enforces `project.request` and the workspace scope itself.
 *
 * Laravel keeps `budgetCents`; `budget` here is the major-unit amount the
 * original shape carried. Statuses come back lowercase (draft, submitted,
 * in_review, approved, rejected, cancelled), as before.
 */
import { centsToAmount, laravel, laravelPage, mapSort } from '../laravel/client';
import type { PaginationMeta } from '../shared/pagination';

export interface ProjectRequestView {
  id: string;
  title: string;
  description?: string;
  status: string;
  priority?: string;
  department?: string;
  requestedById?: string;
  requestedBy?: string;
  budget?: number;
  currency: string;
  decidedBy?: string;
  decidedAt: string | null;
  decisionNote?: string;
  projectId: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ProjectRequestListFilter {
  page?: number;
  pageSize?: number;
  search?: string;
  status?: string;
  sort?: string;
}

interface LaravelProjectRequest {
  id: string;
  title: string;
  description: string | null;
  status: string;
  priority: string | null;
  department: string | null;
  requestedById: string | null;
  requestedBy: string | null;
  budgetCents: number | null;
  currency: string;
  decidedBy: string | null;
  decidedAt: string | null;
  decisionNote: string | null;
  projectId: string | null;
  createdAt: string;
  updatedAt: string;
}

const SORT = {
  title: 'title',
  status: 'status',
  priority: 'priority',
  budget: 'budget',
  createdAt: 'createdAt',
  updatedAt: 'updatedAt',
};

function toView(r: LaravelProjectRequest): ProjectRequestView {
  return {
    id: r.id,
    title: r.title,
    description: r.description ?? undefined,
    status: r.status.toLowerCase(),
    priority: r.priority ?? undefined,
    department: r.department ?? undefined,
    requestedById: r.requestedById ?? undefined,
    requestedBy: r.requestedBy ?? undefined,
    budget: centsToAmount(r.budgetCents),
    currency: r.currency,
    decidedBy: r.decidedBy ?? undefined,
    decidedAt: r.decidedAt,
    decisionNote: r.decisionNote ?? undefined,
    projectId: r.projectId,
    createdAt: r.createdAt,
    updatedAt: r.updatedAt,
  };
}

export interface ProjectRequestListResult {
  items: ProjectRequestView[];
  pagination: PaginationMeta;
}

export async function listProjectRequests(
  _tenantId: string,
  query: ProjectRequestListFilter = {},
): Promise<ProjectRequestListResult> {
  const { items, pagination } = await laravelPage<LaravelProjectRequest>('projects/requests', {
    page: query.page,
    pageSize: query.pageSize,
    search: query.search,
    status: query.status,
    sort: mapSort(query.sort, SORT) ?? '-createdAt',
  });
  return { items: items.map(toView), pagination };
}

/** Submitted or in review, oldest first (at most 100). */
export async function pendingProjectRequests(_tenantId: string): Promise<ProjectRequestView[]> {
  return (await laravel<LaravelProjectRequest[]>('projects/requests/pending')).map(toView);
}
