'use client';

/**
 * Sticky Notes widget — a compact view onto the same server-persisted notes
 * as the full /notes board (doc 15; previously a second, independent
 * localStorage copy under its own key — that duplication is gone). Shows the
 * caller's most recent non-archived notes; "View all" links to the full board
 * for filtering, categories, and archive management.
 */
import * as React from 'react';
import Link from 'next/link';
import { StickyNote, Plus, X } from 'lucide-react';
import { Button, cn } from '@rocketcrm/ui';
import type { Note } from '@rocketcrm/sdk';
import { api } from '@/lib/api-client';
import { colorSurface } from '@/lib/sticky-notes';
import { WidgetCard } from '../widget-card';
import { WidgetEmpty } from '../widget-empty';

const WIDGET_LIMIT = 4;

export function StickyNotes() {
  const [notes, setNotes] = React.useState<Note[]>([]);
  const [loaded, setLoaded] = React.useState(false);

  React.useEffect(() => {
    let cancelled = false;
    api
      .get<{ items: Note[] }>('/notes')
      .then((res) => {
        if (cancelled || !res.data) return;
        setNotes(res.data.items.slice(0, WIDGET_LIMIT));
      })
      .catch(() => {
        /* honest empty state on failure */
      })
      .finally(() => {
        if (!cancelled) setLoaded(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const addNote = async () => {
    const res = await api.post<Note>('/notes', {});
    if (!res.data) return;
    setNotes((prev) => [res.data!, ...prev].slice(0, WIDGET_LIMIT));
  };

  const updateNote = (id: string, text: string) => {
    setNotes((prev) => prev.map((n) => (n.id === id ? { ...n, text } : n)));
    void api.patch(`/notes/${encodeURIComponent(id)}`, { text });
  };

  const removeNote = (id: string) => {
    setNotes((prev) => prev.filter((n) => n.id !== id));
    void api.del(`/notes/${encodeURIComponent(id)}`);
  };

  return (
    <WidgetCard
      title="Sticky notes"
      icon={<StickyNote className="size-4 text-muted-foreground" />}
      action={
        <div className="flex items-center gap-1">
          <Button variant="ghost" size="sm" className="h-7 gap-1 px-2 text-xs" onClick={() => void addNote()}>
            <Plus className="size-3.5" />
            Add
          </Button>
          <Button asChild variant="ghost" size="sm" className="h-7 px-2 text-xs">
            <Link href="/portal/notes">View all</Link>
          </Button>
        </div>
      }
    >
      {loaded && notes.length === 0 ? (
        <WidgetEmpty
          icon={<StickyNote className="size-5" />}
          message="No notes yet"
          hint="Add a note — it's saved to your account."
        />
      ) : (
        <div className="grid grid-cols-2 gap-2">
          {notes.map((note) => (
            <div key={note.id} className={cn('group relative rounded-md p-2', colorSurface(note.color))}>
              <button
                type="button"
                onClick={() => removeNote(note.id)}
                aria-label="Delete note"
                className="absolute right-1 top-1 rounded p-0.5 opacity-0 transition-opacity hover:bg-black/10 group-hover:opacity-100"
              >
                <X className="size-3.5" />
              </button>
              <textarea
                value={note.text}
                onChange={(e) => updateNote(note.id, e.target.value)}
                placeholder="Write something…"
                rows={3}
                className="w-full resize-none bg-transparent text-xs outline-none placeholder:opacity-60"
              />
            </div>
          ))}
        </div>
      )}
    </WidgetCard>
  );
}
