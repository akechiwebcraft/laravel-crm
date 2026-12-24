import type { Meta, StoryObj } from "@storybook/react-vite";
import { Tag } from "lucide-react";

import { Chip } from "./chip";

const meta = {
  title: "Components/Chip",
  component: Chip,
  tags: ["autodocs"],
  parameters: { layout: "centered" },
  argTypes: {
    variant: {
      control: "select",
      options: [
        "default",
        "secondary",
        "destructive",
        "outline",
        "success",
        "warning",
        "info",
      ],
    },
  },
} satisfies Meta<typeof Chip>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = { args: { children: "Enterprise" } };

export const Removable: Story = {
  args: {
    variant: "secondary",
    removable: true,
    children: "High priority",
    onRemove: () => {},
  },
};

export const WithLeadingIcon: Story = {
  args: {
    variant: "outline",
    removable: true,
    onRemove: () => {},
    children: (
      <>
        <Tag />
        Marketing
      </>
    ),
  },
};

export const Variants: Story = {
  render: () => (
    <div className="flex flex-wrap gap-2">
      <Chip variant="default">Default</Chip>
      <Chip variant="secondary">Secondary</Chip>
      <Chip variant="success" removable onRemove={() => {}}>
        Won
      </Chip>
      <Chip variant="warning" removable onRemove={() => {}}>
        At risk
      </Chip>
      <Chip variant="destructive" removable onRemove={() => {}}>
        Lost
      </Chip>
      <Chip variant="info">New</Chip>
    </div>
  ),
};
