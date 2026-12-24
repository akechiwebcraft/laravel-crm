import {
  applyFilters,
  channelsOf,
  groupByDate,
  isUnread,
  matchesSearch,
} from './notification-utils';
import type { Notification } from './types';

function n(overrides: Partial<Notification> = {}): Notification {
  return {
    id: 'n1',
    channel: 'email',
    subject: 'Hello',
    body: 'World',
    status: 'SENT',
    readAt: null,
    createdAt: '2026-09-29T00:00:00.000Z',
    ...overrides,
  };
}

describe('isUnread', () => {
  it('is unread when readAt is null', () => {
    expect(isUnread(n({ readAt: null }))).toBe(true);
  });

  it('is read once readAt is set, regardless of the delivery `status`', () => {
    // The real NotificationStatus enum (PENDING/SENT/FAILED/DEAD_LETTER) has
    // no 'read' value — only readAt tracks read state.
    expect(isUnread(n({ readAt: '2026-09-29T01:00:00.000Z', status: 'SENT' }))).toBe(false);
  });
});

describe('channelsOf', () => {
  it('returns distinct, sorted channels', () => {
    expect(channelsOf([n({ channel: 'sms' }), n({ channel: 'email' }), n({ channel: 'email' })])).toEqual([
      'email',
      'sms',
    ]);
  });
});

describe('matchesSearch', () => {
  it('matches case-insensitively across subject/body/channel', () => {
    expect(matchesSearch(n({ subject: 'Invoice Due' }), 'invoice')).toBe(true);
    expect(matchesSearch(n({ body: 'Your report is ready' }), 'REPORT')).toBe(true);
    expect(matchesSearch(n({ channel: 'push' }), 'push')).toBe(true);
    expect(matchesSearch(n(), 'nomatch')).toBe(false);
  });

  it('matches everything for an empty term', () => {
    expect(matchesSearch(n(), '')).toBe(true);
  });
});

describe('applyFilters', () => {
  const unread = n({ id: 'u1', readAt: null, channel: 'email' });
  const read = n({ id: 'r1', readAt: '2026-09-29T01:00:00.000Z', channel: 'sms' });
  const items = [unread, read];

  it('filters to unread only', () => {
    expect(applyFilters(items, { filter: 'unread', channel: 'all', search: '' })).toEqual([unread]);
  });

  it('filters to read only', () => {
    expect(applyFilters(items, { filter: 'read', channel: 'all', search: '' })).toEqual([read]);
  });

  it('filters by channel', () => {
    expect(applyFilters(items, { filter: 'all', channel: 'sms', search: '' })).toEqual([read]);
  });

  it('filters by search term', () => {
    expect(applyFilters(items, { filter: 'all', channel: 'all', search: 'World' })).toEqual(items);
    expect(applyFilters(items, { filter: 'all', channel: 'all', search: 'nomatch' })).toEqual([]);
  });
});

describe('groupByDate', () => {
  const now = new Date('2026-09-29T12:00:00.000Z').getTime();
  const dayMs = 86_400_000;

  it('buckets into Today / Yesterday / Earlier and drops empty buckets', () => {
    const today = n({ id: 'today', createdAt: new Date(now - 60_000).toISOString() });
    const yesterday = n({ id: 'yesterday', createdAt: new Date(now - dayMs).toISOString() });
    const earlier = n({ id: 'earlier', createdAt: new Date(now - dayMs * 5).toISOString() });

    const groups = groupByDate([today, yesterday, earlier], now);
    expect(groups.map((g) => g.key)).toEqual(['today', 'yesterday', 'earlier']);
    expect(groups.find((g) => g.key === 'today')?.items).toEqual([today]);
  });

  it('omits a bucket entirely when it has no items', () => {
    const today = n({ id: 'today', createdAt: new Date(now).toISOString() });
    const groups = groupByDate([today], now);
    expect(groups).toEqual([{ key: 'today', label: 'Today', items: [today] }]);
  });

  it('falls back an unparseable createdAt into Earlier rather than throwing', () => {
    const bad = n({ id: 'bad', createdAt: 'not-a-date' });
    const groups = groupByDate([bad], now);
    expect(groups).toEqual([{ key: 'earlier', label: 'Earlier', items: [bad] }]);
  });
});
