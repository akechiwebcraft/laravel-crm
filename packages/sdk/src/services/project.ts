/**
 * Project Service client — the projects domain: list/search/filter/sort/
 * paginate, a single project, and its sub-resources (timeline, attachments,
 * comments, members, activity). Maps to the gateway `project` upstream
 * (`/projects`).
 */
import type { ApiClient } from '../core/api-client';
import type { ApiResponse } from '../core/types';
import type {
  Attachment,
  AttachmentDownloadUrl,
  BulkActionRequest,
  BulkOutcome,
  ClientSummary,
  ExportJobRef,
  Project,
  ProjectActivity,
  ProjectComment,
  ProjectListQuery,
  ProjectMember,
  ProjectTimelineEvent,
  RestoreOptions,
  TipTapDoc,
} from './models';
import { buildQuery } from './query';

export class ProjectService {
  constructor(private readonly client: ApiClient) {}

  /** Paginated, searchable, filterable, sortable project list. */
  list(query?: ProjectListQuery): Promise<ApiResponse<{ items: Project[] }>> {
    return this.client.get<{ items: Project[] }>(`/projects${buildQuery(query)}`);
  }

  get(id: string): Promise<ApiResponse<Project>> {
    return this.client.get<Project>(`/projects/${encodeURIComponent(id)}`);
  }

  create(body: Pick<Project, 'name'> & Partial<Project>): Promise<ApiResponse<Project>> {
    return this.client.post<Project>('/projects', body);
  }

  // (doc 20) — `restore` optionally sets an optimistic-lock precondition and/or
  // an `x-restore-of` provenance header for the History-tab restore flow.
  update(id: string, patch: Partial<Project>, restore?: RestoreOptions): Promise<ApiResponse<Project>> {
    return this.client.patch<Project>(
      `/projects/${encodeURIComponent(id)}`,
      { ...patch, expectedUpdatedAt: restore?.expectedUpdatedAt },
      restore?.restoreOf ? { headers: { 'x-restore-of': restore.restoreOf } } : undefined,
    );
  }

  remove(id: string): Promise<ApiResponse<void>> {
    return this.client.del<void>(`/projects/${encodeURIComponent(id)}`);
  }

  /**
   * Bulk action over a page selection (`ids`) or a select-all-matching
   * `filter` the server re-resolves. `dryRun` returns only the matched count,
   * for the confirm dialog.
   */
  bulk(req: BulkActionRequest, dryRun?: boolean): Promise<ApiResponse<BulkOutcome>> {
    return this.client.post<BulkOutcome>(dryRun ? '/projects/bulk?dryRun=1' : '/projects/bulk', req);
  }

  /** CSV export of whatever the current filter matches (async job for large sets). */
  export(query?: ProjectListQuery): Promise<ApiResponse<ExportJobRef>> {
    return this.client.get<ExportJobRef>(`/projects/export${buildQuery(query)}`);
  }

  // ── Sub-resources ──
  timeline(id: string): Promise<ApiResponse<ProjectTimelineEvent[]>> {
    return this.client.get<ProjectTimelineEvent[]>(`/projects/${encodeURIComponent(id)}/timeline`);
  }

  // Doc 19 — attachment rows live in ops-service; this service proxies with
  // its own `project.read`/`project.upload` guard. Uploading a file (a
  // multipart POST to the same `/projects/:id/attachments` path) is done via
  // a direct browser `fetch` to the BFF catch-all proxy — see
  // `FileUpload`/`AttachmentList` in `@rocketcrm/ui` — not through this typed
  // client, since axios in this SDK isn't wired for multipart bodies.
  attachments(id: string): Promise<ApiResponse<{ items: Attachment[] }>> {
    return this.client.get<{ items: Attachment[] }>(`/projects/${encodeURIComponent(id)}/attachments`);
  }

  attachmentDownloadUrl(projectId: string, attachmentId: string): Promise<ApiResponse<AttachmentDownloadUrl>> {
    return this.client.get<AttachmentDownloadUrl>(
      `/projects/${encodeURIComponent(projectId)}/attachments/${encodeURIComponent(attachmentId)}/download-url`,
    );
  }

  deleteAttachment(attachmentId: string): Promise<ApiResponse<void>> {
    return this.client.del<void>(`/attachments/${encodeURIComponent(attachmentId)}`);
  }

  members(id: string): Promise<ApiResponse<ProjectMember[]>> {
    return this.client.get<ProjectMember[]>(`/projects/${encodeURIComponent(id)}/members`);
  }

  comments(id: string): Promise<ApiResponse<ProjectComment[]>> {
    return this.client.get<ProjectComment[]>(`/projects/${encodeURIComponent(id)}/comments`);
  }

  // (doc 20) — bodyJson is untrusted TipTap JSON, sanitized server-side.
  addComment(id: string, bodyJson: TipTapDoc): Promise<ApiResponse<ProjectComment>> {
    return this.client.post<ProjectComment>(`/projects/${encodeURIComponent(id)}/comments`, { bodyJson });
  }

  toggleCommentReaction(commentId: string, emoji: string): Promise<ApiResponse<ProjectComment>> {
    return this.client.post<ProjectComment>(`/comments/${encodeURIComponent(commentId)}/reactions/toggle`, { emoji });
  }

  activity(id: string): Promise<ApiResponse<ProjectActivity[]>> {
    return this.client.get<ProjectActivity[]>(`/projects/${encodeURIComponent(id)}/activity`);
  }

  /** Doc 30 — the client hub index: per-client project counts in one call. */
  clientSummaries(): Promise<ApiResponse<{ items: ClientSummary[] }>> {
    return this.client.get<{ items: ClientSummary[] }>('/clients/summary');
  }

  /** Doc 30 — the client hub's reverse lookup: a CRM company's linked projects. */
  projectsForClient(companyId: string): Promise<ApiResponse<{ items: Project[] }>> {
    return this.client.get<{ items: Project[] }>(`/clients/${encodeURIComponent(companyId)}/projects`);
  }
}
