/**
 * /portal/help — the target of the timesheet calendar's "Salary FAQs" button
 * (src/components/calendar/timesheet-calendar.tsx).
 *
 * That link has pointed here since the calendar was ported, deliberately at
 * the forward-compatible path rather than at a temporary one — its own spec
 * said as much ("still 404s today, at the correct forward-compatible path").
 * The page itself was never added, so the button was a dead end: Next
 * prefetched /portal/help on every visit to /portal/calendar, logged a 404 in
 * the console, and anyone who actually clicked it got the not-found page. A
 * full-browser sweep of the portal is what surfaced it; no status-code check
 * of the nine portal routes could, because the 404 was on a prefetch of a
 * tenth route nothing else linked to.
 *
 * Deliberately a signpost, not invented content: the real salary/timesheet
 * FAQs are copy somebody has to write, and a page of plausible-looking
 * made-up policy would be worse than no page. It renders inside the portal
 * shell via the (authenticated) group, like 403, so it is gated the same way
 * as every other /portal route. Replace the body with the real article list
 * (or wire it to knowledge-base-service, which already models articles) when
 * that copy exists.
 */
import type { Metadata } from 'next';
import Link from 'next/link';
import { LifeBuoy } from 'lucide-react';
import { Button } from '@rocketcrm/ui';
import { EmptyLayout } from '@/components/layout/empty-layout';

export const metadata: Metadata = {
  title: 'Help',
};

export default function HelpPage() {
  return (
    <EmptyLayout
      icon={<LifeBuoy className="size-6 text-muted-foreground" />}
      title="Help centre"
      description="Guides and FAQs — including how timesheet marks qualify for salary release — are not published here yet. In the meantime your workspace administrator can answer questions about timesheets, approvals and salary dates."
      action={
        <div className="flex flex-wrap items-center justify-center gap-2">
          <Button asChild variant="outline">
            <Link href="/portal/timesheets">Back to timesheets</Link>
          </Button>
          <Button asChild variant="outline">
            <Link href="/portal/dashboard">Back to home</Link>
          </Button>
        </div>
      }
    />
  );
}
