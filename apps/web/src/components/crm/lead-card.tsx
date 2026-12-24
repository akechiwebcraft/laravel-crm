/**
 * A single lead card — used by the grid view. Links to the lead detail page.
 * Ported from apps/portal/src/components/crm/lead-card.tsx with one fix: the
 * source's href is a bare `/leads/:id`, correct in apps/portal (no basePath),
 * but apps/web sets `basePath: '/akechi-crm'` and this route lives under
 * `/portal` — real `<Link>` usage already folds basePath in automatically
 * (this file's history's own established gotcha), so only the `/portal`
 * segment needed adding by hand. Still 404s today, honestly, at the correct
 * forward-compatible path — the detail page is out of scope this pass.
 */
import Link from 'next/link';
import { Building2, Mail, TrendingUp } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@rocketcrm/ui';
import type { Lead } from '@rocketcrm/sdk';
import { formatCurrency, statusLabel } from '@/lib/format';
import { scoreTone } from '@/lib/crm-utils';
import { CrmStatusBadge } from './crm-status-badge';

export function LeadCard({ lead }: { lead: Lead }) {
  return (
    <Link href={`/portal/leads/${encodeURIComponent(lead.id)}`} className="group block h-full">
      <Card className="h-full gap-3 transition-colors group-hover:border-primary/40">
        <CardHeader>
          <div className="flex items-start justify-between gap-2">
            <CardTitle className="truncate text-base">{lead.name}</CardTitle>
            <CrmStatusBadge status={lead.status} />
          </div>
          {lead.company && (
            <p className="flex items-center gap-1 truncate text-sm text-muted-foreground">
              <Building2 className="size-3.5" aria-hidden="true" />
              {lead.company}
            </p>
          )}
        </CardHeader>
        <CardContent className="flex flex-col gap-3 text-sm">
          {lead.email && (
            <span className="flex items-center gap-1.5 truncate text-muted-foreground">
              <Mail className="size-3.5" aria-hidden="true" />
              {lead.email}
            </span>
          )}
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            {typeof lead.score === 'number' ? (
              <span className="flex items-center gap-1.5">
                <span className={`size-2 rounded-full ${scoreTone(lead.score)}`} aria-hidden="true" />
                Score {lead.score}
              </span>
            ) : (
              <span />
            )}
            {lead.value !== undefined && (
              <span className="flex items-center gap-1 font-medium text-foreground">
                <TrendingUp className="size-3.5" aria-hidden="true" />
                {formatCurrency(lead.value, lead.currency)}
              </span>
            )}
          </div>
          {lead.source && (
            <span className="text-xs text-muted-foreground">via {statusLabel(lead.source)}</span>
          )}
        </CardContent>
      </Card>
    </Link>
  );
}
