/**
 * Shared chrome for every dashboard widget: a Card with a compact title row
 * (icon + title + optional action) and a content area. Presentational and
 * server-safe — widgets compose it.
 */
import * as React from 'react';
import {
  Card,
  CardAction,
  CardContent,
  CardHeader,
  CardTitle,
  cn,
} from '@rocketcrm/ui';

export interface WidgetCardProps {
  title: React.ReactNode;
  icon?: React.ReactNode;
  action?: React.ReactNode;
  className?: string;
  contentClassName?: string;
  children: React.ReactNode;
}

export function WidgetCard({
  title,
  icon,
  action,
  className,
  contentClassName,
  children,
}: WidgetCardProps) {
  return (
    <Card className={cn('flex flex-col gap-4 py-4', className)}>
      <CardHeader className="px-4">
        <CardTitle className="flex items-center gap-2 text-sm font-semibold">
          {icon}
          {title}
        </CardTitle>
        {action && <CardAction>{action}</CardAction>}
      </CardHeader>
      <CardContent className={cn('flex-1 px-4', contentClassName)}>{children}</CardContent>
    </Card>
  );
}
