/**
 * Activity Chart widget — events per day over the last week, derived live from
 * the audit service. Server component: loads the series, then defers rendering
 * to the client chart (recharts is client-only).
 */
import { BarChart3 } from 'lucide-react';
import { loadActivitySeries } from '@/lib/dashboard-data';
import { WidgetCard } from '../widget-card';
import { WidgetEmpty } from '../widget-empty';
import { ActivityChartClient } from './activity-chart-client';

export async function ActivityChart() {
  const series = await loadActivitySeries(7);
  const hasData = series.some((point) => point.events > 0);

  return (
    <WidgetCard
      title="Activity this week"
      icon={<BarChart3 className="size-4 text-muted-foreground" />}
    >
      {hasData ? (
        <ActivityChartClient data={series} />
      ) : (
        <WidgetEmpty
          icon={<BarChart3 className="size-5" />}
          message="No activity recorded yet"
          hint="Audited events over the last 7 days will chart here."
        />
      )}
    </WidgetCard>
  );
}
