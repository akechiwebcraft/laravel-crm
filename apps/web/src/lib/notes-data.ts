/**
 * Server-side data access for `/portal/notes`'s initial render, through
 * `src/server/notes/notes.service.ts`'s `listNotes` (the same function
 * `GET /api/notes` itself calls), which reads the Laravel API.
 *
 * TOLERANT: resolves to an empty list on failure (or when signed out, which
 * shouldn't happen behind the `(authenticated)` layout) rather than
 * throwing. SERVER-ONLY (imports getSessionUser → next/headers).
 */
import type { Note as SdkNote } from '@rocketcrm/sdk';
import { getSessionUser } from './session';
import { listNotes, type Note } from '@/server/notes/notes.service';

/** The service returns `Date` fields; the board components expect `@rocketcrm/sdk`'s `Note` (ISO strings). */
function toSdkNote(n: Note): SdkNote {
  return {
    id: n.id,
    text: n.text,
    color: n.color,
    category: n.category,
    status: n.status,
    archived: n.archived,
    order: n.order,
    createdAt: n.createdAt.toISOString(),
    updatedAt: n.updatedAt.toISOString(),
  };
}

export async function loadNotes(includeArchived = false): Promise<SdkNote[]> {
  const user = await getSessionUser();
  if (!user) return [];
  try {
    const notes = await listNotes(user.tenantId, user.userId, includeArchived);
    return notes.map(toSdkNote);
  } catch {
    return [];
  }
}
