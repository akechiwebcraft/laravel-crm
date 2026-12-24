import * as React from "react";

import { cn } from "@/lib/utils";

export interface SectionProps extends React.ComponentProps<"section"> {}

/**
 * A content section that applies consistent vertical spacing between its
 * children (e.g. a SectionHeader followed by content).
 */
function Section({ className, ...props }: SectionProps) {
  return (
    <section
      data-slot="section"
      className={cn("flex flex-col gap-4", className)}
      {...props}
    />
  );
}

export interface SectionHeaderProps
  extends Omit<React.ComponentProps<"div">, "title"> {
  title: React.ReactNode;
  description?: React.ReactNode;
  actions?: React.ReactNode;
}

/**
 * The heading row for a Section: an `<h2>` title with optional description and
 * right-aligned actions. Stacks on mobile, becomes a row at >=sm.
 */
function SectionHeader({
  className,
  title,
  description,
  actions,
  ...props
}: SectionHeaderProps) {
  return (
    <div
      data-slot="section-header"
      className={cn(
        "flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between",
        className,
      )}
      {...props}
    >
      <div className="flex flex-col gap-1">
        <h2 className="text-lg leading-none font-semibold text-foreground">
          {title}
        </h2>
        {description ? (
          <p className="text-sm text-muted-foreground">{description}</p>
        ) : null}
      </div>
      {actions ? (
        <div className="flex shrink-0 items-center gap-2 sm:ms-auto">
          {actions}
        </div>
      ) : null}
    </div>
  );
}

export { Section, SectionHeader };
