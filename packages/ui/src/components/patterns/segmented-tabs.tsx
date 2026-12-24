"use client";

/**
 * Segmented control — joined buttons where the active segment is filled
 * (e.g. "Current | Pending for Closure | Past", "Open | Lost | Won"). Two
 * variants: `SegmentedTabs` (link-based, server-renderable parent computes
 * hrefs — framework-agnostic via the `as` prop, e.g. Next's `Link`) and
 * `SegmentedTabsClient` (pure client state, no navigation).
 */
import * as React from "react";
import { cn } from "@/lib/utils";

export interface SegmentItem {
  key: string;
  label: string;
  href: string;
}

export interface SegmentedTabsProps {
  items: SegmentItem[];
  activeKey: string;
  className?: string;
  /** Link component to render each item with — e.g. Next's `Link`. Defaults to `"a"`. */
  as?: React.ElementType<{ href: string; className?: string; "aria-current"?: "page" }>;
}

export function SegmentedTabs({ items, activeKey, className, as: LinkAs = "a" }: SegmentedTabsProps) {
  return (
    <nav
      className={cn(
        "inline-flex items-stretch overflow-hidden rounded-lg border bg-card shadow-xs",
        className,
      )}
      aria-label="Filter"
    >
      {items.map((item, index) => {
        const active = item.key === activeKey;
        return (
          <LinkAs
            key={item.key}
            href={item.href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "flex items-center px-4 py-2 text-center text-sm font-medium transition-colors",
              index > 0 && "border-l",
              active
                ? "bg-primary text-primary-foreground"
                : "text-foreground/75 hover:bg-muted hover:text-foreground",
            )}
          >
            {item.label}
          </LinkAs>
        );
      })}
    </nav>
  );
}

export interface SegmentedTabsClientProps {
  items: { key: string; label: string }[];
  activeKey: string;
  onChange: (key: string) => void;
  className?: string;
}

export function SegmentedTabsClient({ items, activeKey, onChange, className }: SegmentedTabsClientProps) {
  return (
    <div
      role="tablist"
      className={cn(
        "inline-flex items-stretch overflow-hidden rounded-lg border bg-card shadow-xs",
        className,
      )}
    >
      {items.map((item, index) => {
        const active = item.key === activeKey;
        return (
          <button
            key={item.key}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(item.key)}
            className={cn(
              "px-4 py-2 text-sm font-medium transition-colors",
              index > 0 && "border-l",
              active
                ? "bg-primary text-primary-foreground"
                : "text-foreground/75 hover:bg-muted hover:text-foreground",
            )}
          >
            {item.label}
          </button>
        );
      })}
    </div>
  );
}
