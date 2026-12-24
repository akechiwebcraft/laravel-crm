/**
 * The caller's in-app notifications, backed by the Laravel API
 * (`/notifications`). Laravel scopes them to the caller in their workspace;
 * the tenant/user arguments are kept for the existing signatures.
 *
 * Laravel's notifications are in-app ones with a title, so `channel` is
 * "in_app", `subject` is the title, and `status` is READ once read, else SENT.
 */
import type { Notification } from '@/lib/types';
import { LaravelError, laravelPage, laravel } from '../laravel/client';

interface LaravelNotification {
  id: string;
  category: string | null;
  title: string | null;
  body: string | null;
  readAt: string | null;
  createdAt: string | null;
}

function toRow(n: LaravelNotification): Notification {
  return {
    id: n.id,
    channel: 'in_app',
    subject: n.title,
    body: n.body ?? '',
    status: n.readAt ? 'READ' : 'SENT',
    readAt: n.readAt,
    createdAt: n.createdAt ?? new Date(0).toISOString(),
  };
}

/** Newest first, at most `pageSize` (Laravel caps a page at 100). */
export async function listNotifications(
  _tenantId: string,
  _userId: string,
  pageSize: number,
): Promise<Notification[]> {
  const { items } = await laravelPage<LaravelNotification>('notifications', { pageSize });
  return items.map(toRow);
}

/** Marks one of the caller's notifications read; false if it is not theirs (or gone). */
export async function markNotificationRead(_tenantId: string, _userId: string, id: string): Promise<boolean> {
  try {
    await laravel(`notifications/${encodeURIComponent(id)}/read`, { method: 'POST' });
    return true;
  } catch (error) {
    if (error instanceof LaravelError && error.status === 404) return false;
    throw error;
  }
}
