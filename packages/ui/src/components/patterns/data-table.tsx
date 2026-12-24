"use client";

import * as React from "react";
import {
  ChevronDown,
  ChevronsUpDown,
  ChevronUp,
  Inbox,
} from "lucide-react";

import { cn } from "@/lib/utils";
import { uiMessages } from "../../i18n/messages";
import { Button } from "../ui/button";
import { Checkbox } from "../ui/checkbox";
import { Skeleton } from "../ui/skeleton";
import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "../ui/table";

export interface DataTableColumn<TData> {
  /** Unique key; also used as the default accessor for primitive cells. */
  key: Extract<keyof TData, string> | (string & {});
  /** Header label. */
  header: React.ReactNode;
  /** Custom cell renderer. Defaults to `String(row[key])`. */
  cell?: (row: TData) => React.ReactNode;
  /** Enables client-side sorting on this column. */
  sortable?: boolean;
  /** Horizontal alignment. */
  align?: "left" | "center" | "right";
  /** Column width (e.g. "12rem", "20%"). */
  width?: string | number;
}

export interface DataTableSortState {
  key: string;
  direction: SortDirection;
}

export interface DataTableProps<TData> {
  columns: DataTableColumn<TData>[];
  data: TData[];
  /** Returns a stable row id. Defaults to the array index. */
  getRowId?: (row: TData, index: number) => string;
  /** Render skeleton rows instead of data. */
  loading?: boolean;
  /** Number of skeleton rows to render while loading. */
  loadingRows?: number;
  /** Content shown when there is no data. Defaults to a simple empty state. */
  emptyState?: React.ReactNode;
  /** Title text for the default empty state (doc 21: pass a translated string). */
  emptyStateTitle?: string;
  /** Description text for the default empty state (doc 21: pass a translated string). */
  emptyStateDescription?: string;
  /** Invoked when a row is clicked (makes rows keyboard-activatable too). */
  onRowClick?: (row: TData) => void;
  /** Optional table caption (visually rendered, announced to AT). */
  caption?: React.ReactNode;
  className?: string;
  /**
   * 'client' (default): sorts the `data` prop in place — only correct when
   * `data` is the FULL dataset (never a server-paginated page; sorting one
   * page client-side is misleading, it silently ignores every other page).
   * 'server': the table trusts `data` is already in the right order; a
   * header click calls `onSortChange` with the next 3-way state instead of
   * reordering anything itself, and `sortState` drives the `aria-sort`
   * display. 'off': no column ever renders a sort affordance, regardless of
   * `column.sortable` — for datasets that can't be sorted at all.
   */
  sortMode?: "client" | "server" | "off";
  /** `sortMode: 'server'` only — the currently server-applied sort. */
  sortState?: DataTableSortState | null;
  /** `sortMode: 'server'` only — called with the next 3-way sort state. */
  onSortChange?: (next: DataTableSortState | null) => void;
  /** Row/cell padding. Defaults to 'comfortable'. */
  density?: "comfortable" | "compact";
  /**
   * Enables a leading checkbox column + a tri-state header checkbox for the
   * current page (doc 17). Requires a meaningful `getRowId`. Selection is
   * controlled: pass `selectedIds` and handle `onSelectionChange`.
   */
  selectable?: boolean;
  /** Controlled set of selected row ids. */
  selectedIds?: string[];
  /** Called with the next full selected-id set on any checkbox toggle. */
  onSelectionChange?: (ids: string[]) => void;
}

type SortDirection = "asc" | "desc";

/** Cycles asc -> desc -> cleared, matching a fresh column's asc -> desc -> cleared. */
function nextSortState(
  current: DataTableSortState | null | undefined,
  key: string,
): DataTableSortState | null {
  if (current?.key !== key) return { key, direction: "asc" };
  if (current.direction === "asc") return { key, direction: "desc" };
  return null;
}

const alignClass = {
  left: "text-start",
  center: "text-center",
  right: "text-end",
} as const;

function compareValues(a: unknown, b: unknown): number {
  if (a == null && b == null) return 0;
  if (a == null) return -1;
  if (b == null) return 1;
  if (typeof a === "number" && typeof b === "number") return a - b;
  if (a instanceof Date && b instanceof Date) {
    return a.getTime() - b.getTime();
  }
  return String(a).localeCompare(String(b), undefined, { numeric: true });
}

function DefaultEmptyState({ title, description }: { title?: string; description?: string }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 py-10 text-center">
      <Inbox className="size-6 text-muted-foreground" aria-hidden="true" />
      <p className="text-sm font-medium text-foreground">{title ?? uiMessages.dataTable.noResults}</p>
      <p className="text-sm text-muted-foreground">
        {description ?? uiMessages.dataTable.noResultsDescription}
      </p>
    </div>
  );
}

export function DataTable<TData>({
  columns,
  data,
  getRowId,
  loading = false,
  loadingRows = 5,
  emptyState,
  emptyStateTitle,
  emptyStateDescription,
  onRowClick,
  caption,
  className,
  sortMode = "client",
  sortState,
  onSortChange,
  density = "comfortable",
  selectable = false,
  selectedIds,
  onSelectionChange,
}: DataTableProps<TData>) {
  const [clientSort, setClientSort] = React.useState<DataTableSortState | null>(null);

  const selectedSet = React.useMemo(() => new Set(selectedIds ?? []), [selectedIds]);

  // In server mode the caller owns the sort state (URL params, typically);
  // in client mode the table owns it internally. Never both.
  const activeSort = sortMode === "server" ? (sortState ?? null) : clientSort;

  const sortedData = React.useMemo(() => {
    // Server-sorted (or unsortable) data is trusted as-is — re-sorting it
    // client-side would silently hide every row outside the current page.
    if (sortMode !== "client" || !activeSort) return data;
    const column = columns.find((c) => c.key === activeSort.key);
    if (!column) return data;
    const next = [...data].sort((rowA, rowB) => {
      const a = (rowA as Record<string, unknown>)[activeSort.key];
      const b = (rowB as Record<string, unknown>)[activeSort.key];
      const result = compareValues(a, b);
      return activeSort.direction === "asc" ? result : -result;
    });
    return next;
  }, [data, activeSort, columns, sortMode]);

  const toggleSort = React.useCallback(
    (key: string) => {
      if (sortMode === "server") {
        onSortChange?.(nextSortState(activeSort, key));
        return;
      }
      setClientSort((current) => nextSortState(current, key));
    },
    [sortMode, onSortChange, activeSort],
  );

  const rowIdOf = React.useCallback(
    (row: TData, index: number) => (getRowId ? getRowId(row, index) : String(index)),
    [getRowId],
  );

  const pageIds = React.useMemo(
    () => sortedData.map((row, index) => rowIdOf(row, index)),
    [sortedData, rowIdOf],
  );

  const pageSelectedCount = pageIds.filter((id) => selectedSet.has(id)).length;
  const headerChecked: boolean | "indeterminate" =
    pageIds.length > 0 && pageSelectedCount === pageIds.length
      ? true
      : pageSelectedCount > 0
        ? "indeterminate"
        : false;

  const toggleRow = React.useCallback(
    (id: string) => {
      const next = new Set(selectedSet);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      onSelectionChange?.([...next]);
    },
    [selectedSet, onSelectionChange],
  );

  const togglePage = React.useCallback(() => {
    const next = new Set(selectedSet);
    const allSelected = pageIds.length > 0 && pageIds.every((id) => next.has(id));
    if (allSelected) {
      for (const id of pageIds) next.delete(id);
    } else {
      for (const id of pageIds) next.add(id);
    }
    onSelectionChange?.([...next]);
  }, [selectedSet, pageIds, onSelectionChange]);

  const colCount = columns.length + (selectable ? 1 : 0);
  const interactive = Boolean(onRowClick);
  const compact = density === "compact";

  return (
    <Table className={className}>
      {caption ? <TableCaption>{caption}</TableCaption> : null}
      <TableHeader>
        <TableRow>
          {selectable ? (
            <TableHead className={cn("w-10", compact && "h-8")}>
              <Checkbox
                checked={headerChecked}
                onCheckedChange={togglePage}
                aria-label="Select all rows on this page"
              />
            </TableHead>
          ) : null}
          {columns.map((column) => {
            const sortable = sortMode !== "off" && column.sortable;
            const isSorted = sortable && activeSort?.key === column.key;
            const ariaSort: React.AriaAttributes["aria-sort"] = sortable
              ? isSorted
                ? activeSort?.direction === "asc"
                  ? "ascending"
                  : "descending"
                : "none"
              : undefined;
            const SortIcon = !isSorted
              ? ChevronsUpDown
              : activeSort?.direction === "asc"
                ? ChevronUp
                : ChevronDown;

            return (
              <TableHead
                key={column.key}
                aria-sort={ariaSort}
                style={column.width ? { width: column.width } : undefined}
                className={cn(column.align && alignClass[column.align], compact && "h-8")}
              >
                {sortable ? (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => toggleSort(column.key)}
                    className={cn(
                      "-mx-2 h-8 px-2 font-medium text-muted-foreground hover:text-foreground data-[active=true]:text-foreground",
                    )}
                    data-active={isSorted}
                  >
                    <span>{column.header}</span>
                    <SortIcon className="size-3.5" aria-hidden="true" />
                  </Button>
                ) : (
                  column.header
                )}
              </TableHead>
            );
          })}
        </TableRow>
      </TableHeader>
      <TableBody>
        {loading ? (
          Array.from({ length: loadingRows }).map((_, rowIndex) => (
            <TableRow key={`skeleton-${rowIndex}`}>
              {selectable ? (
                <TableCell className={cn(compact && "py-1.5")}>
                  <Skeleton className="size-4" />
                </TableCell>
              ) : null}
              {columns.map((column) => (
                <TableCell
                  key={column.key}
                  className={cn(column.align && alignClass[column.align], compact && "py-1.5")}
                >
                  <Skeleton className="h-4 w-[80%]" />
                </TableCell>
              ))}
            </TableRow>
          ))
        ) : sortedData.length === 0 ? (
          <TableRow className="hover:bg-transparent">
            <TableCell colSpan={colCount} className="p-0">
              {emptyState ?? <DefaultEmptyState title={emptyStateTitle} description={emptyStateDescription} />}
            </TableCell>
          </TableRow>
        ) : (
          sortedData.map((row, index) => {
            const id = rowIdOf(row, index);
            const rowSelected = selectable && selectedSet.has(id);
            return (
              <TableRow
                key={id}
                data-state={rowSelected ? "selected" : undefined}
                onClick={interactive ? () => onRowClick?.(row) : undefined}
                onKeyDown={
                  interactive
                    ? (event) => {
                        if (event.key === "Enter" || event.key === " ") {
                          event.preventDefault();
                          onRowClick?.(row);
                        }
                      }
                    : undefined
                }
                tabIndex={interactive ? 0 : undefined}
                className={cn(
                  interactive &&
                    "cursor-pointer focus-visible:bg-muted/50 focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50",
                )}
              >
                {selectable ? (
                  <TableCell
                    className={cn(compact && "py-1.5")}
                    onClick={(event) => event.stopPropagation()}
                  >
                    <Checkbox
                      checked={rowSelected}
                      onCheckedChange={() => toggleRow(id)}
                      aria-label="Select row"
                    />
                  </TableCell>
                ) : null}
                {columns.map((column) => (
                  <TableCell
                    key={column.key}
                    className={cn(column.align && alignClass[column.align], compact && "py-1.5")}
                  >
                    {column.cell
                      ? column.cell(row)
                      : String(
                          (row as Record<string, unknown>)[column.key] ?? "",
                        )}
                  </TableCell>
                ))}
              </TableRow>
            );
          })
        )}
      </TableBody>
    </Table>
  );
}
