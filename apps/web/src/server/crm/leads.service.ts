/**
 * The list surface of CRM leads, backed by the Laravel API (`/crm/leads`),
 * which enforces `crm.lead.read` and the workspace scope itself.
 *
 * Laravel keeps money as integer cents (`valueCents`); `value` here is the
 * major-unit amount the original shape carried. Statuses come back lowercase
 * (new, contacted, qualified, unqualified, converted), as before.
 *
 * The marketing site's lead capture is a separate public path
 * (`src/app/api/leads/route.ts` → `POST /public/leads`).
 */
import { centsToAmount, laravelPage, mapSort } from '../laravel/client';
import type { PaginationMeta } from '../shared/pagination';

export interface LeadView {
  id: string;
  name: string;
  company?: string;
  title?: string;
  email?: string;
  phone?: string;
  status: string;
  source?: string;
  ownerName?: string;
  score?: number;
  value?: number;
  currency?: string;
  tags: string[];
  lastActivityAt: string | null;
  createdAt: string;
  updatedAt: string;
  customFields: Record<string, unknown>;
}

export interface LeadListFilter {
  page?: number;
  pageSize?: number;
  search?: string;
  status?: string;
  source?: string;
  sort?: string;
}

interface LaravelLead {
  id: string;
  name: string;
  company: string | null;
  title: string | null;
  email: string | null;
  phone: string | null;
  status: string;
  source: string | null;
  ownerName: string | null;
  score: number | null;
  valueCents: number | null;
  currency: string | null;
  tags: string[] | null;
  customFields: Record<string, unknown> | null;
  lastActivityAt: string | null;
  createdAt: string;
  updatedAt: string;
}

/** This app's sort keys → Laravel's. */
const SORT = { name: 'name', createdAt: 'createdAt', updatedAt: 'updatedAt', score: 'score', value: 'valueCents' };

function toView(l: LaravelLead): LeadView {
  return {
    id: l.id,
    name: l.name,
    company: l.company ?? undefined,
    title: l.title ?? undefined,
    email: l.email ?? undefined,
    phone: l.phone ?? undefined,
    status: l.status.toLowerCase(),
    source: l.source ?? undefined,
    ownerName: l.ownerName ?? undefined,
    score: l.score ?? undefined,
    value: centsToAmount(l.valueCents),
    currency: l.currency ?? undefined,
    tags: l.tags ?? [],
    lastActivityAt: l.lastActivityAt,
    createdAt: l.createdAt,
    updatedAt: l.updatedAt,
    customFields: l.customFields ?? {},
  };
}

export interface LeadListResult {
  items: LeadView[];
  pagination: PaginationMeta;
}

export async function listLeads(_tenantId: string, query: LeadListFilter = {}): Promise<LeadListResult> {
  const { items, pagination } = await laravelPage<LaravelLead>('crm/leads', {
    page: query.page,
    pageSize: query.pageSize,
    search: query.search,
    status: query.status?.replace(/[\s-]+/g, '_'),
    source: query.source,
    sort: mapSort(query.sort, SORT) ?? '-createdAt',
  });
  return { items: items.map(toView), pagination };
}

/** Leads not yet converted. */
export async function countOpenLeads(_tenantId: string): Promise<number> {
  const [all, converted] = await Promise.all([
    laravelPage<LaravelLead>('crm/leads', { pageSize: 1 }),
    laravelPage<LaravelLead>('crm/leads', { pageSize: 1, status: 'converted' }),
  ]);
  return all.pagination.totalItems - converted.pagination.totalItems;
}
