/**
 * Pure, client-safe notification helpers — unread detection, channel facets,
 * text search and date-bucket grouping for the Notification Center. No
 * server-only dependencies (server loader lives in `notifications-data.ts`).
 *
 * Ported from apps/portal/src/lib/notification-utils.ts against this app's
 * own `Notification` type (`@/lib/types`, matching the real BFF response
 * shape) instead of `@rocketcrm/sdk`'s — see that type's own comment for why.
 * `isUnread` no longer checks `status !== 'read'` (the source's fallback):
 * the real `NotificationStatus` enum has no `'read'` value at all, so
 * `readAt` alone is the only real signal — checking the string too would
 * just be checking something that can never match.
 */
import type { Notification } from './types';

export function isUnread(n: Notification): boolean {
  return !n.readAt;
}

/** Distinct channels present in a feed, sorted, for the channel filter. */
export function channelsOf(items: Notification[]): string[] {
  return [...new Set(items.map((n) => n.channel).filter(Boolean))].sort();
}

/** Case-insensitive match across subject, body, and channel. */
export function matchesSearch(n: Notification, term: string): boolean {
  if (!term) return true;
  const haystack = `${n.subject ?? ''} ${n.body ?? ''} ${n.channel ?? ''}`.toLowerCase();
  return haystack.includes(term.toLowerCase());
}

export type NotificationFilter = 'all' | 'unread' | 'read';

export function applyFilters(
  items: Notification[],
  { filter, channel, search }: { filter: NotificationFilter; channel: string; search: string },
): Notification[] {
  return items.filter((n) => {
    if (filter === 'unread' && !isUnread(n)) return false;
    if (filter === 'read' && isUnread(n)) return false;
    if (channel !== 'all' && n.channel !== channel) return false;
    if (!matchesSearch(n, search)) return false;
    return true;
  });
}

export interface DateBucket {
  key: string;
  label: string;
  items: Notification[];
}

/**
 * Group notifications into Today / Yesterday / Earlier buckets relative to a
 * reference `now` (ms). `now` is passed in (never read from the clock here) so
 * this stays pure and testable.
 */
export function groupByDate(items: Notification[], now: number): DateBucket[] {
  const dayMs = 86_400_000;
  const startOfDay = (ms: number) => {
    const d = new Date(ms);
    return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
  };
  const today = startOfDay(now);
  const yesterday = today - dayMs;

  const buckets: Record<string, Notification[]> = { today: [], yesterday: [], earlier: [] };
  for (const n of items) {
    const day = startOfDay(new Date(n.createdAt).getTime());
    if (Number.isNaN(day)) buckets.earlier.push(n);
    else if (day >= today) buckets.today.push(n);
    else if (day >= yesterday) buckets.yesterday.push(n);
    else buckets.earlier.push(n);
  }

  return [
    { key: 'today', label: 'Today', items: buckets.today },
    { key: 'yesterday', label: 'Yesterday', items: buckets.yesterday },
    { key: 'earlier', label: 'Earlier', items: buckets.earlier },
  ].filter((b) => b.items.length > 0);
}
