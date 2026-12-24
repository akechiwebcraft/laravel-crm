/**
 * CRM status pill — maps lead / contact / company status keys to a semantic
 * Badge variant. Tolerant of unknown statuses (falls back to neutral).
 * Ported verbatim from apps/portal/src/components/crm/crm-status-badge.tsx;
 * the contact/company keys in `VARIANT` are kept even though only leads are
 * ported so far — this component is the shared status pill the Contacts/
 * Companies passes will reuse without needing to touch it again.
 */
import { Badge, type BadgeProps } from '@rocketcrm/ui';
import { statusLabel } from '@/lib/format';
import { normalizeKey } from '@/lib/crm-utils';

const VARIANT: Record<string, BadgeProps['variant']> = {
  // Leads
  new: 'info',
  contacted: 'secondary',
  qualified: 'success',
  unqualified: 'outline',
  converted: 'success',
  // Contacts
  active: 'success',
  inactive: 'outline',
  lead: 'info',
  // Companies
  prospect: 'secondary',
  customer: 'success',
  partner: 'info',
  churned: 'destructive',
};

export function CrmStatusBadge({ status, className }: { status?: string; className?: string }) {
  if (!status) return null;
  const variant = VARIANT[normalizeKey(status)] ?? 'secondary';
  return (
    <Badge variant={variant} className={className}>
      {statusLabel(status)}
    </Badge>
  );
}
