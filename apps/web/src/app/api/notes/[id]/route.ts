/**
 * `PATCH /api/notes/:id` — update one of the caller's own notes.
 * `DELETE /api/notes/:id` — soft-delete one.
 *
 * Thin adapter over `src/server/notes/notes.service.ts`. See `api/notes/route.ts`
 * for why this uses `requireAuth: true` (self-scoped) rather than the
 * source's `ops.note.update`/`ops.note.delete` permission gate.
 */
import { NextResponse, type NextRequest } from 'next/server';
import { withAuth } from '@/server/shared/auth/with-auth';
import type { ApiResponse, AuthenticatedUser } from '@/lib/types';
import { removeNote, updateNote, type UpdateNoteInput } from '@/server/notes/notes.service';

function notFound(): NextResponse<ApiResponse<null>> {
  return NextResponse.json(
    { success: false, message: 'Note not found', data: null, errors: [{ code: 'NOT_FOUND', message: 'Note not found' }], meta: {} },
    { status: 404 },
  );
}

async function handlePatch(
  request: NextRequest,
  ctx: { params: Promise<{ id: string }> },
  user: AuthenticatedUser,
): Promise<NextResponse> {
  const { id } = await ctx.params;
  const body = (await request.json().catch(() => ({}))) as UpdateNoteInput;
  const note = await updateNote(user.tenantId, user.userId, id, body);
  if (!note) return notFound();
  return NextResponse.json({ success: true, message: 'OK', data: note, errors: [], meta: {} });
}

async function handleDelete(
  _request: NextRequest,
  ctx: { params: Promise<{ id: string }> },
  user: AuthenticatedUser,
): Promise<NextResponse> {
  const { id } = await ctx.params;
  const removed = await removeNote(user.tenantId, user.userId, id);
  if (!removed) return notFound();
  return new NextResponse(null, { status: 204 });
}

export const PATCH = withAuth(handlePatch, { requireAuth: true });
export const DELETE = withAuth(handleDelete, { requireAuth: true });
