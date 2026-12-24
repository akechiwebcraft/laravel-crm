import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";

import { cn } from "@/lib/utils";

const timelineDotVariants = cva(
  "z-10 flex size-3 shrink-0 items-center justify-center rounded-full border-2 border-background ring-1 [&>svg]:size-2.5",
  {
    variants: {
      variant: {
        default: "bg-muted-foreground ring-muted-foreground/40",
        success: "bg-success ring-success/40 text-success-foreground",
        warning: "bg-warning ring-warning/40 text-warning-foreground",
        destructive:
          "bg-destructive ring-destructive/40 text-destructive-foreground",
        info: "bg-info ring-info/40 text-info-foreground",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  },
);

function Timeline({ className, ...props }: React.ComponentProps<"ol">) {
  return (
    <ol
      data-slot="timeline"
      className={cn("flex flex-col", className)}
      {...props}
    />
  );
}

function TimelineItem({
  className,
  ...props
}: React.ComponentProps<"li">) {
  return (
    <li
      data-slot="timeline-item"
      className={cn(
        "relative flex gap-4 pb-6 last:pb-0 [&:last-child_[data-slot=timeline-connector]]:hidden",
        className,
      )}
      {...props}
    />
  );
}

function TimelineMarker({
  className,
  children,
  ...props
}: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="timeline-marker"
      className={cn("relative flex flex-col items-center pt-0.5", className)}
      {...props}
    >
      {children}
    </div>
  );
}

export interface TimelineDotProps
  extends React.ComponentProps<"span">,
    VariantProps<typeof timelineDotVariants> {}

function TimelineDot({ className, variant, ...props }: TimelineDotProps) {
  return (
    <span
      data-slot="timeline-dot"
      aria-hidden="true"
      className={cn(timelineDotVariants({ variant }), className)}
      {...props}
    />
  );
}

function TimelineConnector({
  className,
  ...props
}: React.ComponentProps<"span">) {
  return (
    <span
      data-slot="timeline-connector"
      aria-hidden="true"
      className={cn(
        "mt-1 w-px flex-1 bg-border",
        className,
      )}
      {...props}
    />
  );
}

function TimelineContent({
  className,
  ...props
}: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="timeline-content"
      className={cn("flex flex-1 flex-col gap-0.5 pt-0.5", className)}
      {...props}
    />
  );
}

function TimelineTime({ className, ...props }: React.ComponentProps<"time">) {
  return (
    <time
      data-slot="timeline-time"
      className={cn("text-xs text-muted-foreground", className)}
      {...props}
    />
  );
}

export {
  Timeline,
  TimelineItem,
  TimelineMarker,
  TimelineDot,
  TimelineConnector,
  TimelineContent,
  TimelineTime,
  timelineDotVariants,
};
