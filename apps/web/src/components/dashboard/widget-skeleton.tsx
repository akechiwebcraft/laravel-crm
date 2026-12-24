/**
 * Suspense fallback for async (server) widgets — a card-shaped skeleton so the
 * dashboard grid doesn't reflow as each widget streams in.
 */
import { Card, CardContent, CardHeader, Skeleton } from '@rocketcrm/ui';

export function WidgetSkeleton({ rows = 3, className }: { rows?: number; className?: string }) {
  return (
    <Card className={className}>
      <CardHeader>
        <Skeleton className="h-4 w-32" />
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {Array.from({ length: rows }).map((_, i) => (
          <Skeleton key={i} className="h-9 w-full" />
        ))}
      </CardContent>
    </Card>
  );
}
