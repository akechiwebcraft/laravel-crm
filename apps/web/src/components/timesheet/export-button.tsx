'use client';

/**
 * Export / Download — turns the currently-loaded entries into a CSV and
 * downloads it client-side (no server round-trip, no fetch). Disabled when
 * there's nothing to export.
 *
 * Ported verbatim from apps/portal/src/components/timesheet/export-button.tsx.
 * Included this pass (unlike `backdated-request.tsx`, which is deferred —
 * see the timesheets page's own comment) because it's a genuinely trivial
 * wire-through: it needs no new endpoint or infra, only the `entries` array
 * the week view already loads via `loadEntries()`.
 */
import { Download } from 'lucide-react';
import { Button } from '@rocketcrm/ui';
import type { TimesheetEntry } from '@rocketcrm/sdk';

function toCsv(entries: TimesheetEntry[]): string {
  const header = ['Date', 'Project', 'Task', 'Hours', 'Billable', 'Note'];
  const escape = (v: unknown) => {
    const s = String(v ?? '');
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const rows = entries.map((e) =>
    [e.date?.slice(0, 10), e.projectName ?? '', e.taskName ?? '', e.hours, e.billable ? 'yes' : 'no', e.note ?? '']
      .map(escape)
      .join(','),
  );
  return [header.join(','), ...rows].join('\n');
}

export function ExportButton({
  entries,
  filename = 'timesheet.csv',
  iconOnly = false,
}: {
  entries: TimesheetEntry[];
  filename?: string;
  /** Render as the design's compact dark square icon button. */
  iconOnly?: boolean;
}) {
  const download = () => {
    const blob = new Blob([toCsv(entries)], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  if (iconOnly) {
    return (
      <Button
        size="icon"
        onClick={download}
        disabled={entries.length === 0}
        aria-label="Download timesheet export"
        className="size-9 rounded-lg"
      >
        <Download className="size-4" aria-hidden="true" />
      </Button>
    );
  }

  return (
    <Button variant="outline" size="sm" onClick={download} disabled={entries.length === 0}>
      <Download className="size-4" />
      Export CSV
    </Button>
  );
}
