import * as React from "react";
import { Check, X } from "lucide-react";

import { cn } from "@/lib/utils";
import { Button } from "../ui/button";
import { Checkbox } from "../ui/checkbox";

export interface OnboardingChecklistItem {
  id: string;
  label: React.ReactNode;
  description?: React.ReactNode;
  done: boolean;
  /** Navigates here (or calls a handler) when the item isn't done yet. */
  href?: string;
  onSelect?: () => void;
}

export interface OnboardingChecklistProps
  extends Omit<React.ComponentProps<"div">, "title"> {
  title?: React.ReactNode;
  description?: React.ReactNode;
  items: OnboardingChecklistItem[];
  /** Called when the user dismisses the checklist (persistence is the caller's job). */
  onDismiss?: () => void;
  /** Renders a link element for `item.href` (defaults to a plain anchor — pass your router's Link). */
  renderLink?: (href: string, children: React.ReactNode) => React.ReactNode;
}

/**
 * A dismissible first-run checklist: a short list of onboarding steps with
 * live progress, each either a completed checkmark or a link/action to go do
 * it. Storage-agnostic — the host app decides how "shown once, resumable from
 * the help menu" persists (e.g. a flag on the user profile or localStorage).
 */
function OnboardingChecklist({
  className,
  title = "Get started",
  description,
  items,
  onDismiss,
  renderLink,
  ...props
}: OnboardingChecklistProps) {
  const completedCount = items.filter((item) => item.done).length;
  const total = items.length;

  return (
    <div
      data-slot="onboarding-checklist"
      role="region"
      aria-label={typeof title === "string" ? title : "Onboarding checklist"}
      className={cn(
        "flex flex-col gap-3 rounded-xl border bg-card p-4 shadow-xs",
        className,
      )}
      {...props}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex flex-col gap-1">
          <p className="text-sm font-semibold text-foreground">{title}</p>
          {description ? (
            <p className="text-sm text-muted-foreground">{description}</p>
          ) : null}
          <p className="text-xs text-muted-foreground">
            {completedCount} of {total} complete
          </p>
        </div>
        {onDismiss ? (
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label="Dismiss checklist"
            onClick={onDismiss}
            className="shrink-0"
          >
            <X className="size-4" />
          </Button>
        ) : null}
      </div>

      <div
        role="progressbar"
        aria-label={
          typeof title === "string" ? `${title} progress` : "Onboarding progress"
        }
        aria-valuenow={completedCount}
        aria-valuemin={0}
        aria-valuemax={total}
        aria-valuetext={`${completedCount} of ${total} complete`}
        className="h-1.5 w-full overflow-hidden rounded-full bg-muted"
      >
        <div
          className="h-full rounded-full bg-primary transition-[width]"
          style={{ width: total > 0 ? `${(completedCount / total) * 100}%` : "0%" }}
        />
      </div>

      <ul className="flex flex-col gap-1">
        {items.map((item) => {
          const content = (
            <span className="flex min-w-0 flex-col">
              <span
                className={cn(
                  "truncate text-sm",
                  item.done ? "text-muted-foreground line-through" : "text-foreground",
                )}
              >
                {item.label}
              </span>
              {item.description ? (
                <span className="truncate text-xs text-muted-foreground">
                  {item.description}
                </span>
              ) : null}
            </span>
          );

          return (
            <li key={item.id}>
              {item.done || (!item.href && !item.onSelect) ? (
                <div className="flex items-center gap-2.5 rounded-md px-2 py-1.5">
                  <Checkbox checked={item.done} disabled aria-hidden="true" tabIndex={-1} />
                  {content}
                  {item.done && (
                    <Check className="ms-auto size-4 shrink-0 text-success" aria-hidden="true" />
                  )}
                </div>
              ) : (
                <ChecklistItemAction item={item} renderLink={renderLink}>
                  {content}
                </ChecklistItemAction>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function ChecklistItemAction({
  item,
  renderLink,
  children,
}: {
  item: OnboardingChecklistItem;
  renderLink?: OnboardingChecklistProps["renderLink"];
  children: React.ReactNode;
}) {
  const inner = (
    <span className="flex w-full items-center gap-2.5 rounded-md px-2 py-1.5 text-left transition-colors hover:bg-accent">
      <Checkbox checked={false} disabled aria-hidden="true" tabIndex={-1} />
      {children}
    </span>
  );

  if (item.href) {
    return renderLink ? (
      <>{renderLink(item.href, inner)}</>
    ) : (
      <a href={item.href} className="block">
        {inner}
      </a>
    );
  }

  // NOT a native <button>: `inner` already contains a <Checkbox>, which
  // itself renders as `role="checkbox"` on a real <button> element (Radix's
  // Checkbox primitive) — a native <button> wrapping another <button> is
  // invalid HTML (React's DOM-nesting validation flags it) and, disabled/
  // aria-hidden or not, is a real nested-interactive-control a11y defect,
  // not just a lint nit. `role="button"` + explicit key handling keeps the
  // exact same click/keyboard-activation contract without nesting elements.
  return (
    <div
      role="button"
      tabIndex={0}
      onClick={item.onSelect}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          item.onSelect?.();
        }
      }}
      className="block w-full cursor-pointer"
    >
      {inner}
    </div>
  );
}

export { OnboardingChecklist };
