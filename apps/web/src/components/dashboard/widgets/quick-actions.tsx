'use client';

/**
 * Quick Actions — the other widget the 2026-09-29 dashboard port left out
 * (see onboarding-widget.tsx's comment; same missing `usePalette()`/
 * `useRbac()` dependency, now wired up the same way).
 *
 * apps/portal/src/components/dashboard/widgets/quick-actions.tsx lists five
 * actions: "Search" (real here too) plus four that `router.push` to
 * `/projects`, `/timesheets`, `/project-requests`, `/employees` — none of
 * which have a ported page in apps/web yet (confirmed: `src/app/portal/`
 * only has `login/` and `(authenticated)/dashboard/` — see
 * docs/MASTER_PROGRESS.md). Linking to any of them would 404 every time,
 * which is exactly the "hardcoded stub disguised as real" the task warns
 * against, so they're left out rather than pointed at dead routes. `ACTIONS`
 * keeps the same `{ key, label, icon, href, permission }` shape the source
 * uses (rather than being collapsed to a one-off) specifically so restoring
 * an action is a one-line addition once its target page is ported — copy the
 * entry straight back out of the source file, no shape changes needed:
 *
 *   { key: 'new-project', label: 'New project', icon: FolderPlus, href: '/portal/projects', permission: 'project.read' },
 *   { key: 'log-time', label: 'Log time', icon: Clock, href: '/portal/timesheets', permission: 'timesheet.read' },
 *   { key: 'new-request', label: 'New request', icon: FilePlus2, href: '/portal/project-requests', permission: 'project.request' },
 *   { key: 'add-employee', label: 'Add employee', icon: UserPlus, href: '/portal/employees', permission: 'employee.read' },
 *
 * (note the `/portal` prefix each now needs — see the href-prefix fix noted
 * in the task report for the dashboard's other, already-shipped widgets.)
 */
import { useRouter } from 'next/navigation';
import { Zap, Search, type LucideIcon } from 'lucide-react';
import { Button } from '@rocketcrm/ui';
import { usePalette } from '@/components/providers/command-palette-provider';
import { useRbac } from '@/components/providers/use-rbac';
import { WidgetCard } from '../widget-card';

interface Action {
  key: string;
  label: string;
  icon: LucideIcon;
  href?: string;
  permission?: string;
  onClick?: 'search';
}

const ACTIONS: Action[] = [{ key: 'search', label: 'Search', icon: Search, onClick: 'search' }];

export function QuickActions() {
  const router = useRouter();
  const { openPalette } = usePalette();
  const { can } = useRbac();

  const visible = ACTIONS.filter((a) => !a.permission || can(a.permission));

  return (
    <WidgetCard title="Quick actions" icon={<Zap className="size-4 text-muted-foreground" />}>
      <div className="grid grid-cols-2 gap-2">
        {visible.map((action) => {
          const Icon = action.icon;
          return (
            <Button
              key={action.key}
              variant="outline"
              className="h-auto flex-col gap-1.5 py-3"
              onClick={() => (action.onClick === 'search' ? openPalette() : router.push(action.href!))}
            >
              <Icon className="size-4" aria-hidden="true" />
              <span className="text-xs font-medium">{action.label}</span>
            </Button>
          );
        })}
      </div>
    </WidgetCard>
  );
}
