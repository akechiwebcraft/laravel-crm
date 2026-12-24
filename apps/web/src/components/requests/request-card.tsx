/**
 * A single internal-request card. Ported from
 * apps/portal/src/components/requests/request-card.tsx — the card links to
 * `/portal/project-requests/:id`, matching this pass's `/portal` branch
 * prefix. That detail route isn't ported yet (list-only this pass, see the
 * page's own comment — the source's detail view is a real approval-flow +
 * history screen, not a trivial wire-through), so the link 404s honestly at
 * the *correct* forward-compatible path today, the same "still 404s, but at
 * the right path" call this file's history has made for every list card so
 * far (Projects' `OpportunityCard`, second-pass entry fix #1).
 */
import Link from 'next/link';
import { Building2, CalendarDays } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle, cn } from '@rocketcrm/ui';
import type { ProjectRequest } from '@rocketcrm/sdk';
import { formatCurrency, formatDate } from '@/lib/format';
import { RequestStatusBadge } from './request-status-badge';

export function RequestCard({ request, className }: { request: ProjectRequest; className?: string }) {
  return (
    <Link href={`/portal/project-requests/${encodeURIComponent(request.id)}`} className="group block h-full">
      <Card className={cn('h-full gap-3 transition-colors group-hover:border-primary/40', className)}>
        <CardHeader>
          <div className="flex items-start justify-between gap-2">
            <CardTitle className="truncate text-base">{request.title}</CardTitle>
            <RequestStatusBadge status={request.status} />
          </div>
          {request.requestedBy && (
            <p className="truncate text-sm text-muted-foreground">Requested by {request.requestedBy}</p>
          )}
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          {request.description && (
            <p className="line-clamp-2 text-sm text-muted-foreground">{request.description}</p>
          )}
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
            {request.department && (
              <span className="flex items-center gap-1">
                <Building2 className="size-3.5" aria-hidden="true" />
                {request.department}
              </span>
            )}
            <span className="flex items-center gap-1">
              <CalendarDays className="size-3.5" aria-hidden="true" />
              {formatDate(request.createdAt)}
            </span>
            {typeof request.budget === 'number' && (
              <span className="ml-auto font-medium text-foreground">
                {formatCurrency(request.budget, request.currency)}
              </span>
            )}
          </div>
        </CardContent>
      </Card>
    </Link>
  );
}
