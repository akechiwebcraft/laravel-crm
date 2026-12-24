/**
 * Help Service client — support tickets for the Help Center (Step 21). The
 * knowledge base, FAQ, videos and release notes are static content shipped in
 * the app; only tickets need the backend. Maps to the gateway `help` upstream
 * (`/help/tickets`).
 */
import type { ApiClient } from '../core/api-client';
import type { ApiResponse } from '../core/types';
import type {
  AddTicketCommentInput,
  Attachment,
  AttachmentDownloadUrl,
  BulkActionRequest,
  BulkOutcome,
  ExportJobRef,
  HelpTicket,
  HelpTicketInput,
  ListQuery,
  RestoreOptions,
  TicketComment,
} from './models';
import { buildQuery } from './query';

export class HelpService {
  constructor(private readonly client: ApiClient) {}

  tickets(query?: ListQuery): Promise<ApiResponse<{ items: HelpTicket[] }>> {
    return this.client.get<{ items: HelpTicket[] }>(`/help/tickets${buildQuery(query)}`);
  }

  getTicket(id: string): Promise<ApiResponse<HelpTicket>> {
    return this.client.get<HelpTicket>(`/help/tickets/${encodeURIComponent(id)}`);
  }

  createTicket(body: HelpTicketInput): Promise<ApiResponse<HelpTicket>> {
    return this.client.post<HelpTicket>('/help/tickets', body);
  }

  /**
   * Doc 20 — update a ticket (status/priority/assignment/etc). `restore`
   * optionally sets an optimistic-lock precondition and/or an `x-restore-of`
   * provenance header for the History-tab restore flow. This SDK method
   * didn't exist prior to doc 20 — the backend PATCH route has existed since
   * the help-service was first built, but nothing had wired it into the SDK.
   */
  updateTicket(
    id: string,
    patch: Partial<HelpTicketInput> & { status?: string; assigneeId?: string | null; assigneeName?: string },
    restore?: RestoreOptions,
  ): Promise<ApiResponse<HelpTicket>> {
    return this.client.patch<HelpTicket>(
      `/help/tickets/${encodeURIComponent(id)}`,
      { ...patch, expectedUpdatedAt: restore?.expectedUpdatedAt },
      restore?.restoreOf ? { headers: { 'x-restore-of': restore.restoreOf } } : undefined,
    );
  }

  /**
   * Assign a ticket. Takes the assignee's user id, not just the display name —
   * reply notifications route on `assigneeId`, so a name-only "assignment"
   * leaves the customer's replies going nowhere. Pass `null` to unassign.
   */
  assignTicket(id: string, assigneeId: string | null, assigneeName?: string): Promise<ApiResponse<HelpTicket>> {
    return this.client.patch<HelpTicket>(`/help/tickets/${encodeURIComponent(id)}`, { assigneeId, assigneeName });
  }

  /**
   * Bulk action over a page selection (`ids`) or a select-all-matching
   * `filter` the server re-resolves. `dryRun` returns only the matched count.
   */
  bulkTickets(req: BulkActionRequest, dryRun?: boolean): Promise<ApiResponse<BulkOutcome>> {
    return this.client.post<BulkOutcome>(dryRun ? '/help/tickets/bulk?dryRun=1' : '/help/tickets/bulk', req);
  }

  /** CSV export of whatever the current filter matches (async job for large sets). */
  exportTickets(query?: ListQuery): Promise<ApiResponse<ExportJobRef>> {
    return this.client.get<ExportJobRef>(`/help/tickets/export${buildQuery(query)}`);
  }

  // ── Attachments (doc 19) — rows live in ops-service; upload is a direct
  // browser multipart POST to this same path via the BFF catch-all proxy. ──
  attachments(ticketId: string): Promise<ApiResponse<{ items: Attachment[] }>> {
    return this.client.get<{ items: Attachment[] }>(`/help/tickets/${encodeURIComponent(ticketId)}/attachments`);
  }

  attachmentDownloadUrl(ticketId: string, attachmentId: string): Promise<ApiResponse<AttachmentDownloadUrl>> {
    return this.client.get<AttachmentDownloadUrl>(
      `/help/tickets/${encodeURIComponent(ticketId)}/attachments/${encodeURIComponent(attachmentId)}/download-url`,
    );
  }

  deleteAttachment(attachmentId: string): Promise<ApiResponse<void>> {
    return this.client.del<void>(`/help/attachments/${encodeURIComponent(attachmentId)}`);
  }

  // ── Ticket comment thread (doc 20) ──────────────────────────────────────
  // `scope: 'customer'` is passed by the customer-portal BFF to trim internal
  // staff notes out of both list and create; the portal (agent view) omits it.
  listTicketComments(ticketId: string, scope?: 'customer'): Promise<ApiResponse<TicketComment[]>> {
    return this.client.get<TicketComment[]>(
      `/help/tickets/${encodeURIComponent(ticketId)}/comments${buildQuery(scope ? { scope } : undefined)}`,
    );
  }

  addTicketComment(
    ticketId: string,
    input: AddTicketCommentInput,
    scope?: 'customer',
  ): Promise<ApiResponse<TicketComment>> {
    return this.client.post<TicketComment>(
      `/help/tickets/${encodeURIComponent(ticketId)}/comments${buildQuery(scope ? { scope } : undefined)}`,
      input,
    );
  }

  toggleTicketCommentReaction(ticketId: string, commentId: string, emoji: string): Promise<ApiResponse<TicketComment>> {
    return this.client.post<TicketComment>(
      `/help/tickets/${encodeURIComponent(ticketId)}/comments/${encodeURIComponent(commentId)}/reactions/toggle`,
      { emoji },
    );
  }
}
