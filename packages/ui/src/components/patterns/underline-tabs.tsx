/**
 * Underline tabs — a row of link tabs with the active one bold and
 * underscored by a dark 2px bar (e.g. "Client Projects | Internal Projects |
 * Internal Projects Request"). Server-renderable: the parent computes hrefs
 * and the active key. Framework-agnostic: pass `as` (e.g. Next's `Link`) to
 * get client-side navigation; defaults to a plain anchor.
 */
import * as React from "react";
import { cn } from "@/lib/utils";

export interface UnderlineTabItem {
  key: string;
  label: string;
  href: string;
}

export interface UnderlineTabsProps {
  items: UnderlineTabItem[];
  activeKey: string;
  className?: string;
  /** Link component to render each item with — e.g. Next's `Link`. Defaults to `"a"`. */
  as?: React.ElementType<{ href: string; className?: string; "aria-current"?: "page" }>;
}

export function UnderlineTabs({ items, activeKey, className, as: LinkAs = "a" }: UnderlineTabsProps) {
  return (
    <nav
      className={cn("flex items-center gap-6 overflow-x-auto border-b px-1", className)}
      aria-label="Sections"
    >
      {items.map((item) => {
        const active = item.key === activeKey;
        return (
          <LinkAs
            key={item.key}
            href={item.href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "-mb-px whitespace-nowrap border-b-2 px-1 pb-2.5 pt-3 text-sm transition-colors",
              active
                ? "border-foreground font-semibold text-foreground"
                : "border-transparent text-muted-foreground hover:border-border hover:text-foreground",
            )}
          >
            {item.label}
          </LinkAs>
        );
      })}
    </nav>
  );
}
