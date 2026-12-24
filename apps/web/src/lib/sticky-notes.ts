/**
 * Sticky-notes domain — the Note model, colour labels, categories and pure
 * helpers. The full Sticky Notes module is a personal scratchpad persisted to
 * localStorage (no backend), so this is the single source of truth for its data
 * shape and is safe to import from client components.
 */

export interface StickyNote {
  id: string;
  text: string;
  /** Colour label key (see {@link NOTE_COLORS}). */
  color: string;
  /** Category label (see {@link NOTE_CATEGORIES}). */
  category: string;
  /** Progress status (see {@link NOTE_STATUSES}); older stored notes may lack it. */
  status?: string;
  archived: boolean;
  /** Sort position within the active board (for drag & drop). */
  order: number;
  /** Last-updated epoch ms. */
  updatedAt: number;
}

export interface NoteColor {
  key: string;
  label: string;
  /** Card surface classes (light + dark). */
  surface: string;
  /** Small swatch classes for the picker. */
  swatch: string;
}

export const NOTE_COLORS: NoteColor[] = [
  { key: 'amber', label: 'Amber', surface: 'bg-amber-100 text-amber-950 dark:bg-amber-300/15 dark:text-amber-100', swatch: 'bg-amber-300' },
  { key: 'sky', label: 'Sky', surface: 'bg-sky-100 text-sky-950 dark:bg-sky-300/15 dark:text-sky-100', swatch: 'bg-sky-300' },
  { key: 'emerald', label: 'Emerald', surface: 'bg-emerald-100 text-emerald-950 dark:bg-emerald-300/15 dark:text-emerald-100', swatch: 'bg-emerald-300' },
  { key: 'pink', label: 'Pink', surface: 'bg-pink-100 text-pink-950 dark:bg-pink-300/15 dark:text-pink-100', swatch: 'bg-pink-300' },
  { key: 'violet', label: 'Violet', surface: 'bg-violet-100 text-violet-950 dark:bg-violet-300/15 dark:text-violet-100', swatch: 'bg-violet-300' },
];

export const NOTE_CATEGORIES = ['General', 'Ideas', 'To-do', 'Follow-up', 'Personal'] as const;

/** Progress statuses shown as filter chips on the board. */
export const NOTE_STATUSES = ['Not Started', 'In-Progress', 'Completed'] as const;

/** A note's status, defaulting older notes to "Not Started". */
export function noteStatus(note: Pick<StickyNote, 'status'>): string {
  return note.status ?? 'Not Started';
}

export const NOTES_STORAGE_KEY = 'rocketcrm-portal-notes';

export function colorSurface(key: string): string {
  return (NOTE_COLORS.find((c) => c.key === key) ?? NOTE_COLORS[0]).surface;
}

/** Reorder helper for drag & drop — move item at `from` to `to` (immutable). */
export function reorder<T>(list: T[], from: number, to: number): T[] {
  if (from === to || from < 0 || to < 0 || from >= list.length || to >= list.length) return list;
  const next = [...list];
  const [moved] = next.splice(from, 1);
  next.splice(to, 0, moved);
  return next;
}

/** Re-number `order` to match array position (call after a reorder). */
export function renumber(notes: StickyNote[]): StickyNote[] {
  return notes.map((n, i) => (n.order === i ? n : { ...n, order: i }));
}
