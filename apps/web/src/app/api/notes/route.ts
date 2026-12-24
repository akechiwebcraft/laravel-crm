/**
 * `GET /api/notes` — the caller's own sticky notes.
 * `POST /api/notes` — create one.
 *
 * Thin adapter over `src/server/notes/notes.service.ts`. Mirrors
 * `services/ops-service`'s `notes.controller.ts` `list`/`create`, except
 * ownership (BFF equivalent of `requireAuth: true`, since notes are
 * self-scoped by design) rather than the source's coarser
 * `ops.note.read`/`ops.note.create` permission gate — every query is already
 * scoped to the caller's own tenant+user regardless.
 */
import { NextResponse, type NextRequest } from 'next/server';
import { withAuth } from '@/server/shared/auth/with-auth';
import type { ApiResponse, AuthenticatedUser } from '@/lib/types';
import { createNote, listNotes, type CreateNoteInput } from '@/server/notes/notes.service';

function ok<T>(data: T): NextResponse<ApiResponse<T>> {
  return NextResponse.json({ success: true, message: 'OK', data, errors: [], meta: {} });
}

async function handleGet(
  request: NextRequest,
  _ctx: unknown,
  user: AuthenticatedUser,
): Promise<NextResponse> {
  const { searchParams } = new URL(request.url);
  const items = await listNotes(user.tenantId, user.userId, searchParams.get('archived') === 'true');
  return ok({ items });
}

async function handlePost(
  request: NextRequest,
  _ctx: unknown,
  user: AuthenticatedUser,
): Promise<NextResponse> {
  const body = (await request.json().catch(() => ({}))) as CreateNoteInput;
  const note = await createNote(user.tenantId, user.userId, body);
  return NextResponse.json({ success: true, message: 'Note created', data: note, errors: [], meta: {} }, { status: 201 });
}

export const GET = withAuth(handleGet, { requireAuth: true });
export const POST = withAuth(handlePost, { requireAuth: true });
