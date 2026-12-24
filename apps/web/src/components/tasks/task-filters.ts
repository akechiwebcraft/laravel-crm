/**
 * Task filter shape + URL parsing, kept deliberately OUT of
 * `task-filter-bar.tsx`.
 *
 * `readTaskFilters` is pure and is called by the Tasks page, which is a
 * server component. `task-filter-bar.tsx` is `'use client'`, and in the App
 * Router every export of a client module becomes a client reference: calling
 * one from the server throws at request time
 * ("Attempted to call readTaskFilters() from the server but readTaskFilters is
 * on the client"), which is exactly how /portal/tasks came to 500 in
 * production while every other portal page was fine. Type-only imports are
 * erased at compile time, so `TaskFilterState` alone crossing the boundary was
 * harmless — the runtime call was not.
 *
 * So the pure pieces live here, with no `'use client'` pragma, and are shared
 * by the server page and the client bar alike. Anything added here must stay
 * free of hooks, browser globals and React imports.
 */

/** Boolean flags, in the order they appear in the filter popover. */
export const FLAGS = [
  { key: 'overdue', label: 'Overdue only', hint: 'Past due and not completed' },
  { key: 'blocked', label: 'Blocked only', hint: 'Waiting on an unfinished dependency' },
  { key: 'watching', label: "I'm watching", hint: 'Tasks you follow' },
  { key: 'subtasks', label: 'Include subtasks', hint: 'Flatten the hierarchy into the list' },
  { key: 'archived', label: 'Archived', hint: 'Show deleted tasks instead of live ones' },
] as const;

export type FlagKey = (typeof FLAGS)[number]['key'];

export interface TaskFilterState {
  q: string;
  assignee: string;
  priority: string;
  labels: string;
  flags: Record<FlagKey, boolean>;
}

export function readTaskFilters(get: (key: string) => string | undefined): TaskFilterState {
  return {
    q: get('q') ?? '',
    assignee: get('assignee') ?? 'all',
    priority: get('priority') ?? 'all',
    labels: get('labels') ?? '',
    flags: FLAGS.reduce(
      (acc, f) => ({ ...acc, [f.key]: get(f.key) === '1' }),
      {} as Record<FlagKey, boolean>,
    ),
  };
}
