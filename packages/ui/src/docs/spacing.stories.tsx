import type { Meta, StoryObj } from "@storybook/react-vite";

const meta = {
  title: "Design System/Spacing",
  parameters: { layout: "fullscreen" },
  tags: ["autodocs"],
} satisfies Meta;
export default meta;
type Story = StoryObj;

const SPACING = [
  ["0.5", "2px"],
  ["1", "4px"],
  ["2", "8px"],
  ["3", "12px"],
  ["4", "16px"],
  ["6", "24px"],
  ["8", "32px"],
  ["12", "48px"],
  ["16", "64px"],
] as const;

const RADII = [
  ["rounded-sm", "--radius-sm"],
  ["rounded-md", "--radius-md"],
  ["rounded-lg", "--radius-lg"],
  ["rounded-xl", "--radius-xl"],
  ["rounded-2xl", "--radius-2xl"],
  ["rounded-full", "9999px"],
] as const;

const SHADOWS = [
  ["shadow-xs", "--shadow-xs"],
  ["shadow-sm", "--shadow-sm"],
  ["shadow-md", "--shadow-md"],
  ["shadow-lg", "--shadow-lg"],
  ["shadow-xl", "--shadow-xl"],
] as const;

export const Scales: Story = {
  render: () => (
    <div className="space-y-10 bg-background p-8 text-foreground">
      <section>
        <h2 className="mb-1 text-lg font-semibold">Spacing</h2>
        <p className="mb-4 text-sm text-muted-foreground">
          4px base unit. Use for padding, margin, and gap.
        </p>
        <div className="space-y-2">
          {SPACING.map(([step, px]) => (
            <div key={step} className="flex items-center gap-4">
              <code className="w-16 text-2xs text-muted-foreground">
                {step}
              </code>
              <div
                className="h-4 rounded-sm bg-primary"
                style={{ width: `var(--spacing, 0.25rem)` }}
              >
                <div
                  className="h-4 rounded-sm bg-primary"
                  style={{ width: `calc(${step} * 0.25rem)` }}
                />
              </div>
              <span className="text-2xs text-muted-foreground">{px}</span>
            </div>
          ))}
        </div>
      </section>

      <section>
        <h2 className="mb-4 text-lg font-semibold">Radius</h2>
        <div className="flex flex-wrap gap-6">
          {RADII.map(([cls, token]) => (
            <div key={cls} className="text-center">
              <div
                className={`${cls} mb-2 size-20 border border-border bg-accent`}
              />
              <code className="block text-2xs text-muted-foreground">
                {cls}
              </code>
              <code className="block text-2xs text-muted-foreground">
                {token}
              </code>
            </div>
          ))}
        </div>
      </section>

      <section>
        <h2 className="mb-4 text-lg font-semibold">Elevation</h2>
        <div className="flex flex-wrap gap-8 p-2">
          {SHADOWS.map(([cls, token]) => (
            <div key={cls} className="text-center">
              <div className={`${cls} mb-3 size-20 rounded-lg bg-card`} />
              <code className="block text-2xs text-muted-foreground">
                {cls}
              </code>
              <code className="block text-2xs text-muted-foreground">
                {token}
              </code>
            </div>
          ))}
        </div>
      </section>
    </div>
  ),
};
