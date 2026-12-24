"use client";

import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";
import { Loader2 } from "lucide-react";

import { cn } from "@/lib/utils";

const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-md text-sm font-medium transition-colors outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none disabled:opacity-50 disabled:pointer-events-none aria-invalid:border-destructive aria-invalid:ring-destructive/30 [&_svg]:pointer-events-none [&_svg:not([class*='size-'])]:size-4 shrink-0 [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        /*
         * Solid fills darken on hover via `color-mix(… , black)` rather than
         * the conventional `hover:bg-primary/90`.
         *
         * An alpha hover blends the fill toward whatever is *behind* it, which
         * on a light surface means it gets lighter — and these tokens sit close
         * to the 4.5:1 line by design, so there is no headroom to give away. A
         * live axe run caught it on the tenant-provisioning wizard: white on
         * hovered primary measured **4.32:1**, and success was 4.33:1. It only
         * appears while the pointer is down on the control, which is why no
         * page-level crawl had ever seen it.
         *
         * Mixing toward black instead darkens in light mode and, in dark mode,
         * darkens a light fill that carries dark ink — both directions move
         * away from the foreground rather than toward it. At 88% the worst case
         * across all four token surfaces is 5.01:1 (rest: 5.21–11.34).
         */
        default:
          "bg-primary text-primary-foreground hover:bg-[color-mix(in_srgb,var(--primary)_88%,black)]",
        destructive:
          "bg-destructive text-destructive-foreground hover:bg-[color-mix(in_srgb,var(--destructive)_88%,black)] focus-visible:ring-destructive/30",
        outline:
          "border border-input bg-background hover:bg-accent hover:text-accent-foreground",
        // Left as an alpha blend: secondary/muted are light fills carrying dark
        // text, so blending toward the surface *raises* contrast, not lowers it.
        secondary:
          "bg-secondary text-secondary-foreground hover:bg-secondary/80",
        ghost: "hover:bg-accent hover:text-accent-foreground",
        link: "text-primary underline-offset-4 hover:underline",
        success:
          "bg-success text-success-foreground hover:bg-[color-mix(in_srgb,var(--success)_88%,black)]",
      },
      size: {
        sm: "h-8 rounded-md px-3 has-[>svg]:px-2.5",
        default: "h-9 px-4 py-2 has-[>svg]:px-3",
        lg: "h-10 rounded-md px-6 has-[>svg]:px-4",
        icon: "size-9",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  },
);

export interface ButtonProps
  extends React.ComponentProps<"button">,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean;
  loading?: boolean;
}

function Button({
  className,
  variant,
  size,
  asChild = false,
  loading = false,
  disabled,
  children,
  ...props
}: ButtonProps) {
  const Comp = asChild ? Slot : "button";

  // When asChild is used we must not inject extra DOM nodes (Slot requires a
  // single child), so the spinner is only rendered for the native button.
  if (asChild) {
    return (
      <Comp
        data-slot="button"
        className={cn(buttonVariants({ variant, size }), className)}
        {...props}
      >
        {children}
      </Comp>
    );
  }

  return (
    <Comp
      data-slot="button"
      className={cn(buttonVariants({ variant, size }), className)}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      {...props}
    >
      {loading && <Loader2 className="animate-spin" aria-hidden="true" />}
      {children}
    </Comp>
  );
}

export { Button, buttonVariants };
