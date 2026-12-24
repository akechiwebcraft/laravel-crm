import type { Meta, StoryObj } from "@storybook/react-vite";

const meta = {
  title: "Design System/Typography",
  parameters: { layout: "fullscreen" },
  tags: ["autodocs"],
} satisfies Meta;
export default meta;
type Story = StoryObj;

const SCALE = [
  ["text-4xl", "Display", "2.25rem / 36px"],
  ["text-3xl", "Page title (h1)", "1.875rem / 30px"],
  ["text-2xl", "Section (h2)", "1.5rem / 24px"],
  ["text-xl", "Subsection (h3)", "1.25rem / 20px"],
  ["text-lg", "Lead", "1.125rem / 18px"],
  ["text-base", "Body large", "1rem / 16px"],
  ["text-sm", "Body (default)", "0.875rem / 14px"],
  ["text-xs", "Caption", "0.75rem / 12px"],
  ["text-2xs", "Overline / meta", "0.6875rem / 11px"],
] as const;

const WEIGHTS = [
  ["font-normal", "400 Regular"],
  ["font-medium", "500 Medium"],
  ["font-semibold", "600 Semibold"],
  ["font-bold", "700 Bold"],
] as const;

export const Scale: Story = {
  render: () => (
    <div className="space-y-6 bg-background p-8 text-foreground">
      <div>
        <h2 className="mb-4 text-lg font-semibold">Type scale</h2>
        <div className="space-y-4">
          {SCALE.map(([cls, label, meta]) => (
            <div
              key={cls}
              className="flex flex-wrap items-baseline gap-x-6 gap-y-1 border-b border-border pb-4"
            >
              <span className={`${cls} font-semibold tracking-tight`}>
                The quick brown fox
              </span>
              <span className="text-sm text-muted-foreground">{label}</span>
              <code className="text-2xs text-muted-foreground">{cls}</code>
              <span className="ms-auto text-2xs text-muted-foreground">
                {meta}
              </span>
            </div>
          ))}
        </div>
      </div>

      <div>
        <h2 className="mb-4 text-lg font-semibold">Weights</h2>
        <div className="space-y-2">
          {WEIGHTS.map(([cls, label]) => (
            <p key={cls} className={`${cls} text-xl`}>
              {label} — AKechi CRM
            </p>
          ))}
        </div>
      </div>

      <div>
        <h2 className="mb-4 text-lg font-semibold">Monospace</h2>
        <pre className="rounded-lg border border-border bg-muted p-4 font-mono text-sm">
          {`const deal = { id: "D-1024", value: 48000 };`}
        </pre>
      </div>
    </div>
  ),
};
