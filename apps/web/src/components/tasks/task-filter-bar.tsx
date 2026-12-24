'use client';

/**
 * The task filter surface, ported verbatim from
 * apps/portal/src/components/tasks/task-filter-bar.tsx. Every control maps
 * 1:1 to a filter task-service actually implements (`ListTasksQueryDto`), and
 * all state lives in the URL — matching this pass's read-only scope, since
 * that's exactly what a plain page-load already needs (no client mutation
 * added). `labels`/`assignee`/the flag popover are part of the source's core
 * filter surface (not a doc-30-W6 add-on the way `TasksSavedViews`/
 * `TaskImportButton`/the bulk-action bar are — see the Tasks page's own
 * comment for that split), so they're kept in full rather than trimmed to
 * just `q`.
 *
 * Deliberately NOT a `FilterBuilder` (as used on the CRM lists): that widget
 * offers AND/OR groups over arbitrary fields, and task-service's list endpoint
 * takes flat, typed params. Rendering a builder here would let a user compose
 * a query the server silently flattens.
 */
import * as React from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { Search, SlidersHorizontal, X } from 'lucide-react';
import {
  Badge,
  Button,
  Checkbox,
  Input,
  Label,
  Popover,
  PopoverContent,
  PopoverTrigger,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@rocketcrm/ui';

/** Mirrors the `TaskPriority` enum; `all` clears the param. */
const PRIORITIES = [
  { value: 'all', label: 'Any priority' },
  { value: 'urgent', label: 'Urgent' },
  { value: 'high', label: 'High' },
  { value: 'medium', label: 'Medium' },
  { value: 'low', label: 'Low' },
];

const ASSIGNEES = [
  { value: 'all', label: 'Anyone' },
  { value: 'me', label: 'Assigned to me' },
];

/**
 * The filter shape and its URL parser live in `./task-filters` (no
 * `'use client'`), because the Tasks server component calls `readTaskFilters`
 * directly — every export of a client module is a client reference, so
 * calling one from the server throws at request time. See that file's header.
 */
import { FLAGS, type FlagKey, type TaskFilterState } from './task-filters';

export function TaskFilterBar({ filters }: { filters: TaskFilterState }) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [open, setOpen] = React.useState(false);
  const [search, setSearch] = React.useState(filters.q);

  // Keep the input in step when the URL changes from elsewhere (chip removal,
  // browser back). Adjusted during render rather than in an effect — the
  // React-documented way to reset state on a prop change, and it avoids the
  // cascading re-render an effect would cause.
  const [lastQ, setLastQ] = React.useState(filters.q);
  if (filters.q !== lastQ) {
    setLastQ(filters.q);
    setSearch(filters.q);
  }

  const push = React.useCallback(
    (mutate: (sp: URLSearchParams) => void) => {
      const sp = new URLSearchParams(params.toString());
      mutate(sp);
      sp.delete('page');
      router.replace(sp.toString() ? `${pathname}?${sp}` : pathname, { scroll: false });
    },
    [params, pathname, router],
  );

  const setParam = (key: string, value: string | null) =>
    push((sp) => {
      if (!value || value === 'all') sp.delete(key);
      else sp.set(key, value);
    });

  const toggleFlag = (key: FlagKey, on: boolean) => setParam(key, on ? '1' : null);

  // Debounced so typing doesn't fire a navigation per keystroke.
  React.useEffect(() => {
    if (search === filters.q) return;
    const t = setTimeout(() => setParam('q', search || null), 350);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search]);

  const chips: { key: string; label: string }[] = [];
  if (filters.q) chips.push({ key: 'q', label: `“${filters.q}”` });
  if (filters.assignee !== 'all') {
    chips.push({
      key: 'assignee',
      label: ASSIGNEES.find((a) => a.value === filters.assignee)?.label ?? filters.assignee,
    });
  }
  if (filters.priority !== 'all') {
    chips.push({
      key: 'priority',
      label: PRIORITIES.find((p) => p.value === filters.priority)?.label ?? filters.priority,
    });
  }
  if (filters.labels) chips.push({ key: 'labels', label: `Labels: ${filters.labels}` });
  for (const f of FLAGS) {
    if (filters.flags[f.key]) chips.push({ key: f.key, label: f.label });
  }

  const activeCount = chips.length;

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative">
          <Search
            className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden="true"
          />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search tasks…"
            aria-label="Search tasks"
            className="w-56 pl-8"
          />
        </div>

        <Select value={filters.assignee} onValueChange={(v) => setParam('assignee', v)}>
          <SelectTrigger className="w-44" aria-label="Filter by assignee">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {ASSIGNEES.map((a) => (
              <SelectItem key={a.value} value={a.value}>
                {a.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <Popover open={open} onOpenChange={setOpen}>
          <PopoverTrigger asChild>
            <Button variant={activeCount > 0 ? 'default' : 'outline'} size="sm">
              <SlidersHorizontal className="size-4" aria-hidden="true" />
              Filters{activeCount > 0 ? ` (${activeCount})` : ''}
            </Button>
          </PopoverTrigger>
          <PopoverContent className="w-72 p-4" align="start">
            <div className="flex flex-col gap-4">
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="task-filter-priority">Priority</Label>
                <Select value={filters.priority} onValueChange={(v) => setParam('priority', v)}>
                  <SelectTrigger id="task-filter-priority">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {PRIORITIES.map((p) => (
                      <SelectItem key={p.value} value={p.value}>
                        {p.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="flex flex-col gap-1.5">
                <Label htmlFor="task-filter-labels">Labels</Label>
                <Input
                  id="task-filter-labels"
                  defaultValue={filters.labels}
                  placeholder="frontend, urgent"
                  onBlur={(e) => setParam('labels', e.target.value.trim() || null)}
                />
                <p className="text-xs text-muted-foreground">
                  Comma-separated; a task matching any of them is shown.
                </p>
              </div>

              <div className="flex flex-col gap-2.5">
                {FLAGS.map((f) => (
                  <div key={f.key} className="flex items-start gap-2">
                    <Checkbox
                      id={`task-filter-${f.key}`}
                      checked={filters.flags[f.key]}
                      onCheckedChange={(v) => toggleFlag(f.key, v === true)}
                    />
                    <div className="flex flex-col">
                      <Label htmlFor={`task-filter-${f.key}`} className="font-normal">
                        {f.label}
                      </Label>
                      <span className="text-xs text-muted-foreground">{f.hint}</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </PopoverContent>
        </Popover>
      </div>

      {chips.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5">
          {chips.map((c) => (
            <Badge key={c.key} variant="secondary" className="gap-1 pr-1">
              {c.label}
              <button
                type="button"
                aria-label={`Remove filter ${c.label}`}
                onClick={() => setParam(c.key, null)}
                className="rounded-sm p-0.5 hover:bg-background/60"
              >
                <X className="size-3" aria-hidden="true" />
              </button>
            </Badge>
          ))}
          <Button
            variant="ghost"
            size="sm"
            className="h-6 px-2 text-xs"
            onClick={() =>
              push((sp) => {
                for (const key of ['q', 'assignee', 'priority', 'labels', ...FLAGS.map((f) => f.key)]) {
                  sp.delete(key);
                }
              })
            }
          >
            Clear all
          </Button>
        </div>
      )}
    </div>
  );
}
