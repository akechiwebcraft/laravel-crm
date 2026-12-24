/**
 * Notification Center — the collapse plan's second ported /portal page
 * built on a pre-existing, previously page-less BFF domain (see
 * docs/MASTER_PROGRESS.md's newest entry). Server component: loads the feed
 * via `notifications-data.ts` and hands it (plus a stable `now`) to the
 * interactive client center, which owns read/unread tabs, channel filter,
 * search and date grouping. Tolerant empty state when the DB read fails.
 *
 * Ported from apps/portal/src/app/(portal)/notifications/page.tsx.
 */
import type { Metadata } from 'next';
import { Bell, AlertCircle } from 'lucide-react';
import { Alert, AlertDescription, AlertTitle, PageHeader } from '@rocketcrm/ui';
import { loadNotifications } from '@/lib/notifications-data';
import { NotificationCenter } from '@/components/notifications/notification-center';

export const metadata: Metadata = { title: 'Notifications' };

export default async function NotificationsPage() {
  const feed = await loadNotifications();
  // Reference time captured once per request on the server, then threaded to the
  // client so date grouping + relative timestamps stay stable across hydration.
  // Server components render once per request, so this read is deterministic.
  // eslint-disable-next-line react-hooks/purity
  const now = Date.now();

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        icon={<Bell className="size-5" />}
        title="Notifications"
        description="Everything that needs your attention, in one place."
      />

      {feed.error && (
        <Alert variant="destructive">
          <AlertCircle className="size-4" />
          <AlertTitle>Couldn&apos;t load notifications</AlertTitle>
          <AlertDescription>{feed.error}</AlertDescription>
        </Alert>
      )}

      <NotificationCenter initial={feed.items} now={now} />
    </div>
  );
}
