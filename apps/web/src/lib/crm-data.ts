/**
 * Server-side data access for the CRM module (Leads · Contacts · Companies ·
 * Activities).
 *
 * Now a DIRECT-DB loader against `src/server/crm/leads.service.ts`, which
 * queries the consolidated `@rocketcrm/db` schema. It previously went through
 * `getSdk().crm.listLeads()` to crm-service over the gateway — the
 * TRANSITIONAL path src/lib/env.ts's `serverEnv.gatewayUrl` comment describes.
 * The filters and sort allowlist are ported verbatim in the service.
 *
 * The generic, multi-entity shape is kept: Contacts and Companies are the
 * obvious next pages in this domain and should extend this file rather than
 * duplicate it. Only `loadLeads`/`PAGE_SIZE` are implemented — every other
 * loader the apps/portal source file has (`loadLead`/`loadLeadActivities`/
 * `loadLeadTimeline` for the detail page; `loadContacts`/`loadCompanies`/
 * `loadActivities` for CRM Overview and the not-yet-built list pages;
 * `loadLeadFields` for doc 23 custom fields; the doc 19 attachment loaders)
 * belongs to a page this app does not have.
 *
 * TOLERANT, unchanged: a failure resolves to an empty list with `error` set,
 * so the page renders an honest error state instead of crashing the server
 * render. SERVER-ONLY (imports getSessionUser, which reads next/headers).
 */
import type { Lead, LeadListQuery } from '@rocketcrm/sdk';
import { getSessionUser } from './session';
import { listLeads, type LeadView } from '@/server/crm/leads.service';

export const PAGE_SIZE = 20;

export interface ListResult<T> {
  items: T[];
  page: number;
  pageSize: number;
  totalItems: number;
  totalPages: number;
  error?: string;
}

/** The service already emits ISO strings; this widens it to the SDK's type. */
function toSdkLead(l: LeadView): Lead {
  return {
    id: l.id,
    name: l.name,
    company: l.company,
    title: l.title,
    email: l.email,
    phone: l.phone,
    status: l.status,
    source: l.source,
    ownerName: l.ownerName,
    score: l.score,
    value: l.value,
    currency: l.currency,
    tags: l.tags,
    lastActivityAt: l.lastActivityAt,
    createdAt: l.createdAt,
    updatedAt: l.updatedAt,
    customFields: l.customFields,
  };
}

// ── Leads ──────────────────────────────────────────────────────────────────────

/**
 * `cf` (doc 23 custom-field filters) is still not threaded through: the
 * filter UI that produces it does not exist here, and the service does not
 * implement those predicates either — see its header for why.
 */
export async function loadLeads(query: LeadListQuery): Promise<ListResult<Lead>> {
  const page = query.page ?? 1;
  const pageSize = query.pageSize ?? PAGE_SIZE;
  const empty = { items: [], page, pageSize, totalItems: 0, totalPages: 1 };

  const user = await getSessionUser();
  if (!user) return { ...empty, error: 'Not signed in' };

  try {
    const res = await listLeads(user.tenantId, {
      page,
      pageSize,
      search: query.search,
      status: query.status,
      source: query.source,
      sort: query.sort,
    });
    return {
      items: res.items.map(toSdkLead),
      page: res.pagination.page,
      pageSize: res.pagination.pageSize,
      totalItems: res.pagination.totalItems,
      totalPages: Math.max(1, res.pagination.totalPages),
    };
  } catch {
    return { ...empty, error: 'Failed to load leads' };
  }
}
