/**
 * Compact empty state for inside a widget — used whenever a data source has no
 * rows yet (or isn't wired to a backend). Keeps the dashboard honest: empty
 * means empty, never placeholder data.
 */
import * as React from 'react';
import { cn } from '@rocketcrm/ui';

export function WidgetEmpty({
  icon,
  message,
  hint,
  className,
}: {
  icon?: React.ReactNode;
  message: string;
  hint?: string;
  className?: string;
}) {
  return (
    <div
      className={cn(
        'flex h-full min-h-28 flex-col items-center justify-center gap-1 py-6 text-center',
        className,
      )}
    >
      {icon && <div className="text-muted-foreground">{icon}</div>}
      <p className="text-sm text-muted-foreground">{message}</p>
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}
