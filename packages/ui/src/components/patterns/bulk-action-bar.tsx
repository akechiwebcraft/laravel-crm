"use client";

import * as React from "react";
import { X } from "lucide-react";

import { cn } from "@/lib/utils";
import { Button } from "../ui/button";

export interface BulkAction {
  /** Stable key. */
  key: string;
  /** Button label. */
  label: string;
  /** Optional leading icon. */
  icon?: React.ReactNode;
  /**
   * Catalog permission key gating this action (§5.5 "config, not hardcoded").
   * The bar hides the action when `can?.(permission)` is false.
   */
  permission: string;
  /** Destructive styling (delete etc.). */
  destructive?: boolean;
  /** Invoked when the action button is pressed. */
  onSelect: () => void;
}

export interface BulkActionBarProps {
  /** Number of currently selected rows. */
  selectedCount: number;
  /** Module-supplied actions. */
  actions: BulkAction[];
  /** Clears the current selection. */
  onClear: () => void;
  /**
   * Permission predicate. When omitted every action is shown (the caller is
   * expected to have gated the whole surface already).
   */
  can?: (permission: string) => boolean;
  /**
   * Total rows matching the current filter (for the select-all-matching
   * affordance). When larger than `selectedCount` and `onSelectAllMatching`
   * is provided, the bar offers to extend the selection to every match.
   */
  totalMatching?: number;
  /** True once the selection covers all matching rows (not just the page). */
  allMatchingSelected?: boolean;
  /** Extends the selection to all `totalMatching` rows. */
  onSelectAllMatching?: () => void;
  className?: string;
}

/**
 * Floating action bar shown while rows are selected (doc 17). Renders the
 * module's permission-gated bulk actions plus a "select all N matching filter"
 * affordance so a bulk op can target the full result set, not just the page.
 */
export function BulkActionBar({
  selectedCount,
  actions,
  onClear,
  can,
  totalMatching,
  allMatchingSelected = false,
  onSelectAllMatching,
  className,
}: BulkActionBarProps) {
  if (selectedCount === 0) return null;

  const visibleActions = actions.filter((a) => (can ? can(a.permission) : true));
  const canSelectAllMatching =
    typeof totalMatching === "number" &&
    totalMatching > selectedCount &&
    !allMatchingSelected &&
    Boolean(onSelectAllMatching);

  return (
    <div
      role="region"
      aria-label="Bulk actions"
      className={cn(
        "flex flex-wrap items-center gap-3 rounded-lg border bg-card px-4 py-2.5 shadow-sm",
        className,
      )}
    >
      <div className="flex items-center gap-2 text-sm">
        <Button
          size="icon"
          variant="ghost"
          onClick={onClear}
          aria-label="Clear selection"
          className="size-7"
        >
          <X className="size-4" aria-hidden="true" />
        </Button>
        <span className="font-medium" aria-live="polite">
          {allMatchingSelected && typeof totalMatching === "number"
            ? `All ${totalMatching} selected`
            : `${selectedCount} selected`}
        </span>
      </div>

      {canSelectAllMatching ? (
        <Button variant="link" size="sm" className="h-7 px-0" onClick={onSelectAllMatching}>
          Select all {totalMatching} matching this filter
        </Button>
      ) : null}

      <div className="ms-auto flex flex-wrap items-center gap-2">
        {visibleActions.map((action) => (
          <Button
            key={action.key}
            size="sm"
            variant={action.destructive ? "destructive" : "outline"}
            onClick={action.onSelect}
          >
            {action.icon}
            {action.label}
          </Button>
        ))}
      </div>
    </div>
  );
}
