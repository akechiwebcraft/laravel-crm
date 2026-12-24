'use client';

/**
 * A single sticky note — inline-editable text, a colour-label picker, a category
 * select, and archive / restore / delete actions. Purely presentational: all
 * state changes flow up through callbacks to the board, which owns persistence.
 *
 * Ported verbatim from apps/portal/src/components/notes/sticky-note-card.tsx.
 */
import { Archive, ArchiveRestore, Trash2, GripVertical } from 'lucide-react';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  cn,
} from '@rocketcrm/ui';
import type { Note } from '@rocketcrm/sdk';
import { NOTE_CATEGORIES, NOTE_COLORS, NOTE_STATUSES, colorSurface } from '@/lib/sticky-notes';

export function StickyNoteCard({
  note,
  onChange,
  onColor,
  onCategory,
  onStatus,
  onArchive,
  onDelete,
  dragHandleProps,
}: {
  note: Note;
  onChange: (text: string) => void;
  onColor: (color: string) => void;
  onCategory: (category: string) => void;
  onStatus: (status: string) => void;
  onArchive: () => void;
  onDelete: () => void;
  /** Spread onto the grip icon (doc 14 `AccessibleBoard` drag handle) — the
   * card's own text/buttons stay ordinary pointer/keyboard targets. */
  dragHandleProps?: Record<string, unknown>;
}) {
  return (
    <div className={cn('group flex flex-col gap-2 rounded-lg p-3 shadow-xs', colorSurface(note.color))}>
      <div className="flex items-center justify-between">
        <span
          {...dragHandleProps}
          className="cursor-grab touch-none text-current/40 active:cursor-grabbing focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60 rounded"
          aria-label={dragHandleProps ? `Reorder “${note.text || 'note'}”` : undefined}
        >
          <GripVertical className="size-4" />
        </span>
        <div className="flex items-center gap-0.5 opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100">
          <button
            type="button"
            onClick={onArchive}
            aria-label={note.archived ? 'Restore note' : 'Archive note'}
            className="rounded p-1 hover:bg-black/10"
          >
            {note.archived ? <ArchiveRestore className="size-3.5" /> : <Archive className="size-3.5" />}
          </button>
          <button
            type="button"
            onClick={onDelete}
            aria-label="Delete note"
            className="rounded p-1 hover:bg-black/10"
          >
            <Trash2 className="size-3.5" />
          </button>
        </div>
      </div>

      <textarea
        value={note.text}
        onChange={(e) => onChange(e.target.value)}
        placeholder="Write something…"
        rows={4}
        className="w-full resize-none bg-transparent text-sm outline-none placeholder:opacity-60"
      />

      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1">
          {NOTE_COLORS.map((c) => (
            <button
              key={c.key}
              type="button"
              onClick={() => onColor(c.key)}
              aria-label={`Colour ${c.label}`}
              aria-pressed={note.color === c.key}
              className={cn(
                'size-4 rounded-full ring-offset-1 transition',
                c.swatch,
                note.color === c.key ? 'ring-2 ring-current' : 'opacity-70 hover:opacity-100',
              )}
            />
          ))}
        </div>

        <div className="flex items-center gap-1">
          <Select value={note.status} onValueChange={onStatus}>
            <SelectTrigger
              className="h-6 border-none bg-black/5 px-2 text-[0.625rem] dark:bg-white/10"
              aria-label="Note status"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {NOTE_STATUSES.map((value) => (
                <SelectItem key={value} value={value}>
                  {value}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Select value={note.category} onValueChange={onCategory}>
            <SelectTrigger
              className="h-6 border-none bg-black/5 px-2 text-[0.625rem] dark:bg-white/10"
              aria-label="Note category"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {NOTE_CATEGORIES.map((cat) => (
                <SelectItem key={cat} value={cat}>
                  {cat}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>
    </div>
  );
}
