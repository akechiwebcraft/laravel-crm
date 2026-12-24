import { LEAD_SOURCES, LEAD_STATUSES, normalizeKey, scoreTone, withAll } from './crm-utils';

describe('normalizeKey', () => {
  it('lowercases and collapses spaces/hyphens to underscore', () => {
    expect(normalizeKey('In Progress')).toBe('in_progress');
    expect(normalizeKey('on-hold')).toBe('on_hold');
  });
});

describe('withAll', () => {
  it('prefixes the given options with an "all" sentinel, default label', () => {
    expect(withAll(LEAD_STATUSES)[0]).toEqual({ value: 'all', label: 'All' });
    expect(withAll(LEAD_STATUSES).length).toBe(LEAD_STATUSES.length + 1);
  });

  it('accepts a custom label', () => {
    expect(withAll(LEAD_SOURCES, 'All sources')[0]).toEqual({ value: 'all', label: 'All sources' });
  });
});

describe('scoreTone', () => {
  it('bands the score', () => {
    expect(scoreTone(90)).toBe('bg-success');
    expect(scoreTone(50)).toBe('bg-warning');
    expect(scoreTone(10)).toBe('bg-muted-foreground');
    expect(scoreTone(undefined)).toBe('bg-muted-foreground');
  });
});

describe('LEAD_STATUSES / LEAD_SOURCES', () => {
  it('are ported verbatim from apps/portal (status/source are free-form strings server-side, not a validated enum)', () => {
    expect(LEAD_STATUSES.map((s) => s.value)).toEqual([
      'new',
      'contacted',
      'qualified',
      'unqualified',
      'converted',
    ]);
    expect(LEAD_SOURCES.map((s) => s.value)).toEqual(['web', 'referral', 'event', 'outbound', 'partner']);
  });
});
