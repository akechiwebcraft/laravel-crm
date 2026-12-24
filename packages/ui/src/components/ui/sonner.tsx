"use client";

import * as React from "react";
import { Toaster as SonnerToaster, toast } from "sonner";

import { useTheme } from "@/lib/theme-provider";

type ToasterProps = React.ComponentProps<typeof SonnerToaster>;

/**
 * Themed toaster wired to AKechi CRM design tokens. Reads the active theme
 * from <ThemeProvider> (which toggles the `.dark` class) and maps the
 * success/error/warning/info palettes to our semantic CSS variables so
 * toasts stay on-brand in both light and dark modes.
 */
function Toaster({ ...props }: ToasterProps) {
  // useTheme may be unavailable if no provider is mounted; fall back to system.
  let theme: ToasterProps["theme"] = "system";
  try {
    const ctx = useTheme();
    theme = ctx.theme as ToasterProps["theme"];
  } catch {
    theme = "system";
  }

  return (
    <SonnerToaster
      data-slot="sonner"
      theme={theme}
      className="toaster group"
      style={
        {
          "--normal-bg": "var(--popover)",
          "--normal-text": "var(--popover-foreground)",
          "--normal-border": "var(--border)",
          "--success-bg": "var(--success)",
          "--success-text": "var(--success-foreground)",
          "--success-border": "var(--success)",
          "--error-bg": "var(--destructive)",
          "--error-text": "var(--destructive-foreground)",
          "--error-border": "var(--destructive)",
          "--warning-bg": "var(--warning)",
          "--warning-text": "var(--warning-foreground)",
          "--warning-border": "var(--warning)",
          "--info-bg": "var(--info)",
          "--info-text": "var(--info-foreground)",
          "--info-border": "var(--info)",
          "--border-radius": "var(--radius-md)",
        } as React.CSSProperties
      }
      toastOptions={{
        classNames: {
          toast:
            "group toast group-[.toaster]:bg-popover group-[.toaster]:text-popover-foreground group-[.toaster]:border-border group-[.toaster]:shadow-lg",
          description: "group-[.toast]:text-muted-foreground",
          actionButton:
            "group-[.toast]:bg-primary group-[.toast]:text-primary-foreground",
          cancelButton:
            "group-[.toast]:bg-muted group-[.toast]:text-muted-foreground",
        },
      }}
      {...props}
    />
  );
}

export { Toaster, toast };
