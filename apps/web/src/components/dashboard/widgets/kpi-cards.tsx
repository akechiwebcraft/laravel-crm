/**
 * KPI Cards — a row of headline metrics. Values come from live sources where
 * they exist (notifications, audit) and render as "—" where the backend module
 * isn't wired yet. No fabricated numbers.
 */
import { CircleDollarSign, FileClock, Bell, Activity, type LucideIcon } from 'lucide-react';
import { Card } from '@rocketcrm/ui';
import { loadKpis } from '@/lib/dashboard-data';

const ICONS: Record<string, LucideIcon> = {
  projects: CircleDollarSign,
  approvals: FileClock,
  notifications: Bell,
  activity: Activity,
};

export async function KpiCards() {
  const kpis = await loadKpis();

  return (
    <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
      {kpis.map((kpi) => {
        const Icon = ICONS[kpi.key] ?? Activity;
        return (
          <Card key={kpi.key} className="gap-2 p-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                {kpi.label}
              </span>
              <Icon className="size-4 text-muted-foreground" aria-hidden="true" />
            </div>
            <span className="text-2xl font-semibold tabular-nums">
              {kpi.value === null ? '—' : kpi.value.toLocaleString()}
            </span>
          </Card>
        );
      })}
    </div>
  );
}
