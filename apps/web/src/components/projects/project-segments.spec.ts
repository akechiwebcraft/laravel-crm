import { PROJECT_SEGMENTS, segmentStatus } from './project-segments';

describe('segmentStatus', () => {
  it('maps "pending" to the on_hold status filter', () => {
    expect(segmentStatus('pending')).toBe('on_hold');
  });

  it('maps "past" to the completed status filter', () => {
    expect(segmentStatus('past')).toBe('completed');
  });

  it('maps "current" to no status filter (the service default)', () => {
    expect(segmentStatus('current')).toBeUndefined();
  });
});

describe('PROJECT_SEGMENTS', () => {
  it('lists exactly Current / Pending for Closure / Past, in that order', () => {
    expect(PROJECT_SEGMENTS.map((s) => s.key)).toEqual(['current', 'pending', 'past']);
  });
});
