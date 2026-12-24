/**
 * Server-side data access for `/portal/projects`.
 *
 * Now a DIRECT-DB loader: it calls `src/server/project/projects.service.ts`'s
 * `listProjects` against the consolidated `@rocketcrm/db` schema, the same way
 * `notes-data.ts` calls `notes.service.ts`. It previously went through
 * `getSdk().project.list()` to project-service over the gateway — the
 * TRANSITIONAL path src/lib/env.ts's `serverEnv.gatewayUrl` comment describes
 * — which is what made this app need a second deployable and a second
 * database to render a page. The query is unchanged (same filters, same sort
 * allowlist, same clamped pagination, all ported verbatim in the service);
 * only the transport is gone.
 *
 * TOLERANT, unchanged: a failure resolves to an empty list with `error` set,
 * so the page renders an honest error state instead of crashing the server
 * render. SERVER-ONLY (imports getSessionUser → next/headers).
 */
import type { Project, ProjectListQuery } from '@rocketcrm/sdk';
import { getSessionUser } from './session';
import { listProjects, type ProjectView } from '@/server/project/projects.service';

export interface ProjectListResult {
  items: Project[];
  page: number;
  pageSize: number;
  totalItems: number;
  totalPages: number;
  error?: string;
}

export const PAGE_SIZE = 12;

/**
 * `ProjectView` is already ISO-string-shaped (the service does that
 * conversion, since callers used to receive the gateway's JSON); this just
 * widens it to the SDK's optional-heavy `Project`, which the ported
 * components are typed against.
 */
function toSdkProject(p: ProjectView): Project {
  return {
    id: p.id,
    name: p.name,
    code: p.code ?? undefined,
    client: p.client ?? undefined,
    clientId: p.clientId,
    clientName: p.clientName,
    description: p.description ?? undefined,
    status: p.status,
    priority: p.priority,
    progress: p.progress,
    budget: p.budget ?? undefined,
    currency: p.currency,
    startDate: p.startDate,
    dueDate: p.dueDate,
    memberCount: p.memberCount,
    isInternal: p.isInternal,
    createdAt: p.createdAt,
    updatedAt: p.updatedAt,
  };
}

export async function loadProjects(query: ProjectListQuery): Promise<ProjectListResult> {
  const page = query.page ?? 1;
  const pageSize = query.pageSize ?? PAGE_SIZE;
  const empty = { items: [], page, pageSize, totalItems: 0, totalPages: 1 };

  const user = await getSessionUser();
  if (!user) return { ...empty, error: 'Not signed in' };

  try {
    const res = await listProjects(user.tenantId, {
      page,
      pageSize,
      search: query.search,
      status: query.status,
      sort: query.sort,
      internal: query.internal,
    });
    return {
      items: res.items.map(toSdkProject),
      page: res.pagination.page,
      pageSize: res.pagination.pageSize,
      totalItems: res.pagination.totalItems,
      totalPages: Math.max(1, res.pagination.totalPages),
    };
  } catch {
    return { ...empty, error: 'Failed to load projects' };
  }
}
