/**
 * Keyset (cursor) pagination helpers (doc 12) for hot, append-heavy lists —
 * audit logs, notifications — where offset pagination degrades and drifts under
 * concurrent inserts. The cursor is an opaque base64url blob of the last row's
 * `(createdAt, id)` keyset; decoding validates its shape and rejects tampering.
 * Ordering is always newest-first on `(createdAt DESC, id DESC)`, which the
 * `(tenantId, createdAt, id)` indexes serve in constant time per page.
 */
import { ValidationException } from '../exceptions/domain.exception';

export interface CursorMeta {
  /** Opaque cursor to fetch the next (older) page, or null at the end. */
  nextCursor: string | null;
  /** Whether another page exists after this one. */
  hasMore: boolean;
  /** Page size actually applied (post-clamp). */
  limit: number;
}

export interface Keyset {
  /** ISO-8601 createdAt of the boundary row. */
  createdAt: string;
  /** Row id — the tiebreaker that makes the keyset total-ordered. */
  id: string;
}

export const DEFAULT_CURSOR_LIMIT = 50;
export const MAX_CURSOR_LIMIT = 100;

/** Clamp a requested cursor page size into `[1, MAX_CURSOR_LIMIT]`. */
export function normalizeCursorLimit(limit?: number): number {
  const n = Math.floor(Number.isFinite(limit) ? (limit as number) : DEFAULT_CURSOR_LIMIT);
  return Math.min(MAX_CURSOR_LIMIT, Math.max(1, n));
}

export function encodeCursor(keyset: Keyset): string {
  return Buffer.from(JSON.stringify(keyset), 'utf8').toString('base64url');
}

/** Decode + validate a cursor; throws ValidationException on tamper/garbage. */
export function decodeCursor(cursor: string): Keyset {
  try {
    const parsed = JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8')) as Partial<Keyset>;
    if (
      parsed &&
      typeof parsed.createdAt === 'string' &&
      typeof parsed.id === 'string' &&
      !Number.isNaN(Date.parse(parsed.createdAt))
    ) {
      return { createdAt: parsed.createdAt, id: parsed.id };
    }
  } catch {
    /* fall through to the throw below */
  }
  throw new ValidationException('Invalid pagination cursor');
}

/**
 * Build the Prisma `where` clause fragment that selects rows strictly older than
 * a decoded cursor on the `(createdAt DESC, id DESC)` keyset. Returns `{}` for a
 * first page (no cursor). Spread this into the query's existing `where`.
 */
export function keysetWhereBefore(cursor: Keyset | null): Record<string, unknown> {
  if (!cursor) return {};
  const createdAt = new Date(cursor.createdAt);
  return {
    OR: [
      { createdAt: { lt: createdAt } },
      { AND: [{ createdAt }, { id: { lt: cursor.id } }] },
    ],
  };
}

/**
 * Given `limit+1` rows fetched in `(createdAt DESC, id DESC)` order, split off
 * the extra probe row and produce the page + cursor meta.
 */
export function buildCursorPage<T extends { id: string; createdAt: Date }>(
  rows: T[],
  limit: number,
): { items: T[]; cursor: CursorMeta } {
  const hasMore = rows.length > limit;
  const items = hasMore ? rows.slice(0, limit) : rows;
  const last = items[items.length - 1];
  const nextCursor =
    hasMore && last ? encodeCursor({ createdAt: last.createdAt.toISOString(), id: last.id }) : null;
  return { items, cursor: { nextCursor, hasMore, limit } };
}
