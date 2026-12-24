'use client';

/**
 * Client chart renderer for the activity widget. Recharts is client-only, so
 * the server widget loads the (real, audit-derived) series and hands it here.
 */
import { Area, AreaChart, CartesianGrid, XAxis } from 'recharts';
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from '@rocketcrm/ui/chart';
import type { ActivityPoint } from '@/lib/dashboard-data';

const config = {
  events: { label: 'Events', color: 'var(--chart-1)' },
} satisfies ChartConfig;

/** Short weekday label from an ISO date (e.g. "2026-06-26" → "Fri"). */
function weekday(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso.slice(5);
  return date.toLocaleDateString(undefined, { weekday: 'short' });
}

export function ActivityChartClient({ data }: { data: ActivityPoint[] }) {
  const points = data.map((p) => ({ ...p, label: weekday(p.day) }));

  return (
    <ChartContainer config={config} className="h-44 w-full">
      <AreaChart accessibilityLayer data={points} margin={{ left: 4, right: 8, top: 8 }}>
        <CartesianGrid vertical={false} />
        <XAxis dataKey="label" tickLine={false} axisLine={false} tickMargin={8} />
        <ChartTooltip content={<ChartTooltipContent />} />
        <Area
          dataKey="events"
          type="monotone"
          stroke="var(--color-events)"
          fill="var(--color-events)"
          fillOpacity={0.15}
          strokeWidth={2}
        />
      </AreaChart>
    </ChartContainer>
  );
}
