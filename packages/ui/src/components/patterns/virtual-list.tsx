"use client";

/**
 * VirtualList (doc 12, graduated from the portal/admin-duplicated `Step 28`
 * component into `@rocketcrm/ui`) — windowed rendering for large, fixed-row
 * lists/tables. Only the visible rows (plus a small overscan) are mounted, so
 * a 10k-row list stays smooth. Built on the pure `computeWindow` helper. Rows
 * must be a consistent `rowHeight` px tall (no measured/variable heights).
 */
import * as React from "react";
import { cn } from "@/lib/utils";
import { computeWindow } from "@/lib/virtual";

export interface VirtualListProps<T> {
  items: T[];
  rowHeight: number;
  /** Viewport height in px. */
  height: number;
  renderRow: (item: T, index: number) => React.ReactNode;
  overscan?: number;
  className?: string;
  getKey?: (item: T, index: number) => string | number;
}

export function VirtualList<T>({
  items,
  rowHeight,
  height,
  renderRow,
  overscan = 6,
  className,
  getKey,
}: VirtualListProps<T>) {
  const [scrollTop, setScrollTop] = React.useState(0);
  const { start, end, paddingTop, paddingBottom } = computeWindow(
    scrollTop,
    rowHeight,
    height,
    items.length,
    overscan,
  );

  const slice = items.slice(start, end);

  return (
    <div
      className={cn("overflow-y-auto", className)}
      style={{ height }}
      onScroll={(e) => setScrollTop(e.currentTarget.scrollTop)}
      role="list"
    >
      <div style={{ paddingTop, paddingBottom }}>
        {slice.map((item, i) => {
          const index = start + i;
          return (
            <div key={getKey ? getKey(item, index) : index} style={{ height: rowHeight }} role="listitem">
              {renderRow(item, index)}
            </div>
          );
        })}
      </div>
    </div>
  );
}
