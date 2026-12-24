"use client";

/**
 * List pagination primitives (doc 12) — total-count summary, page-size
 * selector, jump-to-page, and a composed `ListPager` bundling all three plus
 * prev/next. Pure/controlled: no router coupling, so the same components work
 * in any app. Replaces the two previously-duplicated, page-size-less
 * `ListPagination`/`Pager` components that lived separately in portal/admin.
 */
import * as React from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";
import { uiMessages } from "../../i18n/messages";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "../ui/select";

export interface TotalSummaryProps {
  page: number;
  pageSize: number;
  totalItems: number;
  noun?: string;
  nounPlural?: string;
  className?: string;
}

/** "1–20 of 384 leads" — or "No leads" when the list is empty. */
export function TotalSummary({
  page,
  pageSize,
  totalItems,
  noun = "item",
  nounPlural = "items",
  className,
}: TotalSummaryProps) {
  if (totalItems <= 0) {
    return (
      <span className={cn("text-sm text-muted-foreground", className)}>
        {nounPlural === "items" ? uiMessages.pagination.noItems : `No ${nounPlural}`}
      </span>
    );
  }
  const from = (page - 1) * pageSize + 1;
  const to = Math.min(page * pageSize, totalItems);
  return (
    <span className={cn("text-sm text-muted-foreground", className)}>
      {from}–{to} of {totalItems} {totalItems === 1 ? noun : nounPlural}
    </span>
  );
}

export interface PageSizeSelectProps {
  pageSize: number;
  onPageSizeChange: (size: number) => void;
  options?: number[];
  className?: string;
  /** Label text (doc 21: pass a translated string). Defaults to English. */
  label?: string;
}

const DEFAULT_PAGE_SIZE_OPTIONS = [20, 50, 100];

export function PageSizeSelect({
  pageSize,
  onPageSizeChange,
  options = DEFAULT_PAGE_SIZE_OPTIONS,
  className,
  label = uiMessages.pagination.rowsPerPage,
}: PageSizeSelectProps) {
  // Always include the current value, even if it's off the standard list
  // (e.g. a legacy per-page URL param), so the trigger never shows blank.
  const resolvedOptions = options.includes(pageSize)
    ? options
    : [...options, pageSize].sort((a, b) => a - b);

  return (
    <div className={cn("flex items-center gap-2 text-sm text-muted-foreground", className)}>
      <label htmlFor="page-size-select" className="whitespace-nowrap">
        {label}
      </label>
      <Select value={String(pageSize)} onValueChange={(v) => onPageSizeChange(Number(v))}>
        <SelectTrigger id="page-size-select" className="h-8 w-[76px]" aria-label={label}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {resolvedOptions.map((opt) => (
            <SelectItem key={opt} value={String(opt)}>
              {opt}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

export interface JumpToPageProps {
  page: number;
  totalPages: number;
  onPageChange: (page: number) => void;
  className?: string;
  /** Label text (doc 21: pass a translated string). Defaults to English. */
  label?: string;
}

/** A single-page list has nothing to jump to, so this renders nothing. */
export function JumpToPage({
  page,
  totalPages,
  onPageChange,
  className,
  label = uiMessages.pagination.goToPage,
}: JumpToPageProps) {
  const [value, setValue] = React.useState(String(page));

  React.useEffect(() => {
    setValue(String(page));
  }, [page]);

  const commit = () => {
    const parsed = Number.parseInt(value, 10);
    if (!Number.isFinite(parsed)) {
      setValue(String(page));
      return;
    }
    const clamped = Math.min(Math.max(1, parsed), Math.max(1, totalPages));
    setValue(String(clamped));
    if (clamped !== page) onPageChange(clamped);
  };

  if (totalPages <= 1) return null;

  return (
    <form
      className={cn("flex items-center gap-2 text-sm text-muted-foreground", className)}
      onSubmit={(e) => {
        e.preventDefault();
        commit();
      }}
    >
      <label htmlFor="jump-to-page" className="whitespace-nowrap">
        {label}
      </label>
      <Input
        id="jump-to-page"
        type="number"
        inputMode="numeric"
        min={1}
        max={totalPages}
        value={value}
        onChange={(e) => setValue(e.target.value)}
        onBlur={commit}
        className="h-8 w-16"
        aria-label={`Jump to page, 1 through ${totalPages}`}
      />
    </form>
  );
}

export interface ListPagerProps {
  page: number;
  pageSize: number;
  totalItems: number;
  totalPages: number;
  onPageChange: (page: number) => void;
  /** Omit to hide the page-size selector (e.g. a fixed-size embedded list). */
  onPageSizeChange?: (size: number) => void;
  pageSizeOptions?: number[];
  noun?: string;
  nounPlural?: string;
  className?: string;
  /** Labels (doc 21: pass translated strings). Default to English. */
  labels?: {
    rowsPerPage?: string;
    goToPage?: string;
    previous?: string;
    next?: string;
    /** Accessible name for the previous-page button. Defaults to "Previous page". */
    previousAriaLabel?: string;
    /** Accessible name for the next-page button. Defaults to "Next page". */
    nextAriaLabel?: string;
  };
}

/** The composed control a list page drops in below its table. */
export function ListPager({
  page,
  pageSize,
  totalItems,
  totalPages,
  onPageChange,
  onPageSizeChange,
  pageSizeOptions,
  noun,
  nounPlural,
  className,
  labels,
}: ListPagerProps) {
  const previousLabel = labels?.previous ?? uiMessages.pagination.previous;
  const nextLabel = labels?.next ?? uiMessages.pagination.next;
  const previousAriaLabel = labels?.previousAriaLabel ?? "Previous page";
  const nextAriaLabel = labels?.nextAriaLabel ?? "Next page";
  return (
    <div className={cn("flex flex-wrap items-center justify-between gap-3", className)}>
      <TotalSummary page={page} pageSize={pageSize} totalItems={totalItems} noun={noun} nounPlural={nounPlural} />
      <div className="flex flex-wrap items-center gap-4">
        {onPageSizeChange ? (
          <PageSizeSelect
            pageSize={pageSize}
            onPageSizeChange={onPageSizeChange}
            options={pageSizeOptions}
            label={labels?.rowsPerPage}
          />
        ) : null}
        <JumpToPage page={page} totalPages={totalPages} onPageChange={onPageChange} label={labels?.goToPage} />
        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => onPageChange(page - 1)}
            disabled={page <= 1}
            aria-label={previousAriaLabel}
          >
            <ChevronLeft className="size-4 rtl:rotate-180" aria-hidden="true" />
            {previousLabel}
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => onPageChange(page + 1)}
            disabled={page >= totalPages}
            aria-label={nextAriaLabel}
          >
            {nextLabel}
            <ChevronRight className="size-4 rtl:rotate-180" aria-hidden="true" />
          </Button>
        </div>
      </div>
    </div>
  );
}
