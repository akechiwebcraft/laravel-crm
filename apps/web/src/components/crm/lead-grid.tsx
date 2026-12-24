/** Grid view — responsive grid of lead cards. Ported verbatim from
 * apps/portal/src/components/crm/lead-grid.tsx. */
import type { Lead } from '@rocketcrm/sdk';
import { LeadCard } from './lead-card';

export function LeadGrid({ leads }: { leads: Lead[] }) {
  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
      {leads.map((lead) => (
        <LeadCard key={lead.id} lead={lead} />
      ))}
    </div>
  );
}
