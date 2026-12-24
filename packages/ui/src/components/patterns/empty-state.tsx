import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";

import { cn } from "@/lib/utils";

const emptyStateVariants = cva(
  "flex flex-col items-center justify-center text-center",
  {
    variants: {
      size: {
        sm: "gap-2 py-8",
        default: "gap-3 py-12",
        lg: "gap-4 py-16",
      },
    },
    defaultVariants: {
      size: "default",
    },
  },
);

const iconBadgeVariants = cva(
  "flex shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground [&_svg]:shrink-0",
  {
    variants: {
      size: {
        sm: "size-10 [&_svg:not([class*='size-'])]:size-5",
        default: "size-12 [&_svg:not([class*='size-'])]:size-6",
        lg: "size-16 [&_svg:not([class*='size-'])]:size-8",
      },
    },
    defaultVariants: {
      size: "default",
    },
  },
);

const titleVariants = cva("font-semibold text-foreground", {
  variants: {
    size: {
      sm: "text-sm",
      default: "text-base",
      lg: "text-lg",
    },
  },
  defaultVariants: {
    size: "default",
  },
});

export interface EmptyStateProps
  extends Omit<React.ComponentProps<"div">, "title">,
    VariantProps<typeof emptyStateVariants> {
  icon?: React.ReactNode;
  title: React.ReactNode;
  description?: React.ReactNode;
  action?: React.ReactNode;
}

/**
 * A centered zero-state block for no-data screens: an optional icon in a soft
 * circular badge, a title, optional description, and an optional action.
 */
function EmptyState({
  className,
  size,
  icon,
  title,
  description,
  action,
  ...props
}: EmptyStateProps) {
  return (
    <div
      data-slot="empty-state"
      role="status"
      className={cn(emptyStateVariants({ size }), className)}
      {...props}
    >
      {icon ? (
        <div aria-hidden="true" className={iconBadgeVariants({ size })}>
          {icon}
        </div>
      ) : null}
      <div className="flex flex-col gap-1">
        <p className={titleVariants({ size })}>{title}</p>
        {description ? (
          <p className="mx-auto max-w-sm text-sm text-muted-foreground">
            {description}
          </p>
        ) : null}
      </div>
      {action ? <div className="mt-2 flex items-center gap-2">{action}</div> : null}
    </div>
  );
}

export { EmptyState, emptyStateVariants };
