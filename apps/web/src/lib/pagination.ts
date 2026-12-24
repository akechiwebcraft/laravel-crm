/**
 * Pure `?size=` param parsing (doc 12) — used by server list pages before
 * calling a loader. No 'use client': shared by server components directly.
 * Ported verbatim from apps/portal/src/lib/pagination.ts.
 */
export function parsePageSizeParam(raw: string | undefined, fallback: number): number {
  const parsed = Number.parseInt(raw ?? '', 10);
  return Number.isFinite(parsed) && parsed > 0 ? Math.min(100, parsed) : fallback;
}
