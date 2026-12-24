"use client";

import * as React from "react";
import { Monitor, Moon, Sun } from "lucide-react";

import { cn } from "./utils";
import { useTheme } from "./theme-provider";

const ORDER = ["light", "dark", "system"] as const;
const ICONS = { light: Sun, dark: Moon, system: Monitor } as const;
const LABELS = { light: "Light", dark: "Dark", system: "System" } as const;

export interface ThemeToggleProps
  extends React.ComponentPropsWithoutRef<"button"> {
  /** Render the current theme's name beside the icon. */
  showLabel?: boolean;
}

/**
 * Self-contained icon button that cycles light → dark → system.
 * Requires a surrounding <ThemeProvider>. Fully keyboard + SR accessible.
 */
export const ThemeToggle = React.forwardRef<
  HTMLButtonElement,
  ThemeToggleProps
>(function ThemeToggle({ className, showLabel = false, ...props }, ref) {
  const { theme, setTheme } = useTheme();
  const Icon = ICONS[theme];

  const cycle = () => {
    const next = ORDER[(ORDER.indexOf(theme) + 1) % ORDER.length];
    setTheme(next);
  };

  return (
    <button
      ref={ref}
      type="button"
      onClick={cycle}
      aria-label={`Switch theme (current: ${LABELS[theme]})`}
      title={`Theme: ${LABELS[theme]}`}
      className={cn(
        "inline-flex h-9 items-center justify-center gap-2 rounded-md border border-input bg-transparent px-3 text-sm font-medium",
        "transition-colors hover:bg-accent hover:text-accent-foreground",
        "focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none",
        showLabel ? "px-3" : "w-9 px-0",
        className,
      )}
      {...props}
    >
      <Icon className="size-4 shrink-0" aria-hidden="true" />
      {showLabel && <span>{LABELS[theme]}</span>}
    </button>
  );
});
