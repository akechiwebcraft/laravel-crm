import { render, screen, fireEvent } from '@testing-library/react';
import { LeadTable } from './lead-table';
import type { Lead } from '@rocketcrm/sdk';

const push = jest.fn();
const replace = jest.fn();
let currentParams = new URLSearchParams();
jest.mock('next/navigation', () => ({
  useRouter: () => ({ push, replace }),
  usePathname: () => '/portal/leads',
  useSearchParams: () => currentParams,
}));

function lead(overrides: Partial<Lead> = {}): Lead {
  return {
    id: 'l1',
    name: 'Ada Lovelace',
    status: 'new',
    ...overrides,
  };
}

describe('LeadTable', () => {
  beforeEach(() => {
    push.mockReset();
    replace.mockReset();
    currentParams = new URLSearchParams();
  });

  it('renders a row per lead with name/company, status, source, score, value and owner', () => {
    render(
      <LeadTable
        leads={[lead({ company: 'Acme Corp', source: 'referral', score: 82, value: 45000, ownerName: 'Jane Doe' })]}
      />,
    );
    expect(screen.getByText('Ada Lovelace')).toBeInTheDocument();
    expect(screen.getByText('Acme Corp')).toBeInTheDocument();
    expect(screen.getByText('Referral')).toBeInTheDocument();
    expect(screen.getByText('82')).toBeInTheDocument();
    expect(screen.getByText('$45,000')).toBeInTheDocument();
    expect(screen.getByText('Jane Doe')).toBeInTheDocument();
  });

  it('falls back to "—" for owner and email when absent', () => {
    render(<LeadTable leads={[lead()]} />);
    expect(screen.getAllByText('—').length).toBeGreaterThan(0);
  });

  it('navigates to /portal/leads/:id on row click (still 404s — detail page is out of scope this pass)', () => {
    render(<LeadTable leads={[lead()]} />);
    fireEvent.click(screen.getByText('Ada Lovelace').closest('tr')!);
    expect(push).toHaveBeenCalledWith('/portal/leads/l1');
  });

  it('marks name/score/value columns sortable via aria-sort, matching crm-service\'s SORTABLE allowlist', () => {
    render(<LeadTable leads={[lead()]} />);
    const headers = screen.getAllByRole('columnheader');
    const byName = (label: string) => headers.find((h) => h.textContent?.includes(label));
    expect(byName('Lead')).toHaveAttribute('aria-sort', 'none');
    expect(byName('Score')).toHaveAttribute('aria-sort', 'none');
    expect(byName('Value')).toHaveAttribute('aria-sort', 'none');
    // Status/Source/Owner are not in crm-service's SORTABLE set and must not
    // claim to sort (doc 12) — they render as plain header text.
    expect(byName('Status')).not.toHaveAttribute('aria-sort');
    expect(byName('Source')).not.toHaveAttribute('aria-sort');
    expect(byName('Owner')).not.toHaveAttribute('aria-sort');
  });

  it('reads the current ?sort= as the server sort state', () => {
    currentParams = new URLSearchParams('sort=-value');
    render(<LeadTable leads={[lead()]} />);
    const headers = screen.getAllByRole('columnheader');
    const value = headers.find((h) => h.textContent?.includes('Value'));
    expect(value).toHaveAttribute('aria-sort', 'descending');
  });

  it('renders no selection checkboxes — the bulk-action layer is not ported', () => {
    render(<LeadTable leads={[lead()]} />);
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
  });
});
