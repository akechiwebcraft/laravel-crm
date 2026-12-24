/**
 * Shared project-segment constants and helpers for the Projects list. Ported
 * verbatim from apps/portal/src/components/projects/project-segments.ts.
 *
 * Kept in a plain (non-`'use client'`) module so server components — the
 * Projects page — can import the `PROJECT_SEGMENTS` array and `segmentStatus`
 * helper as real values, while the client toolbar imports them too.
 */
export const PROJECT_SEGMENTS = [
  { key: 'current', label: 'Current' },
  { key: 'pending', label: 'Pending for Closure' },
  { key: 'past', label: 'Past' },
] as const;

export type ProjectSegment = (typeof PROJECT_SEGMENTS)[number]['key'];

/** Map a segment to the Project Service status filter. */
export function segmentStatus(segment: ProjectSegment): string | undefined {
  if (segment === 'pending') return 'on_hold';
  if (segment === 'past') return 'completed';
  return undefined;
}
