"use client";

import * as React from "react";
import { MinusIcon, PlusIcon } from "lucide-react";

import { cn } from "@/lib/utils";

export interface DiffViewerChange {
  field: string;
  before: unknown;
  after: unknown;
}

export interface DiffViewerProps extends React.ComponentProps<"div"> {
  changes: DiffViewerChange[];
  /** Shown when `changes` is empty (e.g. a CREATE with no prior state). */
  emptyText?: string;
  /** Truncate stringified values longer than this before offering "show more". */
  maxValueLength?: number;
}

const MAX_VALUE_LENGTH_DEFAULT = 160;

/** Render any diffed value as a readable string — never raw HTML. */
function formatValue(value: unknown): string {
  if (value === null || value === undefined) return "empty";
  if (typeof value === "string") return value.length ? value : "empty";
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  try {
    return JSON.stringify(value);
  } catch {
    return String(value);
  }
}

function DiffValue({
  value,
  tone,
  maxLength,
}: {
  value: unknown;
  tone: "before" | "after";
  maxLength: number;
}) {
  const [expanded, setExpanded] = React.useState(false);
  const text = formatValue(value);
  const isEmpty = text === "empty";
  const truncated = !expanded && text.length > maxLength;
  const shown = truncated ? `${text.slice(0, maxLength)}…` : text;

  return (
    <div
      className={cn(
        "flex min-w-0 items-start gap-1.5 rounded-md px-2 py-1 text-sm",
        tone === "before"
          ? "bg-destructive/10 text-destructive line-through decoration-destructive/60"
          : "bg-primary/10 text-foreground",
        isEmpty && "italic text-muted-foreground no-underline",
      )}
    >
      <span aria-hidden="true" className="mt-0.5 shrink-0">
        {tone === "before" ? (
          <MinusIcon className="size-3.5 text-destructive" />
        ) : (
          <PlusIcon className="size-3.5 text-primary" />
        )}
      </span>
      <span className="min-w-0 break-words">
        {shown}
        {truncated && (
          <button
            type="button"
            className="ms-1 shrink-0 font-medium underline underline-offset-2"
            onClick={() => setExpanded(true)}
          >
            show more
          </button>
        )}
      </span>
      <span className="sr-only">{tone === "before" ? "removed" : "added"}</span>
    </div>
  );
}

/**
 * Field-level before/after diff renderer (doc 20 History tab). Accepts the
 * same `{field, before, after}[]` shape `audit-service`'s
 * `GET /audit/entities/:type/:id/history` returns per entry's `changes`.
 * Color is always paired with an icon (+/−) and screen-reader text so the
 * distinction never depends on color alone.
 */
function DiffViewer({ changes, emptyText = "No field changes recorded for this entry.", maxValueLength, className, ...props }: DiffViewerProps) {
  const maxLength = maxValueLength ?? MAX_VALUE_LENGTH_DEFAULT;

  if (changes.length === 0) {
    return (
      <div className={cn("text-sm text-muted-foreground", className)} {...props}>
        {emptyText}
      </div>
    );
  }

  return (
    <div className={cn("flex flex-col gap-2", className)} {...props} role="list" aria-label="Field changes">
      {changes.map((change) => (
        <div key={change.field} role="listitem" className="flex flex-col gap-1 rounded-lg border p-2">
          <span className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{change.field}</span>
          <div className="flex flex-col gap-1 sm:flex-row sm:items-start">
            <DiffValue value={change.before} tone="before" maxLength={maxLength} />
            <DiffValue value={change.after} tone="after" maxLength={maxLength} />
          </div>
        </div>
      ))}
    </div>
  );
}

export { DiffViewer };
