import type { Meta, StoryObj } from "@storybook/react-vite";
import { Check } from "lucide-react";

import { Badge } from "./badge";

const meta = {
  title: "Components/Badge",
  component: Badge,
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
} satisfies Meta<typeof Badge>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = { args: { children: "Badge" } };
export const Secondary: Story = {
  args: { variant: "secondary", children: "Secondary" },
};
export const Destructive: Story = {
  args: { variant: "destructive", children: "Overdue" },
};
export const Outline: Story = {
  args: { variant: "outline", children: "Outline" },
};
export const Success: Story = {
  args: { variant: "success", children: "Active" },
};
export const Warning: Story = {
  args: { variant: "warning", children: "At risk" },
};
export const Info: Story = { args: { variant: "info", children: "New" } };

export const WithIcon: Story = {
  args: {
    variant: "success",
    children: (
      <>
        <Check />
        Verified
      </>
    ),
  },
};

export const AsLink: Story = {
  args: {
    asChild: true,
    children: <a href="#">Linked badge</a>,
  },
};
