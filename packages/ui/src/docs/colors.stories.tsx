import type { Meta, StoryObj } from "@storybook/react-vite";

/**
 * Color tokens are CSS variables (see styles/globals.css) surfaced as Tailwind
 * utilities. Always reference the semantic role (bg-primary), never a raw hue.
 */
const meta = {
  title: "Design System/Colors",
  parameters: { layout: "fullscreen" },
  tags: ["autodocs"],
} satisfies Meta;
export default meta;
type Story = StoryObj;

const SEMANTIC = [
  ["background", "foreground"],
  ["card", "card-foreground"],
  ["popover", "popover-foreground"],
  ["primary", "primary-foreground"],
  ["secondary", "secondary-foreground"],
  ["muted", "muted-foreground"],
  ["accent", "accent-foreground"],
  ["destructive", "destructive-foreground"],
  ["success", "success-foreground"],
  ["warning", "warning-foreground"],
  ["info", "info-foreground"],
] as const;

const LINES = ["border", "input", "ring"] as const;
const CHARTS = ["chart-1", "chart-2", "chart-3", "chart-4", "chart-5"] as const;
const SIDEBAR = [
  "sidebar",
  "sidebar-foreground",
  "sidebar-primary",
  "sidebar-accent",
  "sidebar-border",
] as const;

function Swatch({ name, fg }: { name: string; fg?: string }) {
  return (
    <div className="overflow-hidden rounded-lg border border-border">
      <div
        className="flex h-20 items-end p-2"
        style={{
          background: `var(--color-${name})`,
          color: fg ? `var(--color-${fg})` : undefined,
        }}
      >
        {fg && <span className="text-xs font-medium">Aa</span>}
      </div>
      <div className="bg-card px-2 py-1.5">
        <code className="text-2xs text-foreground">--color-{name}</code>
      </div>
    </div>
  );
}

function Grid({ items }: { items: readonly (readonly string[] | string)[] }) {
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
      {items.map((it) =>
        Array.isArray(it) ? (
          <Swatch key={it[0]} name={it[0]} fg={it[1]} />
        ) : (
          <Swatch key={it as string} name={it as string} />
        ),
      )}
    </div>
  );
}

function Palette() {
  return (
    <div className="space-y-8 bg-background p-8 text-foreground">
      <div>
        <h2 className="mb-1 text-lg font-semibold">Semantic roles</h2>
        <p className="mb-4 text-sm text-muted-foreground">
          Background / foreground pairs. The same names resolve to different
          values in light and dark — toggle the theme in the toolbar.
        </p>
        <Grid items={SEMANTIC} />
      </div>
      <div>
        <h2 className="mb-4 text-lg font-semibold">Lines &amp; fields</h2>
        <Grid items={LINES} />
      </div>
      <div>
        <h2 className="mb-4 text-lg font-semibold">Chart palette</h2>
        <Grid items={CHARTS} />
      </div>
      <div>
        <h2 className="mb-4 text-lg font-semibold">Sidebar shell</h2>
        <Grid items={SIDEBAR} />
      </div>
    </div>
  );
}

export const Palette_: Story = { name: "Palette", render: () => <Palette /> };
