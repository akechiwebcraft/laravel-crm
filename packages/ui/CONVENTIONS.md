# AKechi CRM Design System — Authoring Conventions

This is the binding contract for every component in `@rocketcrm/ui`. Follow it
exactly so components are consistent, themeable, accessible, and tree-shakeable.

## Stack

- React 19 + TypeScript, Tailwind CSS v4 (CSS-first, no JS config), Shadcn/UI
  conventions, Radix primitives, `class-variance-authority` (cva), `lucide-react`.
- Tokens are CSS variables defined in `src/styles/globals.css`. **Never hardcode
  colors** (no `#hex`, no `text-gray-500`). Use semantic Tailwind classes mapped
  to tokens: `bg-background text-foreground bg-primary text-primary-foreground
  bg-card border-border text-muted-foreground bg-destructive bg-success
  bg-warning bg-info bg-accent bg-secondary bg-popover` and their `-foreground`
  pairs, plus `ring-ring`, `bg-sidebar*`, `--color-chart-1..5`.

## File layout

- Primitives (shadcn-style) → `src/components/ui/<name>.tsx`
- Composed patterns → `src/components/patterns/<name>.tsx`
- Colocate a story: `<name>.stories.tsx` next to each component.
- Do **not** edit `src/index.ts`, `globals.css`, `lib/utils.ts`, or any file
  outside your assigned set — the barrel is assembled centrally.

## Component style (modern Shadcn / React 19)

- Use **function components with a `data-slot` attribute** — no `forwardRef`
  (React 19 passes `ref` as a normal prop). Spread `...props` and merge classes
  with `cn()`.
- Add `"use client";` as the first line for any component using state, effects,
  event handlers, Radix, or browser APIs. Pure layout components may omit it.
- Variants via `cva`; export the `xxxVariants` alongside the component.
- Import `cn` from `@/lib/utils`. Import sibling components by path, e.g.
  `import { Button } from "@/components/ui/button"`.

```tsx
"use client";
import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const fooVariants = cva("base classes", {
  variants: { variant: { default: "…", outline: "…" }, size: { sm: "…", md: "…" } },
  defaultVariants: { variant: "default", size: "md" },
});

export interface FooProps
  extends React.ComponentProps<"div">, VariantProps<typeof fooVariants> {}

export function Foo({ className, variant, size, ...props }: FooProps) {
  return (
    <div data-slot="foo" className={cn(fooVariants({ variant, size }), className)} {...props} />
  );
}
export { fooVariants };
```

For Radix-wrapped primitives, type props as
`React.ComponentProps<typeof RadixPrimitive.Part>` and forward `...props`.

## Accessibility (WCAG 2.1 AA — non-negotiable)

- Every interactive element is keyboard operable and has a visible focus ring:
  `focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none`.
- Icon-only controls require `aria-label` or an `.sr-only` label.
- Use Radix for anything with focus/roving/escape semantics (menus, dialogs,
  tabs, tooltips) — it ships the correct ARIA roles.
- Decorative icons get `aria-hidden="true"`. Disabled uses `disabled:opacity-50
  disabled:pointer-events-none` and the real `disabled`/`aria-disabled`.
- Respect color contrast; never encode meaning by color alone (pair with text/icon).
- Inputs support `aria-invalid` styling: `aria-invalid:border-destructive
  aria-invalid:ring-destructive/30`.

## Sizing & radius

- Default control height `h-9`; small `h-8`; large `h-10`. Radius via `rounded-md`
  / `rounded-lg` (tokenized). Standard transition: `transition-colors`.

## Stories

Each `*.stories.tsx`:

```tsx
import type { Meta, StoryObj } from "@storybook/react-vite";
import { Foo } from "./foo";

const meta = {
  title: "Components/Foo", // or "Patterns/Foo"
  component: Foo,
  tags: ["autodocs"],
  parameters: { layout: "centered" }, // "padded" for wide/layout components
} satisfies Meta<typeof Foo>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = { args: {} };
// Add stories covering each variant/size, states (disabled, loading, error),
// and a dark-mode-relevant example where useful.
```

Include an `autodocs` tag so docs pages generate. Cover every variant + key states.
