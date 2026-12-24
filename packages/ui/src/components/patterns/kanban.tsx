"use client";

import * as React from "react";

import { cn } from "@/lib/utils";
import { Badge } from "../ui/badge";
import { Card } from "../ui/card";

function KanbanBoard({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="kanban-board"
      className={cn(
        "flex w-full gap-4 overflow-x-auto pb-4",
        "[scrollbar-width:thin]",
        className,
      )}
      {...props}
    />
  );
}

export interface KanbanColumnProps
  extends Omit<React.ComponentProps<"section">, "title"> {
  title: React.ReactNode;
  /** Optional count badge rendered next to the title. */
  count?: number;
  /** Accent bar color — any semantic token class, e.g. "bg-primary". */
  accentColor?: string;
  /** Optional footer content (e.g. an "Add deal" button). */
  footer?: React.ReactNode;
}

function KanbanColumn({
  title,
  count,
  accentColor = "bg-primary",
  footer,
  className,
  children,
  ...props
}: KanbanColumnProps) {
  const headingId = React.useId();
  return (
    <section
      data-slot="kanban-column"
      aria-labelledby={headingId}
      className={cn(
        "flex w-72 shrink-0 flex-col rounded-lg border border-border bg-muted/40",
        className,
      )}
      {...props}
    >
      <header className="flex items-center gap-2 px-3 py-2.5">
        <span
          aria-hidden="true"
          className={cn("h-4 w-1 rounded-full", accentColor)}
        />
        <h3
          id={headingId}
          className="flex-1 text-sm font-semibold text-foreground"
        >
          {title}
        </h3>
        {count !== undefined ? (
          <Badge variant="secondary" className="tabular-nums">
            {count}
          </Badge>
        ) : null}
      </header>
      <div className="flex flex-1 flex-col gap-2 px-3 pb-3">{children}</div>
      {footer ? (
        <footer className="border-t border-border px-3 py-2">{footer}</footer>
      ) : null}
    </section>
  );
}

export interface KanbanCardProps extends React.ComponentProps<"div"> {
  /** Renders the card with draggable affordances. */
  draggable?: boolean;
}

function KanbanCard({
  className,
  draggable = true,
  onClick,
  ...props
}: KanbanCardProps) {
  const isInteractive = Boolean(onClick);
  return (
    <Card
      data-slot="kanban-card"
      draggable={draggable}
      onClick={onClick}
      role={isInteractive ? "button" : undefined}
      tabIndex={isInteractive ? 0 : undefined}
      onKeyDown={
        isInteractive
          ? (event) => {
              if (event.key === "Enter" || event.key === " ") {
                event.preventDefault();
                event.currentTarget.click();
              }
            }
          : undefined
      }
      className={cn(
        "gap-2 rounded-md p-3 text-sm shadow-xs transition-shadow",
        draggable && "cursor-grab active:cursor-grabbing",
        isInteractive &&
          "focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50",
        "hover:shadow-md",
        className,
      )}
      {...props}
    />
  );
}

export { KanbanBoard, KanbanColumn, KanbanCard };
