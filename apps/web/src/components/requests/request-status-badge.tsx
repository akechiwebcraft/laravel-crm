/**
 * Request status pill — maps a request status to a semantic Badge variant.
 * Ported verbatim from apps/portal/src/components/requests/request-status-badge.tsx.
 */
import { Badge, type BadgeProps } from '@rocketcrm/ui';
import { statusLabel } from '@/lib/format';

const VARIANT: Record<string, BadgeProps['variant']> = {
  draft: 'outline',
  submitted: 'info',
  in_review: 'warning',
  pending: 'warning',
  approved: 'success',
  rejected: 'destructive',
  cancelled: 'secondary',
};

function normalize(status: string): string {
  return status.replace(/[\s-]+/g, '_').toLowerCase();
}

export function RequestStatusBadge({ status, className }: { status: string; className?: string }) {
  const variant = VARIANT[normalize(status)] ?? 'secondary';
  return (
    <Badge variant={variant} className={className}>
      {statusLabel(status)}
    </Badge>
  );
}
