/**
 * Shared bulk-operation helper (doc 17). Every business service's
 * `POST /<entity>/bulk` route resolves a target id set (from an explicit
 * `ids[]` page-selection, or by re-resolving a `filter` for select-all-matching)
 * and applies a per-item mutation, collecting a partial-failure report rather
 * than failing all-or-nothing.
 */

import { ValidationException } from '../exceptions/domain.exception';

/** Hard ceiling on how many records a single bulk op may touch. */
export const BULK_MAX_ITEMS = 10_000;

export interface BulkRequest {
  /** Explicit ids (page selection). Mutually usable with `filter`. */
  ids?: string[];
  /** Filter to re-resolve server-side (select-all-matching). */
  filter?: Record<string, unknown>;
  /** When true, only return the resolved count for a confirm dialog. */
  dryRun?: boolean;
}

export interface BulkItemFailure {
  id: string;
  /** Stable machine code, e.g. NOT_FOUND / FORBIDDEN / CONFLICT. */
  code: string;
  message: string;
}

export interface BulkResult {
  total: number;
  succeeded: number;
  failed: number;
  failures: BulkItemFailure[];
  /** True when the resolved set was clamped to {@link BULK_MAX_ITEMS}. */
  capped: boolean;
}

export interface BulkDryRun {
  dryRun: true;
  matched: number;
  capped: boolean;
}

/**
 * Resolve the effective id set for a bulk request. Callers supply a
 * `resolveByFilter` that runs the service's own list query and returns matching
 * ids (already tenant-scoped). The result is de-duplicated and capped.
 */
export async function resolveBulkIds(
  req: BulkRequest,
  resolveByFilter: (filter: Record<string, unknown>) => Promise<string[]>,
): Promise<{ ids: string[]; capped: boolean }> {
  let ids: string[];
  if (req.ids && req.ids.length > 0) {
    ids = req.ids;
  } else if (req.filter) {
    ids = await resolveByFilter(req.filter);
  } else {
    throw new ValidationException('A bulk request requires either `ids` or `filter`.');
  }

  // De-dupe while preserving order.
  const seen = new Set<string>();
  const unique: string[] = [];
  for (const id of ids) {
    if (!seen.has(id)) {
      seen.add(id);
      unique.push(id);
    }
  }

  const capped = unique.length > BULK_MAX_ITEMS;
  return { ids: capped ? unique.slice(0, BULK_MAX_ITEMS) : unique, capped };
}

/** Error carrying a stable per-item code, so bulk failures report cleanly. */
export class BulkItemError extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = 'BulkItemError';
  }
}

function extractItemError(err: unknown): { code: string; message: string } {
  if (err instanceof BulkItemError) return { code: err.code, message: err.message };
  // DomainException-shaped (carries a `code` + HttpException `getResponse`).
  const anyErr = err as { code?: string; message?: string; getResponse?: () => unknown };
  if (anyErr && typeof anyErr.code === 'string') {
    return { code: anyErr.code, message: anyErr.message ?? 'Item failed' };
  }
  if (anyErr && typeof anyErr.getResponse === 'function') {
    const res = anyErr.getResponse() as { code?: string; message?: string };
    if (res && typeof res.code === 'string') {
      return { code: res.code, message: res.message ?? anyErr.message ?? 'Item failed' };
    }
  }
  return { code: 'INTERNAL_ERROR', message: anyErr?.message ?? 'Item failed' };
}

/**
 * Apply `perItem` to every id, collecting per-item failures. Never throws for
 * an individual item — a failure is recorded and the run continues, producing
 * a 207-style report `{ succeeded, failures[] }`.
 */
export async function runBulk(
  ids: string[],
  perItem: (id: string) => Promise<void>,
  options: { capped?: boolean } = {},
): Promise<BulkResult> {
  const failures: BulkItemFailure[] = [];
  let succeeded = 0;
  for (const id of ids) {
    try {
      await perItem(id);
      succeeded += 1;
    } catch (err) {
      const { code, message } = extractItemError(err);
      failures.push({ id, code, message });
    }
  }
  return {
    total: ids.length,
    succeeded,
    failed: failures.length,
    failures,
    capped: options.capped ?? false,
  };
}
