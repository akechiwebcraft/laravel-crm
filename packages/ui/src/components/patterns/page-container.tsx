import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";

import { cn } from "@/lib/utils";

const pageContainerVariants = cva("mx-auto w-full px-4 sm:px-6 lg:px-8", {
  variants: {
    size: {
      sm: "max-w-3xl",
      default: "max-w-5xl",
      lg: "max-w-7xl",
      full: "max-w-none",
    },
  },
  defaultVariants: {
    size: "default",
  },
});

export interface PageContainerProps
  extends React.ComponentProps<"div">,
    VariantProps<typeof pageContainerVariants> {}

/**
 * Standard centered content wrapper for a page body. Constrains the maximum
 * width per `size` and applies responsive horizontal padding.
 */
function PageContainer({ className, size, ...props }: PageContainerProps) {
  return (
    <div
      data-slot="page-container"
      className={cn(pageContainerVariants({ size }), className)}
      {...props}
    />
  );
}

export { PageContainer, pageContainerVariants };
