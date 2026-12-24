'use client';

/**
 * "Not Submitted" weekly entry editor, matching the design: a collapsible week
 * header (date range, column labels, running HH:MM/target chip) over one row
 * per day — date + billability pill, HH/MM selects, Major Task select and a
 * description textarea, with per-day +/- row controls. Weekend rows appear on
 * demand. Save as Draft / Submit for Approval post through the BFF via the
 * SDK proxy (`POST /api/timesheets`, see `src/app/api/timesheets/route.ts`)
 * with honest inline feedback when the backend isn't there yet.
 *
 * Ported near-verbatim from apps/portal/src/components/timesheet/week-editor.tsx.
 * `api.post('/timesheets', ...)` resolves to `${BASE_PATH}/api/timesheets`
 * here (api-client.ts's baseURL), which is a new route this pass adds — it
 * didn't exist before because nothing wrote timesheets from apps/web yet.
 */
import * as React from 'react';
import { useRouter } from 'next/navigation';
import { CalendarDays, ChevronUp, Minus, Plus } from 'lucide-react';
import {
  Button,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Textarea,
  cn,
} from '@rocketcrm/ui';
import { api, ClientApiError } from '@/lib/api-client';
import type { TimesheetEntry } from '@rocketcrm/sdk';
import { isWeekend } from '@/lib/dates';

const MAJOR_TASKS = [
  'Client Meeting',
  'Internal Discussion',
  'Development',
  'Code Review',
  'Documentation',
  'Testing',
  'Deployment',
  'Training',
  'Support',
];

const HH = Array.from({ length: 13 }, (_, i) => String(i).padStart(2, '0'));
const MM = ['00', '15', '30', '45'];

interface Row {
  key: string;
  date: string;
  hh: string;
  mm: string;
  task: string;
  note: string;
}

function newKey(): string {
  return globalThis.crypto?.randomUUID?.() ?? `r_${Math.random().toString(36).slice(2)}`;
}

function rowsFromEntries(days: string[], entries: TimesheetEntry[]): Row[] {
  const rows: Row[] = [];
  for (const day of days) {
    const existing = entries.filter((entry) => entry.date?.slice(0, 10) === day);
    if (existing.length === 0) {
      rows.push({ key: newKey(), date: day, hh: '00', mm: '00', task: '', note: '' });
    } else {
      for (const entry of existing) {
        const whole = Math.floor(entry.hours);
        const minutes = Math.round((entry.hours - whole) * 60);
        rows.push({
          key: newKey(),
          date: day,
          hh: String(Math.min(whole, 12)).padStart(2, '0'),
          mm: String(minutes - (minutes % 15)).padStart(2, '0'),
          task: entry.taskName ?? '',
          note: entry.note ?? '',
        });
      }
    }
  }
  return rows;
}

function formatDayLabel(iso: string): string {
  const [year, month, day] = iso.split('-');
  return `${day}-${month}-${year}`;
}

function formatRange(days: string[]): string {
  const fmt = (iso: string) =>
    new Date(`${iso}T00:00:00.000Z`).toLocaleDateString(undefined, {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      timeZone: 'UTC',
    });
  return `${fmt(days[0])} - ${fmt(days[days.length - 1])}`;
}

export function WeekEditor({
  days,
  entries,
  projectId,
  projectName,
  targetHours,
}: {
  /** Seven ISO days, Monday → Sunday. */
  days: string[];
  entries: TimesheetEntry[];
  projectId?: string;
  projectName?: string;
  targetHours: number;
}) {
  const router = useRouter();
  const weekdays = React.useMemo(() => days.filter((day) => !isWeekend(day)), [days]);
  const [rows, setRows] = React.useState<Row[]>(() => rowsFromEntries(weekdays, entries));
  const [weekendShown, setWeekendShown] = React.useState(false);
  const [collapsed, setCollapsed] = React.useState(false);
  const [busy, setBusy] = React.useState<'draft' | 'submit' | null>(null);
  const [message, setMessage] = React.useState<{ tone: 'ok' | 'err'; text: string } | null>(null);

  const totalMinutes = rows.reduce((sum, row) => sum + Number(row.hh) * 60 + Number(row.mm), 0);
  const totalLabel = `${String(Math.floor(totalMinutes / 60)).padStart(2, '0')}:${String(totalMinutes % 60).padStart(2, '0')}`;
  const targetLabel = `${String(targetHours).padStart(2, '0')}:00`;

  const update = (key: string, patch: Partial<Row>) =>
    setRows((prev) => prev.map((row) => (row.key === key ? { ...row, ...patch } : row)));

  const addRow = (date: string, afterKey: string) =>
    setRows((prev) => {
      const index = prev.findIndex((row) => row.key === afterKey);
      const next = [...prev];
      next.splice(index + 1, 0, { key: newKey(), date, hh: '00', mm: '00', task: '', note: '' });
      return next;
    });

  const removeRow = (key: string) =>
    setRows((prev) => {
      const target = prev.find((row) => row.key === key);
      if (!target) return prev;
      // Keep at least one row per day.
      if (prev.filter((row) => row.date === target.date).length <= 1) return prev;
      return prev.filter((row) => row.key !== key);
    });

  const addWeekend = () => {
    if (weekendShown) return;
    setWeekendShown(true);
    setRows((prev) => [
      ...prev,
      ...days
        .filter((day) => isWeekend(day))
        .map((day) => ({ key: newKey(), date: day, hh: '00', mm: '00', task: '', note: '' })),
    ]);
  };

  const persist = async (submit: boolean) => {
    setBusy(submit ? 'submit' : 'draft');
    setMessage(null);
    try {
      const payload = {
        periodStart: days[0],
        periodEnd: days[days.length - 1],
        projectId,
        status: submit ? 'submitted' : 'draft',
        entries: rows
          .filter((row) => Number(row.hh) + Number(row.mm) > 0 || row.task || row.note.trim())
          .map((row) => ({
            date: row.date,
            hours: Number(row.hh) + Number(row.mm) / 60,
            taskName: row.task || undefined,
            note: row.note.trim() || undefined,
          })),
      };
      await api.post('/timesheets', payload);
      setMessage({
        tone: 'ok',
        text: submit ? 'Timesheet submitted for approval.' : 'Draft saved.',
      });
      router.refresh();
    } catch (err) {
      setMessage({
        tone: 'err',
        text: err instanceof ClientApiError ? err.message : 'Could not save the timesheet.',
      });
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="flex flex-col">
      {/* Week header */}
      <div className="grid grid-cols-[1fr_auto] items-center gap-2 border-b bg-muted/40 px-4 py-3 sm:grid-cols-[minmax(11rem,1.2fr)_minmax(7rem,0.8fr)_minmax(9rem,1fr)_2fr_auto]">
        <span className="flex items-center gap-2 text-sm font-semibold">
          <CalendarDays className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
          {formatRange(days.slice(0, weekendShown ? 7 : 5))}
        </span>
        <span className="hidden text-center text-sm font-semibold sm:block">
          Total Hours
          <br />
          <span className="text-xs font-medium text-muted-foreground">HH&ensp;MM</span>
        </span>
        <span className="hidden text-sm font-semibold sm:block">Major Task</span>
        <span className="hidden text-sm font-semibold sm:block">Description</span>
        <span className="flex items-center gap-2 justify-self-end">
          <span className="rounded-lg border bg-card px-2.5 py-1.5 text-sm">
            <strong>{totalLabel}</strong>
            <span className="text-muted-foreground">/{targetLabel} Hrs</span>
          </span>
          <button
            type="button"
            onClick={() => setCollapsed((prev) => !prev)}
            aria-label={collapsed ? 'Expand week' : 'Collapse week'}
            aria-expanded={!collapsed}
            className="rounded-md p-1 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          >
            <ChevronUp className={cn('size-4 transition-transform', collapsed && 'rotate-180')} />
          </button>
        </span>
      </div>

      {/* Day rows */}
      {!collapsed && (
        <div className="flex flex-col divide-y">
          {rows.map((row) => (
            <div
              key={row.key}
              className="grid grid-cols-1 items-start gap-3 px-4 py-4 max-[400px]:mx-2 max-[400px]:my-1.5 max-[400px]:rounded-lg max-[400px]:border max-[400px]:px-3 max-[400px]:py-3 sm:grid-cols-[minmax(11rem,1.2fr)_minmax(7rem,0.8fr)_minmax(9rem,1fr)_2fr_auto]"
            >
              <div className="flex flex-col items-start gap-1.5 pt-1">
                <span className="text-sm font-semibold">{formatDayLabel(row.date)}</span>
                {isWeekend(row.date) && (
                  <span className="rounded-md bg-muted px-2 py-0.5 text-xs font-medium">Weekend</span>
                )}
                <span className="rounded-md bg-success-soft px-2 py-0.5 text-xs font-medium text-success-soft-foreground">
                  Billable &amp; non-critical
                </span>
              </div>

              <div className="flex items-center gap-1.5 max-[400px]:flex-col max-[400px]:items-stretch max-[400px]:gap-2">
                <div className="flex flex-col gap-1 max-[400px]:w-full">
                  <span className="hidden text-[0.625rem] font-medium text-muted-foreground max-[400px]:block">
                    Hours
                  </span>
                  <Select value={row.hh} onValueChange={(value) => update(row.key, { hh: value })}>
                    <SelectTrigger className="w-[4.25rem] max-[400px]:w-full" aria-label="Hours">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {HH.map((value) => (
                        <SelectItem key={value} value={value}>
                          {value}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="flex flex-col gap-1 max-[400px]:w-full">
                  <span className="hidden text-[0.625rem] font-medium text-muted-foreground max-[400px]:block">
                    Minutes
                  </span>
                  <Select value={row.mm} onValueChange={(value) => update(row.key, { mm: value })}>
                    <SelectTrigger className="w-[4.25rem] max-[400px]:w-full" aria-label="Minutes">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {MM.map((value) => (
                        <SelectItem key={value} value={value}>
                          {value}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <Select value={row.task} onValueChange={(value) => update(row.key, { task: value })}>
                <SelectTrigger className="w-full" aria-label="Major task">
                  <SelectValue placeholder="Select" />
                </SelectTrigger>
                <SelectContent>
                  {MAJOR_TASKS.map((task) => (
                    <SelectItem key={task} value={task}>
                      {task}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>

              <Textarea
                value={row.note}
                onChange={(event) => update(row.key, { note: event.target.value })}
                rows={2}
                aria-label={`Description for ${formatDayLabel(row.date)}`}
                className="min-h-16 resize-y"
              />

              <div className="flex items-center gap-1.5 pt-1">
                <button
                  type="button"
                  onClick={() => addRow(row.date, row.key)}
                  aria-label={`Add another entry for ${formatDayLabel(row.date)}`}
                  className="flex size-7 items-center justify-center rounded-full bg-brand-soft text-brand transition-colors hover:bg-accent"
                >
                  <Plus className="size-4" />
                </button>
                {rows.filter((other) => other.date === row.date).length > 1 && (
                  <button
                    type="button"
                    onClick={() => removeRow(row.key)}
                    aria-label={`Remove this entry for ${formatDayLabel(row.date)}`}
                    className="flex size-7 items-center justify-center rounded-full bg-brand-soft text-brand transition-colors hover:bg-accent"
                  >
                    <Minus className="size-4" />
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Footer actions */}
      <div className="flex flex-wrap items-center justify-end gap-2 border-t px-4 py-3">
        <div className="mr-auto flex min-w-0 flex-col gap-0.5">
          {message && (
            <p
              role="status"
              className={cn('text-sm', message.tone === 'ok' ? 'text-success' : 'text-destructive')}
            >
              {message.text}
            </p>
          )}
          {projectName && (
            <span className="truncate text-xs text-muted-foreground">
              Logging against <strong>{projectName}</strong>
            </span>
          )}
        </div>
        <Button variant="outline" onClick={addWeekend} disabled={weekendShown}>
          Add Weekend Timesheet
        </Button>
        <Button variant="outline" onClick={() => persist(false)} loading={busy === 'draft'}>
          Save as Draft
        </Button>
        <Button onClick={() => persist(true)} loading={busy === 'submit'} disabled={totalMinutes === 0}>
          Submit for Approval
        </Button>
      </div>
    </div>
  );
}
