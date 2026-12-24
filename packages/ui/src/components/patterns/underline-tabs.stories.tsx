import type { Meta, StoryObj } from "@storybook/react-vite";
import { UnderlineTabs } from "./underline-tabs";

const meta = {
  title: "Patterns/UnderlineTabs",
  component: UnderlineTabs,
  tags: ["autodocs"],
  parameters: { layout: "padded" },
} satisfies Meta<typeof UnderlineTabs>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  args: {
    activeKey: "client",
    items: [
      { key: "client", label: "Client Projects", href: "#" },
      { key: "internal", label: "Internal Projects", href: "#" },
      { key: "requests", label: "Internal Project Requests", href: "#" },
    ],
  },
};
