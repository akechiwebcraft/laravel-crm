import type { Meta, StoryObj } from "@storybook/react-vite";

const meta = {
  title: "Design System/Introduction",
  parameters: { layout: "fullscreen" },
} satisfies Meta;
export default meta;
type Story = StoryObj;

export const Overview: Story = {
  render: () => (
    <div className="mx-auto max-w-3xl bg-background p-10 text-foreground">
      <div className="mb-8 flex items-center gap-3">
        <div className="grid size-11 place-items-center rounded-xl bg-gradient-to-br from-primary to-info text-lg font-bold text-primary-foreground">
          R
        </div>
        <div>
          <h1 className="text-2xl font-bold tracking-tight">
            AKechi CRM Design System
          </h1>
          <p className="text-sm text-muted-foreground">
            @rocketcrm/ui — enterprise UI primitives & patterns
          </p>
        </div>
      </div>

      <p className="mb-6 text-base leading-relaxed text-muted-foreground">
        A production-ready component library built on{" "}
        <strong className="text-foreground">React 19</strong>,{" "}
        <strong className="text-foreground">Tailwind CSS v4</strong>,{" "}
        <strong className="text-foreground">Shadcn/UI</strong> conventions, and{" "}
        <strong className="text-foreground">Radix</strong> primitives. Every
        component is themeable (light/dark), accessible (WCAG 2.1 AA), and
        reusable across all AKechi CRM modules.
      </p>

      <h2 className="mt-8 mb-2 text-lg font-semibold">Installation</h2>
      <pre className="overflow-x-auto rounded-lg border border-border bg-muted p-4 font-mono text-xs">
        {`// 1. Import the stylesheet once at your app root
import "@rocketcrm/ui/styles.css";

// 2. Wrap your tree for theming
import { ThemeProvider } from "@rocketcrm/ui";

<ThemeProvider defaultTheme="system">{children}</ThemeProvider>

// 3. Use components anywhere
import { Button, Card, DataTable, PageHeader } from "@rocketcrm/ui";`}
      </pre>

      <h2 className="mt-8 mb-3 text-lg font-semibold">What&apos;s inside</h2>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {[
          ["Foundation", "Design tokens, light/dark themes, typography, spacing, elevation, icons"],
          ["Forms & inputs", "Button, Input, Select, Combobox, Checkbox, Radio, Switch, Slider…"],
          ["Data display", "Card, Badge, Chip, Avatar, Table, DataTable, Skeleton, EmptyState"],
          ["Overlays", "Dialog, Sheet/Drawer, Popover, Dropdown, Tooltip, Command palette, Toasts"],
          ["Navigation", "Tabs, Accordion, Breadcrumbs, PageHeader, responsive Grid, layouts"],
          ["Visualization", "Charts, Calendar, Date pickers, Timeline, Kanban board"],
        ].map(([title, body]) => (
          <div
            key={title}
            className="rounded-lg border border-border bg-card p-4"
          >
            <h3 className="mb-1 text-sm font-semibold">{title}</h3>
            <p className="text-xs text-muted-foreground">{body}</p>
          </div>
        ))}
      </div>

      <h2 className="mt-8 mb-2 text-lg font-semibold">Principles</h2>
      <ul className="list-disc space-y-1 ps-5 text-sm text-muted-foreground">
        <li>Semantic tokens only — never hardcode colors.</li>
        <li>Accessible by default — keyboard, focus rings, ARIA via Radix.</li>
        <li>Composable — small primitives compose into rich patterns.</li>
        <li>Themed — every component works in light and dark.</li>
      </ul>
    </div>
  ),
};
