'use client';

/**
 * Shared multi-select + bulk-action machinery for list pages (doc 17).
 *
 * The first two bulk lists (leads, task backlog) each hand-rolled the same
 * ~200 lines: selection state, a "select all N matching" toggle, a server
 * dry-run before the confirm dialog, per-action parameter inputs, and the
 * succeeded/failed toast. Wiring four more entities that way would have meant
 * five near-identical copies drifting apart — in particular the dry-run step,
 * which is the only thing standing between "delete 12 selected" and "delete
 * the 4,300 rows matching the filter you forgot was applied".
 *
 * A caller supplies its endpoint and a declarative action list; it keeps
 * ownership of its own table and just renders `bar` and `dialog`. `can` and
 * `onDone` are the only app-specific seams, which is what lets this live in
 * the design system rather than in one app that admin then copies.
 */
import * as React from 'react';
import { toast } from 'sonner';
import { BulkActionBar } from './bulk-action-bar';
import { Button } from '../ui/button';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '../ui/dialog';
import { Input } from '../ui/input';
import { Label } from '../ui/label';

/** One parameter the action needs before it can run (rendered in the dialog). */
export interface BulkActionField {
  key: string;
  label: string;
  /** `select` renders `options`; anything else renders a text input. */
  type?: 'text' | 'select';
  options?: { value: string; label: string }[];
  placeholder?: string;
  /** When true the confirm button stays disabled until the field is non-empty. */
  required?: boolean;
}

export interface BulkActionSpec {
  /** Action key sent to the server (`{ action }` in the request body). */
  key: string;
  label: string;
  /** Catalog permission key — the bar hides the action without it. */
  permission: string;
  icon?: React.ReactNode;
  destructive?: boolean;
  /** Dialog title; defaults to the label. */
  title?: string;
  /** Parameters collected before the run. */
  fields?: BulkActionField[];
}

export interface UseBulkActionsOptions {
  /**
   * BFF path of the entity's bulk route, e.g. `/api/projects/bulk`. The
   * `?dryRun=1` variant is derived, so callers cannot accidentally skip the
   * count step for one action and not another.
   */
  endpoint: string;
  /** Singular noun for messages ("project" → "3 projects updated"). */
  entityLabel: string;
  /** Server-mapped filter params, for select-all-matching. */
  filter: Record<string, string | undefined>;
  /** Total rows matching `filter` (from the list's pagination meta). */
  totalItems: number;
  actions: BulkActionSpec[];
  /**
   * Permission predicate — each app passes its own session-derived `can`.
   * This is the same 5-line adapter seam `PermissionGate` uses, and the
   * reason this hook can live in the design system without importing either
   * app's session provider.
   */
  can?: (permission: string) => boolean;
  /** Called after a successful run — typically the router's `refresh`. */
  onDone?: () => void;
}

interface PendingAction {
  spec: BulkActionSpec;
  allMatching: boolean;
  /** Server dry-run count — what will actually be touched. */
  matched: number;
}

export interface BulkActionsResult {
  selectedIds: string[];
  /** Pass to the table's `onSelectionChange`. */
  onSelectionChange: (ids: string[]) => void;
  /** The floating bar; null while nothing is selected. */
  bar: React.ReactNode;
  /** The confirm dialog; render it unconditionally. */
  dialog: React.ReactNode;
}

export function useBulkActions({
  endpoint,
  entityLabel,
  filter,
  totalItems,
  actions,
  can,
  onDone,
}: UseBulkActionsOptions): BulkActionsResult {
  const [selectedIds, setSelectedIds] = React.useState<string[]>([]);
  const [allMatching, setAllMatching] = React.useState(false);
  const [pending, setPending] = React.useState<PendingAction | null>(null);
  const [params, setParams] = React.useState<Record<string, string>>({});
  const [submitting, setSubmitting] = React.useState(false);

  const clear = React.useCallback(() => {
    setSelectedIds([]);
    setAllMatching(false);
  }, []);

  const targetBody = React.useCallback(
    () => (allMatching ? { filter } : { ids: selectedIds }),
    [allMatching, filter, selectedIds],
  );

  const call = React.useCallback(
    async (action: string, actionParams: Record<string, string> | undefined, dryRun: boolean) => {
      const res = await fetch(`${endpoint}${dryRun ? '?dryRun=1' : ''}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ action, ...targetBody(), params: actionParams }),
      });
      if (!res.ok) throw new Error(`Server responded ${res.status}`);
      const body = (await res.json()) as { data?: unknown };
      return (body.data ?? {}) as { matched?: number; succeeded?: number; failed?: number };
    },
    [endpoint, targetBody],
  );

  async function openConfirm(spec: BulkActionSpec) {
    try {
      // Always dry-run first: the count the user confirms is the server's
      // resolution of the filter, not the page selection we happen to hold.
      const result = await call(spec.key, undefined, true);
      // Seed each field with its first option so a select is never submitted empty.
      setParams(
        Object.fromEntries(
          (spec.fields ?? []).map((f) => [f.key, f.type === 'select' ? (f.options?.[0]?.value ?? '') : '']),
        ),
      );
      setPending({ spec, allMatching, matched: result.matched ?? selectedIds.length });
    } catch {
      toast.error('Could not prepare the bulk action.');
    }
  }

  async function confirm() {
    if (!pending) return;
    setSubmitting(true);
    try {
      const result = await call(pending.spec.key, pending.spec.fields ? params : undefined, false);
      const { succeeded = 0, failed = 0 } = result;
      if (failed > 0) {
        toast.warning(`${succeeded} updated, ${failed} failed`, {
          description: 'Some records could not be updated (see the audit log).',
        });
      } else {
        toast.success(`${succeeded} ${entityLabel}${succeeded === 1 ? '' : 's'} updated`);
      }
      setPending(null);
      clear();
      onDone?.();
    } catch {
      toast.error('Bulk action failed.');
    } finally {
      setSubmitting(false);
    }
  }

  const missingRequired = (pending?.spec.fields ?? []).some(
    (f) => f.required && (params[f.key] ?? '').trim() === '',
  );

  const bar =
    selectedIds.length > 0 ? (
      <BulkActionBar
        selectedCount={allMatching ? totalItems : selectedIds.length}
        totalMatching={totalItems}
        allMatchingSelected={allMatching}
        onSelectAllMatching={() => setAllMatching(true)}
        actions={actions.map((spec) => ({
          key: spec.key,
          label: spec.label,
          permission: spec.permission,
          icon: spec.icon,
          destructive: spec.destructive,
          onSelect: () => void openConfirm(spec),
        }))}
        can={can}
        onClear={clear}
      />
    ) : null;

  const dialog = (
    <Dialog open={pending !== null} onOpenChange={(open) => !open && setPending(null)}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{pending?.spec.title ?? pending?.spec.label ?? ''}</DialogTitle>
        </DialogHeader>
        <p className="text-sm text-muted-foreground">
          This will affect <strong>{pending?.matched ?? 0}</strong> {entityLabel}
          {pending?.matched === 1 ? '' : 's'}
          {pending?.allMatching ? ' matching the current filter' : ''}.
        </p>

        {(pending?.spec.fields ?? []).map((field) => (
          <div key={field.key} className="flex flex-col gap-2">
            <Label htmlFor={`bulk-${field.key}`}>{field.label}</Label>
            {field.type === 'select' ? (
              <select
                id={`bulk-${field.key}`}
                className="h-9 rounded-md border border-input bg-background px-3 text-sm"
                value={params[field.key] ?? ''}
                onChange={(e) => setParams((p) => ({ ...p, [field.key]: e.target.value }))}
              >
                {(field.options ?? []).map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
            ) : (
              <Input
                id={`bulk-${field.key}`}
                value={params[field.key] ?? ''}
                placeholder={field.placeholder}
                onChange={(e) => setParams((p) => ({ ...p, [field.key]: e.target.value }))}
              />
            )}
          </div>
        ))}

        <DialogFooter>
          <Button variant="outline" onClick={() => setPending(null)} disabled={submitting}>
            Cancel
          </Button>
          <Button
            variant={pending?.spec.destructive ? 'destructive' : 'default'}
            onClick={() => void confirm()}
            disabled={submitting || missingRequired}
          >
            {submitting ? 'Working…' : 'Confirm'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );

  return {
    selectedIds,
    onSelectionChange: (ids) => {
      setSelectedIds(ids);
      setAllMatching(false);
    },
    bar,
    dialog,
  };
}
