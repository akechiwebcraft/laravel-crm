/**
 * Server-side data access for `/portal/project-requests` — the Internal
 * Projects Request intake queue (all requests, any status, paginated and
 * searched).
 *
 * Now a DIRECT-DB loader against `src/server/project/project-requests.service.ts`,
 * which queries the consolidated `@rocketcrm/db` schema. It previously went
 * through `getSdk().projectRequest.list()` to project-service's
 * `project-requests` sub-module over the gateway — the TRANSITIONAL path
 * src/lib/env.ts's `serverEnv.gatewayUrl` comment describes. The filters and
 * sort allowlist are ported verbatim in the service.
 *
 * Still NOT built here, unchanged by this cutover: the Internal Projects tab
 * (`loadInternalProjects` in the source), and single-request detail plus its
 * approval history, which belong to the `[id]` route this app has no page for.
 *
 * TOLERANT, unchanged: a failure resolves to an empty list with `error` set.
 * SERVER-ONLY (imports getSessionUser, which reads next/headers).
 */
import type { ProjectRequest, ProjectRequestListQuery } from '@rocketcrm/sdk';
import { getSessionUser } from './session';
import {
  listProjectRequests,
  type ProjectRequestView,
} from '@/server/project/project-requests.service';

export interface ProjectRequestListResult {
  items: ProjectRequest[];
  page: number;
  pageSize: number;
  totalItems: number;
  totalPages: number;
  error?: string;
}

export const PAGE_SIZE = 12;

/** The service already emits ISO strings; this widens it to the SDK's type. */
function toSdkRequest(r: ProjectRequestView): ProjectRequest {
  return {
    id: r.id,
    title: r.title,
    description: r.description,
    status: r.status,
    priority: r.priority,
    department: r.department,
    requestedById: r.requestedById,
    requestedBy: r.requestedBy,
    budget: r.budget,
    currency: r.currency,
    decidedBy: r.decidedBy,
    decidedAt: r.decidedAt,
    decisionNote: r.decisionNote,
    projectId: r.projectId,
    createdAt: r.createdAt,
    updatedAt: r.updatedAt,
  };
}

export async function loadProjectRequests(
  query: ProjectRequestListQuery,
): Promise<ProjectRequestListResult> {
  const page = query.page ?? 1;
  const pageSize = query.pageSize ?? PAGE_SIZE;
  const empty = { items: [], page, pageSize, totalItems: 0, totalPages: 1 };

  const user = await getSessionUser();
  if (!user) return { ...empty, error: 'Not signed in' };

  try {
    const res = await listProjectRequests(user.tenantId, {
      page,
      pageSize,
      search: query.search,
      status: query.status,
      sort: query.sort,
    });
    return {
      items: res.items.map(toSdkRequest),
      page: res.pagination.page,
      pageSize: res.pagination.pageSize,
      totalItems: res.pagination.totalItems,
      totalPages: Math.max(1, res.pagination.totalPages),
    };
  } catch {
    return { ...empty, error: 'Failed to load project requests' };
  }
}
