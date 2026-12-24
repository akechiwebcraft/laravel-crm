/**
 * Personal sticky notes, backed by the Laravel API (`/notes`). Notes are
 * private to their owner there too: Laravel scopes every call to the
 * caller's own notes in their workspace, so the tenant/user arguments the
 * callers pass are only carried for the existing signatures.
 *
 * Translations between this app's shapes and Laravel's:
 * - status: "Not Started" / "In-Progress" / "Completed" here,
 *   NOT_STARTED / IN_PROGRESS / DONE there;
 * - `order` here is Laravel's `position`;
 * - Laravel lists archived and active notes separately, so "include
 *   archived" asks for both.
 * Deleting is Laravel's delete (its own audit trail records it).
 */
import { LaravelError, laravel } from '../laravel/client';

/** The note shape the routes and loaders return (dates as `Date`, like the Prisma rows they replaced). */
export interface Note {
  id: string;
  tenantId: string;
  userId: string;
  text: string;
  color: string;
  category: string;
  status: string;
  archived: boolean;
  order: number;
  createdAt: Date;
  updatedAt: Date;
  deletedAt: Date | null;
}

export interface CreateNoteInput {
  text?: string;
  color?: string;
  category?: string;
  status?: string;
}

export interface UpdateNoteInput {
  text?: string;
  color?: string;
  category?: string;
  status?: string;
  archived?: boolean;
  order?: number;
}

interface LaravelNote {
  id: string;
  text: string | null;
  color: string;
  category: string;
  status: string;
  archived: boolean;
  position: number;
  createdAt: string | null;
  updatedAt: string | null;
}

const STATUS_TO_LARAVEL: Record<string, string> = {
  'not started': 'not_started',
  'in-progress': 'in_progress',
  'in progress': 'in_progress',
  completed: 'done',
  done: 'done',
};

const STATUS_FROM_LARAVEL: Record<string, string> = {
  not_started: 'Not Started',
  in_progress: 'In-Progress',
  done: 'Completed',
};

function toLaravelStatus(status: string | undefined): string | undefined {
  if (status === undefined) return undefined;
  return STATUS_TO_LARAVEL[status.trim().toLowerCase()] ?? status;
}

function toNote(tenantId: string, userId: string, n: LaravelNote): Note {
  const updatedAt = n.updatedAt ? new Date(n.updatedAt) : new Date();
  return {
    id: n.id,
    tenantId,
    userId,
    text: n.text ?? '',
    color: n.color,
    category: n.category,
    status: STATUS_FROM_LARAVEL[n.status] ?? n.status,
    archived: n.archived,
    order: n.position,
    createdAt: n.createdAt ? new Date(n.createdAt) : updatedAt,
    updatedAt,
    deletedAt: null,
  };
}

function body(input: UpdateNoteInput): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  if (input.text !== undefined) out.text = input.text;
  if (input.color !== undefined) out.color = input.color;
  if (input.category !== undefined) out.category = input.category;
  if (input.status !== undefined) out.status = toLaravelStatus(input.status);
  if (input.archived !== undefined) out.archived = input.archived;
  if (input.order !== undefined) out.order = input.order;
  return out;
}

export async function listNotes(tenantId: string, userId: string, includeArchived: boolean): Promise<Note[]> {
  const active = await laravel<LaravelNote[]>('notes', { query: { archived: false } });
  const archived = includeArchived ? await laravel<LaravelNote[]>('notes', { query: { archived: true } }) : [];
  return [...active, ...archived].map((n) => toNote(tenantId, userId, n)).sort((a, b) => a.order - b.order);
}

export async function createNote(tenantId: string, userId: string, input: CreateNoteInput): Promise<Note> {
  const created = await laravel<LaravelNote>('notes', { method: 'POST', body: { text: '', ...body(input) } });
  return toNote(tenantId, userId, created);
}

export async function updateNote(
  tenantId: string,
  userId: string,
  id: string,
  input: UpdateNoteInput,
): Promise<Note | null> {
  try {
    const note = await laravel<LaravelNote>(`notes/${encodeURIComponent(id)}`, { method: 'PATCH', body: body(input) });
    return toNote(tenantId, userId, note);
  } catch (error) {
    if (error instanceof LaravelError && error.status === 404) return null;
    throw error;
  }
}

export async function removeNote(_tenantId: string, _userId: string, id: string): Promise<boolean> {
  try {
    await laravel(`notes/${encodeURIComponent(id)}`, { method: 'DELETE' });
    return true;
  } catch (error) {
    if (error instanceof LaravelError && error.status === 404) return false;
    throw error;
  }
}
