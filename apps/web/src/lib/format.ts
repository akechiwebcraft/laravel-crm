/**
 * Pure formatting helpers, ported from apps/portal/src/lib/format.ts as
 * needed (`timeAgo` for the Notification Center, `formatDate` for the
 * Projects list, `statusLabel` for the Tasks backlog list, `formatCurrency`
 * for the Project Requests list — add the rest of the source file only once
 * something in apps/web actually needs it, matching this collapse plan's
 * one-thing-at-a-time porting discipline). Kept side-effect free so it's
 * unit-testable, and distinct from `src/lib/marketing/format.ts`, which is
 * marketing-branch-scoped.
 */

/** Format an ISO date as e.g. "26 Jun 2026"; empty string for missing/invalid. */
export function formatDate(iso?: string | null): string {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString(undefined, { day: '2-digit', month: 'short', year: 'numeric' });
}

/** Title-case a snake/kebab-case status string, e.g. "in_review" -> "In review". */
export function statusLabel(status: string): string {
  const cleaned = status.replace(/[_-]+/g, ' ').trim().toLowerCase();
  return cleaned.charAt(0).toUpperCase() + cleaned.slice(1);
}

/** Format a number as currency (e.g. 45000 -> "$45,000"); "—" for missing/invalid. */
export function formatCurrency(value?: number, currency = 'USD'): string {
  if (value === undefined || value === null || Number.isNaN(value)) return '—';
  return new Intl.NumberFormat(undefined, {
    style: 'currency',
    currency,
    maximumFractionDigits: 0,
  }).format(value);
}

/** Relative "time ago" from an ISO timestamp, given a reference `now` (ms). */
export function timeAgo(iso: string, now: number): string {
  const then = new Date(iso).getTime();
  if (Number.isNaN(then)) return '';
  const diff = Math.max(0, now - then);
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `${days}d ago`;
  const months = Math.floor(days / 30);
  if (months < 12) return `${months}mo ago`;
  return `${Math.floor(months / 12)}y ago`;
}
