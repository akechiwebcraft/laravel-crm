"use client";

/**
 * Density toggle (doc 12) — comfortable/compact, controlled. Persistence is
 * an app concern (localStorage today, server prefs once doc 22 lands); this
 * component only renders the control.
 */
import { Rows3, Rows4 } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "../ui/button";

export type Density = "comfortable" | "compact";

export interface DensityToggleProps {
  value: Density;
  onChange: (next: Density) => void;
  className?: string;
}

export function DensityToggle({ value, onChange, className }: DensityToggleProps) {
  return (
    <div
      role="group"
      aria-label="Table density"
      className={cn("inline-flex items-center rounded-md border p-0.5", className)}
    >
      <Button
        type="button"
        variant="ghost"
        size="sm"
        aria-pressed={value === "comfortable"}
        data-active={value === "comfortable"}
        onClick={() => onChange("comfortable")}
        className="h-7 gap-1.5 px-2 text-xs data-[active=true]:bg-muted data-[active=true]:text-foreground"
      >
        <Rows3 className="size-3.5" aria-hidden="true" />
        Comfortable
      </Button>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        aria-pressed={value === "compact"}
        data-active={value === "compact"}
        onClick={() => onChange("compact")}
        className="h-7 gap-1.5 px-2 text-xs data-[active=true]:bg-muted data-[active=true]:text-foreground"
      >
        <Rows4 className="size-3.5" aria-hidden="true" />
        Compact
      </Button>
    </div>
  );
}
