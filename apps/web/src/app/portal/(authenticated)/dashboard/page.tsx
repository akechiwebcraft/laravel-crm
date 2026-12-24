/**
 * Dashboard — the collapse plan's first ported /portal page (see
 * docs/MASTER_PROGRESS.md's 2026-09-29 entry). Ported from
 * apps/portal/src/app/(portal)/dashboard/page.tsx. Now living under the
 * `(authenticated)` route group — see that group's layout.tsx for why.
 *
 * A composition of independent, data-driven widgets — no widget holds
 * fabricated data: each fetches live where a backend exists (notifications,
 * audit, notes) and shows an honest empty state otherwise, matching the
 * source page's own stated policy. Async (server) widgets each stream behind
 * their own Suspense boundary so a slow source never blocks the rest of the
 * grid.
 *
 * `OnboardingWidget` and `QuickActions` — left out of the 2026-09-29 pass
 * because they depend on client-side session/RBAC/command-palette providers
 * that didn't exist in apps/web yet — are now wired in (this pass built that
 * app shell: src/components/providers/*, src/app/portal/(authenticated)/
 * layout.tsx). Both are trimmed relative to their apps/portal source, each
 * for a stated reason rather than silently — see their own file comments.
 */
import { Suspense } from 'react';
import type { Metadata } from 'next';
import { LayoutDashboard } from 'lucide-react';
import { PageHeader } from '@rocketcrm/ui';
import { getSessionUser } from '@/lib/session';

import { WidgetSkeleton } from '@/components/dashboard/widget-skeleton';
import { OnboardingWidget } from '@/components/dashboard/widgets/onboarding-widget';
import { KpiCards } from '@/components/dashboard/widgets/kpi-cards';
import { QuickActions } from '@/components/dashboard/widgets/quick-actions';
import { ProjectsSummary } from '@/components/dashboard/widgets/projects-summary';
import { TodaysTasks } from '@/components/dashboard/widgets/todays-tasks';
import { RecentActivities } from '@/components/dashboard/widgets/recent-activities';
import { PendingApprovals } from '@/components/dashboard/widgets/pending-approvals';
import { MyTimesheet } from '@/components/dashboard/widgets/my-timesheet';
import { RecentProjects } from '@/components/dashboard/widgets/recent-projects';
import { ActivityChart } from '@/components/dashboard/widgets/activity-chart';
import { NotificationsWidget } from '@/components/dashboard/widgets/notifications-widget';
import { CalendarWidget } from '@/components/dashboard/widgets/calendar-widget';
import { StickyNotes } from '@/components/dashboard/widgets/sticky-notes';
import { AiAssistant } from '@/components/dashboard/widgets/ai-assistant';

export const metadata: Metadata = {
  title: 'Dashboard',
};

export default async function DashboardPage() {
  const user = await getSessionUser();
  const greetingName = user?.firstName || user?.email?.split('@')[0] || 'there';

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        icon={<LayoutDashboard className="size-5" />}
        title={`Welcome, ${greetingName}`}
        description="Your workspace at a glance."
      />

      {/* useSearchParams (the ?welcome=1 first-run trigger) requires a
          Suspense boundary around any client component that calls it,
          or the whole page opts into client-side rendering at build time. */}
      <Suspense fallback={null}>
        <OnboardingWidget />
      </Suspense>

      {/* KPI row */}
      <Suspense fallback={<WidgetSkeleton rows={1} />}>
        <KpiCards />
      </Suspense>

      {/* Main 3-column grid; widgets span columns to balance the layout. */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <Suspense fallback={<WidgetSkeleton className="lg:col-span-2" />}>
          <div className="lg:col-span-2">
            <ActivityChart />
          </div>
        </Suspense>

        <NotificationsWidget />

        <Suspense fallback={<WidgetSkeleton className="lg:col-span-2" />}>
          <div className="lg:col-span-2">
            <ProjectsSummary />
          </div>
        </Suspense>

        <QuickActions />

        <Suspense fallback={<WidgetSkeleton />}>
          <TodaysTasks />
        </Suspense>

        <Suspense fallback={<WidgetSkeleton />}>
          <PendingApprovals />
        </Suspense>

        <Suspense fallback={<WidgetSkeleton />}>
          <MyTimesheet />
        </Suspense>

        <Suspense fallback={<WidgetSkeleton className="lg:col-span-2" />}>
          <div className="lg:col-span-2">
            <RecentActivities />
          </div>
        </Suspense>

        <CalendarWidget />

        <Suspense fallback={<WidgetSkeleton className="lg:col-span-2" />}>
          <div className="lg:col-span-2">
            <RecentProjects />
          </div>
        </Suspense>

        <StickyNotes />

        <div className="lg:col-span-3">
          <AiAssistant />
        </div>
      </div>
    </div>
  );
}
