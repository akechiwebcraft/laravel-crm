import type { Meta, StoryObj } from "@storybook/react-vite";

import { ScrollArea, ScrollBar } from "./scroll-area";

const meta = {
  title: "Components/ScrollArea",
  component: ScrollArea,
  tags: ["autodocs"],
  parameters: { layout: "centered" },
} satisfies Meta<typeof ScrollArea>;
export default meta;
type Story = StoryObj<typeof meta>;

const activity = Array.from({ length: 24 }).map((_, i) => ({
  id: i + 1,
  text: `Logged call with prospect #${i + 1}`,
}));

export const Vertical: Story = {
  render: () => (
    <ScrollArea className="h-64 w-72 rounded-md border border-border">
      <div className="p-4">
        <h4 className="mb-3 text-sm font-medium text-foreground">
          Recent activity
        </h4>
        <ul className="flex flex-col gap-2">
          {activity.map((item) => (
            <li
              key={item.id}
              className="rounded-md bg-muted px-3 py-2 text-sm text-muted-foreground"
            >
              {item.text}
            </li>
          ))}
        </ul>
      </div>
    </ScrollArea>
  ),
};

export const Horizontal: Story = {
  render: () => (
    <ScrollArea className="w-80 rounded-md border border-border whitespace-nowrap">
      <div className="flex gap-3 p-4">
        {Array.from({ length: 12 }).map((_, i) => (
          <div
            key={i}
            className="flex size-28 shrink-0 items-center justify-center rounded-md bg-muted text-sm text-muted-foreground"
          >
            Stage {i + 1}
          </div>
        ))}
      </div>
      <ScrollBar orientation="horizontal" />
    </ScrollArea>
  ),
};
