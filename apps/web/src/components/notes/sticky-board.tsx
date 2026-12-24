'use client';

/**
 * Sticky Notes board — a personal scratchpad in the Projectile panel style,
 * server-persisted since doc 15 (ops-service's tenant+user-scoped `Note`
 * model, now ported into `@rocketcrm/db`). Supports create, inline edit,
 * delete, archive/restore, colour labels, categories and drag-&-drop
 * reordering (`AccessibleBoard`, doc 14).
 *
 * Ported from apps/portal/src/components/notes/sticky-board.tsx with two
 * real differences from what's actually built here, not silently:
 *
 * 1. No localStorage→server migration effect: that one-time upgrade path was
 *    for apps/portal's own pre-doc-15 users, who might still have notes under
 *    `NOTES_STORAGE_KEY` in their browser. apps/web is a new app with no such
 *    users and no code path that ever wrote to that key (confirmed: nothing
 *    in apps/web reads or writes `NOTES_STORAGE_KEY` outside this file not
 *    existing before now), so there is nothing to migrate.
 *
 * 2. No bulk `PATCH /notes/reorder`: apps/web's `notes.service.ts` only
 *    ported per-note `updateNote` (which does accept an `order` field) — its
 *    own comment says reordering the WHOLE board was deliberately left for
 *    "the full /notes board" pass, i.e. this one. Rather than add a new bulk
 *    endpoint for a personal-scratchpad-sized list, `persistOrder` below
 *    sends one `PATCH /notes/:id` (real, already-supported) per note whose
 *    `order` field actually changed — real persistence, just N small writes
 *    instead of one big one, an acceptable trade for a board scoped to one
 *    user's own notes.
 *
 * A genuine bug was found while porting reorder, not preserved: the source's
 * `moveNote` re-orders the local `notes` ARRAY (splice in/out) but never
 * updates each note's `order` FIELD — and `visible` sorts by that field, so
 * the very next render silently discards the drag the instant the optimistic
 * state commits (caught by writing sticky-board.spec.tsx, not by
 * inspection — the same "caught while writing the spec" pattern this file's
 * own history keeps citing). `withSequentialOrder` below re-numbers every
 * note's `order` to match its new array position before `setNotes`, both
 * fixing the visual no-op and giving `persistOrder` a real, computed diff to
 * send. apps/portal's own `sticky-board.tsx` has the identical defect and is
 * unchanged by this pass (out of scope for this app).
 */
import * as React from 'react';
import { useRouter } from 'next/navigation';
import { Plus } from 'lucide-react';
import {
  AccessibleBoard,
  Button,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  cn,
} from '@rocketcrm/ui';
import type { Note } from '@rocketcrm/sdk';
import { api, ClientApiError } from '@/lib/api-client';
import { NOTE_CATEGORIES, NOTE_STATUSES } from '@/lib/sticky-notes';
import { StickyNoteCard } from './sticky-note-card';

/** Re-number `order` to match array position — a no-op per-note (returns the
 * same object) when it's already correct, so unaffected notes don't trigger
 * an unnecessary PATCH in `persistOrder`. */
function withSequentialOrder(list: Note[]): Note[] {
  return list.map((n, i) => (n.order === i ? n : { ...n, order: i }));
}

export function StickyBoard({ notes: initial }: { notes: Note[] }) {
  const router = useRouter();
  const [notes, setNotes] = React.useState<Note[]>(initial);
  const [category, setCategory] = React.useState('all');
  const [status, setStatus] = React.useState('all');
  const [showArchived, setShowArchived] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const patchNote = async (id: string, change: Record<string, unknown>) => {
    setError(null);
    const previous = notes;
    setNotes((prev) => prev.map((n) => (n.id === id ? { ...n, ...change } : n)));
    try {
      await api.patch(`/notes/${encodeURIComponent(id)}`, change);
    } catch (err) {
      setNotes(previous);
      setError(err instanceof ClientApiError ? err.message : 'Could not update the note');
      router.refresh();
    }
  };

  const textTimers = React.useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());
  const patchText = (id: string, text: string) => {
    setNotes((prev) => prev.map((n) => (n.id === id ? { ...n, text } : n)));
    const timers = textTimers.current;
    clearTimeout(timers.get(id));
    timers.set(
      id,
      setTimeout(() => {
        void api.patch(`/notes/${encodeURIComponent(id)}`, { text }).catch(() => router.refresh());
      }, 400),
    );
  };

  /** Sends one `PATCH /notes/:id` per note whose `order` actually changed
   * between `previous` and `next` — see this file's own header comment for
   * why there's no bulk reorder endpoint to call instead. */
  const persistOrder = (previous: Note[], next: Note[]) => {
    const previousOrder = new Map(previous.map((n) => [n.id, n.order]));
    const changed = next.filter((n) => previousOrder.get(n.id) !== n.order);
    if (changed.length === 0) return;
    void Promise.all(
      changed.map((n) => api.patch(`/notes/${encodeURIComponent(n.id)}`, { order: n.order })),
    ).catch(() => router.refresh());
  };

  const addNote = async () => {
    setError(null);
    try {
      const res = await api.post<Note>('/notes', {
        text: '',
        category: category === 'all' ? 'General' : category,
        status: status === 'all' ? 'Not Started' : status,
      });
      if (!res.data) return;
      // New notes are created appended at the end (server-assigned `order`)
      // but shown first — `withSequentialOrder` reconciles every note's
      // `order` field to its new (unshifted) position so the visible sort
      // and the persisted order agree.
      const next = withSequentialOrder([res.data, ...notes]);
      setNotes(next);
      persistOrder(notes, next);
    } catch (err) {
      setError(err instanceof ClientApiError ? err.message : 'Could not create the note');
    }
  };

  const removeNote = async (id: string) => {
    setError(null);
    const previous = notes;
    const next = notes.filter((n) => n.id !== id);
    setNotes(next);
    try {
      await api.del(`/notes/${encodeURIComponent(id)}`);
    } catch (err) {
      setNotes(previous);
      setError(err instanceof ClientApiError ? err.message : 'Could not delete the note');
    }
  };

  const visible = notes
    .filter((n) => (showArchived ? n.archived : !n.archived))
    .filter((n) => category === 'all' || n.category === category)
    .filter((n) => status === 'all' || n.status === status)
    .sort((a, b) => a.order - b.order);

  /** Reorder (doc 14, `AccessibleBoard`). `toIndex` is a position within the
   * currently-*visible* (filtered) list; resolve it to the target note's
   * identity, then reorder the full `notes` array around that identity so
   * hidden (filtered-out/archived) notes keep their relative position. */
  const moveNote = (id: string, _toColumn: string, toIndex: number) => {
    const from = notes.findIndex((n) => n.id === id);
    if (from === -1) return;
    const target = visible[toIndex] ?? visible[visible.length - 1];
    const to = target ? notes.findIndex((n) => n.id === target.id) : notes.length - 1;
    if (to === -1 || to === from) return;
    const spliced = [...notes];
    const [moved] = spliced.splice(from, 1);
    spliced.splice(to, 0, moved);
    const next = withSequentialOrder(spliced);
    setNotes(next);
    persistOrder(notes, next);
  };

  const archivedCount = notes.filter((n) => n.archived).length;

  return (
    <div className="flex flex-col gap-4">
      {error && <p className="px-1 text-sm text-destructive">{error}</p>}

      {/* View Notes / Add Notes — the design's two big segments */}
      <div className="grid grid-cols-2 overflow-hidden rounded-lg border">
        <button
          type="button"
          className="bg-info px-4 py-2.5 text-sm font-semibold text-info-foreground"
          aria-current="true"
        >
          View Notes
        </button>
        <button
          type="button"
          onClick={() => void addNote()}
          className="border-l bg-card px-4 py-2.5 text-sm font-semibold text-foreground/80 transition-colors hover:bg-muted"
        >
          Add Notes
        </button>
      </div>

      {/* Status chips + secondary filters */}
      <div className="flex flex-wrap items-center gap-2">
        {['all', ...NOTE_STATUSES].map((value) => (
          <button
            key={value}
            type="button"
            onClick={() => setStatus(value)}
            aria-pressed={status === value}
            className={cn(
              'rounded-md border px-3 py-1.5 text-sm font-medium transition-colors',
              status === value
                ? 'border-info bg-info text-info-foreground'
                : 'bg-card text-foreground/75 hover:bg-muted',
            )}
          >
            {value === 'all' ? 'All' : value}
          </button>
        ))}

        <div className="ml-auto flex items-center gap-2">
          <Select value={category} onValueChange={setCategory}>
            <SelectTrigger className="h-9 w-40" aria-label="Filter by category">
              <SelectValue placeholder="Category" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All categories</SelectItem>
              {NOTE_CATEGORIES.map((c) => (
                <SelectItem key={c} value={c}>
                  {c}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button
            variant={showArchived ? 'default' : 'outline'}
            size="sm"
            onClick={() => setShowArchived((s) => !s)}
          >
            {showArchived ? 'Showing archived' : `Archived (${archivedCount})`}
          </Button>
        </div>
      </div>

      {visible.length === 0 ? (
        <div className="flex flex-col items-center gap-4 py-24">
          <p className="text-3xl font-semibold text-muted-foreground">No Data Found</p>
          {!showArchived && (
            <Button onClick={() => void addNote()}>
              <Plus className="size-4" />
              New note
            </Button>
          )}
        </div>
      ) : showArchived ? (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {visible.map((note) => (
            <StickyNoteCard
              key={note.id}
              note={note}
              onChange={(text) => patchText(note.id, text)}
              onColor={(color) => void patchNote(note.id, { color })}
              onCategory={(cat) => void patchNote(note.id, { category: cat })}
              onStatus={(next) => void patchNote(note.id, { status: next })}
              onArchive={() => void patchNote(note.id, { archived: !note.archived })}
              onDelete={() => void removeNote(note.id)}
            />
          ))}
        </div>
      ) : (
        <AccessibleBoard<Note>
          variant="list"
          columns={[{ key: 'notes', label: 'Notes' }]}
          itemsByColumn={{ notes: visible }}
          getItemId={(n) => n.id}
          getItemLabel={(n) => n.text || 'Untitled note'}
          onMove={moveNote}
          listClassName="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4"
          renderCard={(note, dragHandle) => (
            <StickyNoteCard
              note={note}
              onChange={(text) => patchText(note.id, text)}
              onColor={(color) => void patchNote(note.id, { color })}
              onCategory={(cat) => void patchNote(note.id, { category: cat })}
              onStatus={(next) => void patchNote(note.id, { status: next })}
              onArchive={() => void patchNote(note.id, { archived: !note.archived })}
              onDelete={() => void removeNote(note.id)}
              dragHandleProps={dragHandle}
            />
          )}
        />
      )}
    </div>
  );
}
