/**
 * Pure date-range helpers, ported from apps/portal/src/lib/dates.ts as needed
 * by the pages that actually call them — `toISODate`/`parseISODate`/
 * `weekRange`/`isWeekend` for `/portal/timesheets`' week view; `monthGrid`/
 * `addMonths`/`dayOfMonth`/`inMonth`/`monthLabel` added alongside
 * `/portal/calendar` (the Timesheets Calendar month grid — see that page's
 * own comment for why it's a timesheet view, not a generic calendar). ISO
 * date keys (YYYY-MM-DD) are used throughout so they're stable across the
 * server/client boundary. The source file also has `shortDay`/`addDays`,
 * used only by the backdated-request dialog — still deferred (see the
 * timesheets page's own comment), so still not ported, matching `format.ts`'s
 * one-thing-at-a-time discipline: add only what's actually called.
 */
const DAY_MS = 24 * 60 * 60 * 1000;

export function toISODate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/** Parse an ISO date (YYYY-MM-DD) into a UTC Date, or `fallback` if invalid. */
export function parseISODate(value: string | undefined, fallback: Date): Date {
  if (!value) return fallback;
  const date = new Date(`${value}T00:00:00.000Z`);
  return Number.isNaN(date.getTime()) ? fallback : date;
}

export interface WeekRange {
  start: string;
  end: string;
  /** Seven ISO date keys, Monday → Sunday. */
  days: string[];
}

/** The Monday-anchored week containing `anchor`. */
export function weekRange(anchor: Date): WeekRange {
  const d = new Date(Date.UTC(anchor.getUTCFullYear(), anchor.getUTCMonth(), anchor.getUTCDate()));
  const dow = (d.getUTCDay() + 6) % 7; // Mon=0 … Sun=6
  const monday = new Date(d.getTime() - dow * DAY_MS);
  const days = Array.from({ length: 7 }, (_, i) => toISODate(new Date(monday.getTime() + i * DAY_MS)));
  return { start: days[0], end: days[6], days };
}

export function isWeekend(iso: string): boolean {
  const dow = new Date(`${iso}T00:00:00.000Z`).getUTCDay();
  return dow === 0 || dow === 6;
}

export interface MonthGrid {
  start: string;
  end: string;
  monthIndex: number;
  year: number;
  /** Calendar cells (Mon-aligned) covering the month; each is an ISO date. */
  weeks: string[][];
}

/** A Monday-aligned month grid (6 rows x 7 cols) for `anchor`. */
export function monthGrid(anchor: Date): MonthGrid {
  const year = anchor.getUTCFullYear();
  const monthIndex = anchor.getUTCMonth();
  const firstOfMonth = new Date(Date.UTC(year, monthIndex, 1));
  const lastOfMonth = new Date(Date.UTC(year, monthIndex + 1, 0));
  const leading = (firstOfMonth.getUTCDay() + 6) % 7;
  const gridStart = new Date(firstOfMonth.getTime() - leading * DAY_MS);

  const weeks: string[][] = [];
  for (let w = 0; w < 6; w += 1) {
    const row: string[] = [];
    for (let d = 0; d < 7; d += 1) {
      row.push(toISODate(new Date(gridStart.getTime() + (w * 7 + d) * DAY_MS)));
    }
    weeks.push(row);
  }
  return {
    start: toISODate(firstOfMonth),
    end: toISODate(lastOfMonth),
    monthIndex,
    year,
    weeks,
  };
}

export function addMonths(iso: string, months: number): string {
  const d = new Date(`${iso}T00:00:00.000Z`);
  return toISODate(new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + months, 1)));
}

export function dayOfMonth(iso: string): number {
  return new Date(`${iso}T00:00:00.000Z`).getUTCDate();
}

export function inMonth(iso: string, monthIndex: number): boolean {
  return new Date(`${iso}T00:00:00.000Z`).getUTCMonth() === monthIndex;
}

export function monthLabel(year: number, monthIndex: number): string {
  return new Date(Date.UTC(year, monthIndex, 1)).toLocaleDateString(undefined, {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });
}
