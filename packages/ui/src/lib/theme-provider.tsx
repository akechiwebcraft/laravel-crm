"use client";

import * as React from "react";

type Theme = "light" | "dark" | "system";
type ResolvedTheme = "light" | "dark";

interface ThemeProviderState {
  /** The user's selected preference. */
  theme: Theme;
  /** The concrete theme applied to the DOM (`system` resolved to light/dark). */
  resolvedTheme: ResolvedTheme;
  setTheme: (theme: Theme) => void;
  toggleTheme: () => void;
}

const ThemeProviderContext = React.createContext<ThemeProviderState | undefined>(
  undefined,
);

function getSystemTheme(): ResolvedTheme {
  if (typeof window === "undefined") return "light";
  return window.matchMedia("(prefers-color-scheme: dark)").matches
    ? "dark"
    : "light";
}

export interface ThemeProviderProps {
  children: React.ReactNode;
  /** Initial theme before any stored preference is read. */
  defaultTheme?: Theme;
  /** localStorage key used to persist the preference. */
  storageKey?: string;
  /** Element that receives the `light`/`dark` class. Defaults to <html>. */
  attributeTarget?: "html" | "body";
}

/**
 * Framework-agnostic theme provider. Persists preference, honors the OS
 * `system` setting, and reacts to OS theme changes live. Works in Next.js
 * App Router (mark the consuming layout `"use client"` or wrap here).
 */
export function ThemeProvider({
  children,
  defaultTheme = "system",
  storageKey = "rocketcrm-theme",
  attributeTarget = "html",
}: ThemeProviderProps) {
  const [theme, setThemeState] = React.useState<Theme>(defaultTheme);

  // Hydrate from storage once on mount.
  React.useEffect(() => {
    try {
      const stored = window.localStorage.getItem(storageKey) as Theme | null;
      if (stored) setThemeState(stored);
    } catch {
      /* storage unavailable — fall back to default */
    }
  }, [storageKey]);

  const resolvedTheme: ResolvedTheme =
    theme === "system" ? getSystemTheme() : theme;

  // Apply class to the DOM target whenever the resolved theme changes.
  React.useEffect(() => {
    const root =
      attributeTarget === "body" ? document.body : document.documentElement;
    root.classList.remove("light", "dark");
    root.classList.add(resolvedTheme);
    root.style.colorScheme = resolvedTheme;
  }, [resolvedTheme, attributeTarget]);

  // Live-react to OS changes while in `system` mode.
  React.useEffect(() => {
    if (theme !== "system") return;
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = () => {
      const next = media.matches ? "dark" : "light";
      const root =
        attributeTarget === "body" ? document.body : document.documentElement;
      root.classList.remove("light", "dark");
      root.classList.add(next);
      root.style.colorScheme = next;
    };
    media.addEventListener("change", onChange);
    return () => media.removeEventListener("change", onChange);
  }, [theme, attributeTarget]);

  const setTheme = React.useCallback(
    (next: Theme) => {
      try {
        window.localStorage.setItem(storageKey, next);
      } catch {
        /* ignore */
      }
      setThemeState(next);
    },
    [storageKey],
  );

  const toggleTheme = React.useCallback(() => {
    setTheme(resolvedTheme === "dark" ? "light" : "dark");
  }, [resolvedTheme, setTheme]);

  const value = React.useMemo<ThemeProviderState>(
    () => ({ theme, resolvedTheme, setTheme, toggleTheme }),
    [theme, resolvedTheme, setTheme, toggleTheme],
  );

  return (
    <ThemeProviderContext.Provider value={value}>
      {children}
    </ThemeProviderContext.Provider>
  );
}

/** Access and control the active theme. Must be used inside <ThemeProvider>. */
export function useTheme(): ThemeProviderState {
  const ctx = React.useContext(ThemeProviderContext);
  if (ctx === undefined) {
    throw new Error("useTheme must be used within a <ThemeProvider>");
  }
  return ctx;
}
