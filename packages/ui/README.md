# @rocketcrm/ui

The **AKechi CRM Enterprise Design System** — a production-ready React component
library shared across all AKechi CRM modules. Built with **React 19**,
**TypeScript**, **Tailwind CSS v4** (CSS-first), **Shadcn/UI** conventions, and
**Radix** primitives, documented in **Storybook**.

> Reusable components only — no business pages. Every component is themeable
> (light/dark), accessible (WCAG 2.1 AA), responsive, and fully typed.

## Quick start

```tsx
// 1. Import the stylesheet once at your app root (layout.tsx / _app.tsx):
import "@rocketcrm/ui/styles.css";

// 2. Wrap the tree to enable theming (mark the layout "use client" in Next.js):
import { ThemeProvider } from "@rocketcrm/ui";

export default function Root({ children }) {
  return <ThemeProvider defaultTheme="system">{children}</ThemeProvider>;
}

// 3. Use components anywhere:
import { Button, Card, DataTable, PageHeader, ThemeToggle } from "@rocketcrm/ui";
```

## Storybook

```bash
npm run ui:storybook          # dev server on :6006
npm run ui:build-storybook    # static build → packages/ui/storybook-static
npm run typecheck             # (or: nx run @rocketcrm/ui:typecheck)
```

Storybook is organized as **Design System** (Introduction, Colors, Typography,
Spacing, Icons), **Components** (primitives), and **Patterns** (composed).
The a11y addon runs axe on every story.

## What's inside

| Layer            | Components |
| ---------------- | --------- |
| **Foundation**   | Design tokens, `ThemeProvider`/`useTheme`/`ThemeToggle`, typed `tokens` export |
| **Forms**        | Button, Input, Textarea, Label, Select, Combobox, Checkbox, RadioGroup, Switch, Slider |
| **Data display** | Card, Badge, Chip, Avatar (+AvatarGroup), Table, DataTable, Skeleton, Spinner, EmptyState |
| **Overlays**     | Dialog, Sheet (Drawer), Popover, DropdownMenu, Tooltip, Command, CommandPalette, Alert, Toaster (Sonner) |
| **Navigation**   | Tabs, Accordion, Breadcrumb, ScrollArea, Separator |
| **Layout**       | PageHeader, PageContainer, Section, responsive Grid |
| **Visualization**| Charts (Recharts), Calendar, DatePicker/DateRangePicker, Timeline, Kanban |

## Design tokens

Tokens are CSS variables defined in [`src/styles/globals.css`](./src/styles/globals.css)
and mapped to Tailwind utilities (`bg-primary`, `text-muted-foreground`,
`border-border`, `bg-success`, `--color-chart-1`…). The brand is **indigo**.
Switch themes by toggling the `light`/`dark` class on `<html>` (handled by
`ThemeProvider`). A typed mirror is available via `import { tokens } from "@rocketcrm/ui"`.

## Authoring

See [`CONVENTIONS.md`](./CONVENTIONS.md) for the binding contract: modern
Shadcn function-component style with `data-slot`, `cva` variants, `cn()` class
merging, semantic-token-only colors, and the accessibility requirements every
component must meet.
