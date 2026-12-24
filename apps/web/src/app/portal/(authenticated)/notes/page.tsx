/**
 * Sticky Notes — a personal scratchpad board, server-persisted since doc 15
 * (ops-service's tenant+user-scoped `Note` model, now ported into
 * `@rocketcrm/db`). The board is a client island; this page just loads the
 * caller's notes (including archived, so the in-board toggle needs no extra
 * round-trip) and renders the titled panel around it.
 *
 * Ported from apps/portal/src/app/(portal)/notes/page.tsx.
 */
import type { Metadata } from 'next';
import { StickyBoard } from '@/components/notes/sticky-board';
import { loadNotes } from '@/lib/notes-data';

export const metadata: Metadata = { title: 'Sticky Notes' };

export default async function NotesPage() {
  const notes = await loadNotes(true);
  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-4 rounded-2xl bg-card p-4 shadow-sm sm:p-5">
      <div className="border-b pb-3">
        <h1 className="text-lg font-bold">Sticky Notes</h1>
        <p className="text-xs text-muted-foreground">
          A personal scratchpad, saved to your account.
        </p>
      </div>
      <StickyBoard notes={notes} />
    </div>
  );
}
