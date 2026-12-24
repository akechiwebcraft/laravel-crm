/**
 * AKechi CRM design tokens — the single source of truth, exported as typed JS
 * for non-CSS consumers (charts, canvas, email templates, design tooling).
 * The canonical runtime values live as CSS variables in `styles/globals.css`;
 * these mirror the token *names* and scales so code can reference them safely.
 */

/** CSS variable name for each semantic color role. */
export const colorVars = {
  background: "--color-background",
  foreground: "--color-foreground",
  card: "--color-card",
  cardForeground: "--color-card-foreground",
  popover: "--color-popover",
  popoverForeground: "--color-popover-foreground",
  primary: "--color-primary",
  primaryForeground: "--color-primary-foreground",
  secondary: "--color-secondary",
  secondaryForeground: "--color-secondary-foreground",
  muted: "--color-muted",
  mutedForeground: "--color-muted-foreground",
  accent: "--color-accent",
  accentForeground: "--color-accent-foreground",
  destructive: "--color-destructive",
  destructiveForeground: "--color-destructive-foreground",
  success: "--color-success",
  successForeground: "--color-success-foreground",
  warning: "--color-warning",
  warningForeground: "--color-warning-foreground",
  info: "--color-info",
  infoForeground: "--color-info-foreground",
  border: "--color-border",
  input: "--color-input",
  ring: "--color-ring",
} as const;

export type ColorRole = keyof typeof colorVars;

/** Resolve a color role to a `var(--…)` reference (with optional fallback). */
export function colorVar(role: ColorRole, fallback?: string): string {
  return fallback
    ? `var(${colorVars[role]}, ${fallback})`
    : `var(${colorVars[role]})`;
}

/** Categorical chart palette, in order. Use for series in charts/legends. */
export const chartColors = [
  "var(--color-chart-1)",
  "var(--color-chart-2)",
  "var(--color-chart-3)",
  "var(--color-chart-4)",
  "var(--color-chart-5)",
] as const;

/** Spacing scale (rem). Mirrors Tailwind's 4px base unit. */
export const spacing = {
  0: "0rem",
  px: "1px",
  0.5: "0.125rem",
  1: "0.25rem",
  1.5: "0.375rem",
  2: "0.5rem",
  3: "0.75rem",
  4: "1rem",
  5: "1.25rem",
  6: "1.5rem",
  8: "2rem",
  10: "2.5rem",
  12: "3rem",
  16: "4rem",
  20: "5rem",
  24: "6rem",
} as const;

/** Border-radius scale, keyed to `--radius`. */
export const radius = {
  sm: "var(--radius-sm)",
  md: "var(--radius-md)",
  lg: "var(--radius-lg)",
  xl: "var(--radius-xl)",
  "2xl": "var(--radius-2xl)",
  full: "9999px",
} as const;

/** Elevation tokens. */
export const shadow = {
  xs: "var(--shadow-xs)",
  sm: "var(--shadow-sm)",
  md: "var(--shadow-md)",
  lg: "var(--shadow-lg)",
  xl: "var(--shadow-xl)",
} as const;

/** Type scale (rem) with line-heights — see Typography stories. */
export const typeScale = {
  "2xs": { size: "0.6875rem", leading: "1rem" },
  xs: { size: "0.75rem", leading: "1rem" },
  sm: { size: "0.875rem", leading: "1.25rem" },
  base: { size: "1rem", leading: "1.5rem" },
  lg: { size: "1.125rem", leading: "1.75rem" },
  xl: { size: "1.25rem", leading: "1.75rem" },
  "2xl": { size: "1.5rem", leading: "2rem" },
  "3xl": { size: "1.875rem", leading: "2.25rem" },
  "4xl": { size: "2.25rem", leading: "2.5rem" },
} as const;

/** Responsive breakpoints (min-width, px) — match Tailwind defaults. */
export const breakpoints = {
  sm: 640,
  md: 768,
  lg: 1024,
  xl: 1280,
  "2xl": 1536,
} as const;

/** Animation/transition timing tokens. */
export const motion = {
  fast: "120ms",
  base: "180ms",
  slow: "260ms",
  easeOut: "cubic-bezier(0.16, 1, 0.3, 1)",
  easeInOut: "cubic-bezier(0.4, 0, 0.2, 1)",
} as const;
