/**
 * Notification Service client — the user's notification feed (list, read,
 * retry), sending, and templates. Maps to the gateway `notification` upstream
 * (`/notifications`, `/notification-templates`).
 */
import type { ApiClient } from '../core/api-client';
import type { ApiResponse } from '../core/types';
import type {
  ListQuery,
  Mention,
  Notification,
  NotificationPreference,
  NotificationTemplate,
  QueueStats,
  SendNotificationRequest,
} from './models';
import { buildQuery } from './query';

export class NotificationService {
  constructor(private readonly client: ApiClient) {}

  list(query?: ListQuery): Promise<ApiResponse<{ items: Notification[] }>> {
    return this.client.get<{ items: Notification[] }>(`/notifications${buildQuery(query)}`);
  }

  /**
   * Keyset-paginated notification feed (doc 12) — pass `cursor` (from the
   * previous page's `meta.cursor.nextCursor`) and/or `limit` to switch the
   * endpoint into cursor mode; the response's `meta.cursor` carries the next
   * page's cursor. Constant-time "load more" at any depth, unlike `list`.
   */
  listCursor(query?: ListQuery): Promise<ApiResponse<{ items: Notification[] }>> {
    return this.client.get<{ items: Notification[] }>(
      `/notifications${buildQuery({ ...query, limit: query?.limit ?? 50 })}`,
    );
  }

  get(id: string): Promise<ApiResponse<Notification>> {
    return this.client.get<Notification>(`/notifications/${encodeURIComponent(id)}`);
  }

  send(body: SendNotificationRequest): Promise<ApiResponse<Notification>> {
    return this.client.post<Notification>('/notifications', body);
  }

  markRead(id: string): Promise<ApiResponse<Notification>> {
    return this.client.patch<Notification>(`/notifications/${encodeURIComponent(id)}/read`);
  }

  /** Mark every notification read in one call (the bell's "mark all read"). */
  readAll(): Promise<ApiResponse<{ updated: number }>> {
    return this.client.post<{ updated: number }>('/notifications/read-all');
  }

  retry(id: string): Promise<ApiResponse<Notification>> {
    return this.client.post<Notification>(`/notifications/${encodeURIComponent(id)}/retry`);
  }

  // ── Queue (admin Queues page, doc 09) ──
  /** Live BullMQ depth + cross-tenant dead-letter rollup. `ops.job.read`. */
  queueStats(): Promise<ApiResponse<QueueStats>> {
    return this.client.get<QueueStats>('/notifications/queue/stats');
  }

  /** Cross-tenant requeue of a dead-lettered notification. `ops.job.retry`. */
  adminRetryDeadLetter(id: string): Promise<ApiResponse<Notification>> {
    return this.client.post<Notification>(
      `/notifications/queue/dead-letters/${encodeURIComponent(id)}/retry`,
    );
  }

  // ── Templates ──
  listTemplates(): Promise<ApiResponse<NotificationTemplate[]>> {
    return this.client.get<NotificationTemplate[]>('/notification-templates');
  }

  getTemplate(id: string): Promise<ApiResponse<NotificationTemplate>> {
    return this.client.get<NotificationTemplate>(`/notification-templates/${encodeURIComponent(id)}`);
  }

  // ── Mentions (doc 20) — the caller's own @mention inbox. ──
  listMentions(params?: { unreadOnly?: boolean; cursor?: string; limit?: number }): Promise<ApiResponse<Mention[]>> {
    return this.client.get<Mention[]>(`/notifications/mentions${buildQuery(params)}`);
  }

  getUnreadMentionCount(): Promise<ApiResponse<{ count: number }>> {
    return this.client.get<{ count: number }>('/notifications/mentions/unread-count');
  }

  markMentionRead(id: string): Promise<ApiResponse<null>> {
    return this.client.post<null>(`/notifications/mentions/${encodeURIComponent(id)}/read`);
  }

  // ── Preferences (doc 22) ──
  /** Get the caller's notification preferences. */
  getPreferences(): Promise<ApiResponse<NotificationPreference[]>> {
    return this.client.get<NotificationPreference[]>('/notifications/preferences');
  }

  /** Replace the caller's notification preferences. */
  updatePreferences(prefs: NotificationPreference[]): Promise<ApiResponse<NotificationPreference[]>> {
    return this.client.put<NotificationPreference[]>('/notifications/preferences', { preferences: prefs });
  }

  /** Send a test notification to the caller (doc 22). */
  sendTest(channel: string): Promise<ApiResponse<Notification>> {
    return this.client.post<Notification>('/notifications/test', { channel });
  }
}
