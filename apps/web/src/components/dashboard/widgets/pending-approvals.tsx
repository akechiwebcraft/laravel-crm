/**
 * Pending Approvals — project requests awaiting the user's decision.
 */
import Link from 'next/link';
import { FileClock } from 'lucide-react';
import { Button } from '@rocketcrm/ui';
import { loadPendingApprovals } from '@/lib/dashboard-data';
import { WidgetCard } from '../widget-card';
import { WidgetEmpty } from '../widget-empty';
import { WidgetList } from '../widget-list';

export async function PendingApprovals() {
  const items = await loadPendingApprovals(6);

  return (
    <WidgetCard
      title="Pending approvals"
      icon={<FileClock className="size-4 text-muted-foreground" />}
      action={
        <Button asChild variant="ghost" size="sm" className="h-7 text-xs">
          <Link href="/portal/project-requests">Review</Link>
        </Button>
      }
    >
      {items.length === 0 ? (
        <WidgetEmpty
          icon={<FileClock className="size-5" />}
          message="No approvals waiting"
          hint="Requests that need your sign-off appear here."
        />
      ) : (
        <WidgetList items={items} />
      )}
    </WidgetCard>
  );
}
