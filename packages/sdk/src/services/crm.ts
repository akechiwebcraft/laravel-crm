/**
 * CRM Service client — the customer-relationship core: Leads, Contacts,
 * Companies and cross-entity Activities. Deals/opportunities live in the
 * {@link SalesService}; a lead converts into a contact (and optionally a deal).
 * Maps to the gateway `crm` upstream (`/crm/*`).
 */
import type { ApiClient } from '../core/api-client';
import type { ApiResponse } from '../core/types';
import type {
  Attachment,
  AttachmentDownloadUrl,
  BulkActionRequest,
  BulkOutcome,
  Company,
  CompanyInput,
  CompanyListQuery,
  Contact,
  ContactInput,
  ContactListQuery,
  CrmActivity,
  CrmActivityInput,
  CrmActivityListQuery,
  CrmTimelineEvent,
  ExportJobRef,
  ImportCommitResult,
  ImportJob,
  ImportStartResult,
  ImportValidateResult,
  Lead,
  LeadConversion,
  LeadInput,
  LeadListQuery,
  RestoreOptions,
} from './models';
import { buildQuery } from './query';

/** Append `?dryRun=1` when previewing a bulk op's affected count. */
function bulkPath(base: string, dryRun?: boolean): string {
  return dryRun ? `${base}?dryRun=1` : base;
}

export class CrmService {
  constructor(private readonly client: ApiClient) {}

  // ── Leads ──
  /**
   * `cf` (doc 23): custom-field filters keyed by bare field key
   * (`cf_industry`), flattened to `cf.<key>=` query params. Server
   * allowlists against the tenant's defined `leads` fields; unknown keys 400.
   */
  listLeads(query?: LeadListQuery, cf?: Record<string, string>): Promise<ApiResponse<{ items: Lead[] }>> {
    const flat: Record<string, string> = {};
    for (const [key, value] of Object.entries(cf ?? {})) {
      if (value !== undefined && value !== '') flat[`cf.${key}`] = value;
    }
    const qs = buildQuery({ ...query, ...flat } as LeadListQuery);
    return this.client.get<{ items: Lead[] }>(`/crm/leads${qs}`);
  }

  getLead(id: string): Promise<ApiResponse<Lead>> {
    return this.client.get<Lead>(`/crm/leads/${encodeURIComponent(id)}`);
  }

  createLead(input: LeadInput): Promise<ApiResponse<Lead>> {
    return this.client.post<Lead>('/crm/leads', input);
  }

  // (doc 20) — `restore` optionally sets an optimistic-lock precondition
  // (`expectedUpdatedAt`, merged into the body) and/or an `x-restore-of`
  // provenance header for the History-tab restore flow.
  updateLead(id: string, input: Partial<LeadInput>, restore?: RestoreOptions): Promise<ApiResponse<Lead>> {
    return this.client.patch<Lead>(
      `/crm/leads/${encodeURIComponent(id)}`,
      { ...input, expectedUpdatedAt: restore?.expectedUpdatedAt },
      restore?.restoreOf ? { headers: { 'x-restore-of': restore.restoreOf } } : undefined,
    );
  }

  /** Convert a qualified lead into a contact (and optionally a company/deal). */
  convertLead(id: string): Promise<ApiResponse<LeadConversion>> {
    return this.client.post<LeadConversion>(`/crm/leads/${encodeURIComponent(id)}/convert`, {});
  }

  leadActivities(id: string): Promise<ApiResponse<CrmActivity[]>> {
    return this.client.get<CrmActivity[]>(`/crm/leads/${encodeURIComponent(id)}/activities`);
  }

  leadTimeline(id: string): Promise<ApiResponse<CrmTimelineEvent[]>> {
    return this.client.get<CrmTimelineEvent[]>(`/crm/leads/${encodeURIComponent(id)}/timeline`);
  }

  /** Apply a bulk action to leads (doc 17). `dryRun` returns the matched count only. */
  bulkLeads(req: BulkActionRequest, dryRun?: boolean): Promise<ApiResponse<BulkOutcome>> {
    return this.client.post<BulkOutcome>(bulkPath('/crm/leads/bulk', dryRun), req);
  }

  /**
   * Export leads matching the given filter as CSV. Small sets stream a `text/csv`
   * body (consume via the BFF proxy); large sets return an async {@link ExportJobRef}.
   */
  exportLeads(query?: LeadListQuery): Promise<ApiResponse<ExportJobRef>> {
    return this.client.get<ExportJobRef>(`/crm/leads/export${buildQuery(query)}`);
  }

  // ── Lead import (doc 18) ──
  /** Stage an uploaded CSV of leads and return a detected column mapping. */
  startLeadImport(input: { filename?: string; content: string; format?: 'csv' }): Promise<ApiResponse<ImportStartResult>> {
    return this.client.post<ImportStartResult>('/crm/leads/import', input);
  }

  setLeadImportMapping(
    jobId: string,
    input: { mapping: Record<string, string>; dedupeStrategy?: 'update' | 'skip' },
  ): Promise<ApiResponse<ImportJob>> {
    return this.client.put<ImportJob>(`/crm/leads/import/${encodeURIComponent(jobId)}/mapping`, input);
  }

  validateLeadImport(jobId: string): Promise<ApiResponse<ImportValidateResult>> {
    return this.client.post<ImportValidateResult>(`/crm/leads/import/${encodeURIComponent(jobId)}/validate`, {});
  }

  commitLeadImport(jobId: string): Promise<ApiResponse<ImportCommitResult>> {
    return this.client.post<ImportCommitResult>(`/crm/leads/import/${encodeURIComponent(jobId)}/commit`, {});
  }

  getLeadImport(jobId: string): Promise<ApiResponse<{ job: ImportJob; rowCounts: Record<string, number> }>> {
    return this.client.get<{ job: ImportJob; rowCounts: Record<string, number> }>(
      `/crm/leads/import/${encodeURIComponent(jobId)}`,
    );
  }

  // ── Contacts ──
  listContacts(query?: ContactListQuery): Promise<ApiResponse<{ items: Contact[] }>> {
    return this.client.get<{ items: Contact[] }>(`/crm/contacts${buildQuery(query)}`);
  }

  getContact(id: string): Promise<ApiResponse<Contact>> {
    return this.client.get<Contact>(`/crm/contacts/${encodeURIComponent(id)}`);
  }

  createContact(input: ContactInput): Promise<ApiResponse<Contact>> {
    return this.client.post<Contact>('/crm/contacts', input);
  }

  updateContact(id: string, input: Partial<ContactInput>): Promise<ApiResponse<Contact>> {
    return this.client.patch<Contact>(`/crm/contacts/${encodeURIComponent(id)}`, input);
  }

  contactActivities(id: string): Promise<ApiResponse<CrmActivity[]>> {
    return this.client.get<CrmActivity[]>(`/crm/contacts/${encodeURIComponent(id)}/activities`);
  }

  contactTimeline(id: string): Promise<ApiResponse<CrmTimelineEvent[]>> {
    return this.client.get<CrmTimelineEvent[]>(`/crm/contacts/${encodeURIComponent(id)}/timeline`);
  }

  // ── Companies ──
  listCompanies(query?: CompanyListQuery): Promise<ApiResponse<{ items: Company[] }>> {
    return this.client.get<{ items: Company[] }>(`/crm/companies${buildQuery(query)}`);
  }

  getCompany(id: string): Promise<ApiResponse<Company>> {
    return this.client.get<Company>(`/crm/companies/${encodeURIComponent(id)}`);
  }

  createCompany(input: CompanyInput): Promise<ApiResponse<Company>> {
    return this.client.post<Company>('/crm/companies', input);
  }

  updateCompany(id: string, input: Partial<CompanyInput>): Promise<ApiResponse<Company>> {
    return this.client.patch<Company>(`/crm/companies/${encodeURIComponent(id)}`, input);
  }

  /** Contacts that belong to a company. */
  companyContacts(id: string): Promise<ApiResponse<Contact[]>> {
    return this.client.get<Contact[]>(`/crm/companies/${encodeURIComponent(id)}/contacts`);
  }

  companyActivities(id: string): Promise<ApiResponse<CrmActivity[]>> {
    return this.client.get<CrmActivity[]>(`/crm/companies/${encodeURIComponent(id)}/activities`);
  }

  companyTimeline(id: string): Promise<ApiResponse<CrmTimelineEvent[]>> {
    return this.client.get<CrmTimelineEvent[]>(`/crm/companies/${encodeURIComponent(id)}/timeline`);
  }

  // ── Activities (cross-entity) ──
  listActivities(query?: CrmActivityListQuery): Promise<ApiResponse<{ items: CrmActivity[] }>> {
    return this.client.get<{ items: CrmActivity[] }>(`/crm/activities${buildQuery(query)}`);
  }

  getActivity(id: string): Promise<ApiResponse<CrmActivity>> {
    return this.client.get<CrmActivity>(`/crm/activities/${encodeURIComponent(id)}`);
  }

  createActivity(input: CrmActivityInput): Promise<ApiResponse<CrmActivity>> {
    return this.client.post<CrmActivity>('/crm/activities', input);
  }

  // ── Attachments (doc 19) — rows live in ops-service; upload is a direct
  // browser multipart POST to these same paths via the BFF catch-all proxy. ──
  leadAttachments(id: string): Promise<ApiResponse<{ items: Attachment[] }>> {
    return this.client.get<{ items: Attachment[] }>(`/crm/leads/${encodeURIComponent(id)}/attachments`);
  }

  contactAttachments(id: string): Promise<ApiResponse<{ items: Attachment[] }>> {
    return this.client.get<{ items: Attachment[] }>(`/crm/contacts/${encodeURIComponent(id)}/attachments`);
  }

  companyAttachments(id: string): Promise<ApiResponse<{ items: Attachment[] }>> {
    return this.client.get<{ items: Attachment[] }>(`/crm/companies/${encodeURIComponent(id)}/attachments`);
  }

  attachmentDownloadUrl(
    resource: 'leads' | 'contacts' | 'companies',
    recordId: string,
    attachmentId: string,
  ): Promise<ApiResponse<AttachmentDownloadUrl>> {
    return this.client.get<AttachmentDownloadUrl>(
      `/crm/${resource}/${encodeURIComponent(recordId)}/attachments/${encodeURIComponent(attachmentId)}/download-url`,
    );
  }

  deleteAttachment(attachmentId: string): Promise<ApiResponse<void>> {
    return this.client.del<void>(`/crm/attachments/${encodeURIComponent(attachmentId)}`);
  }
}
