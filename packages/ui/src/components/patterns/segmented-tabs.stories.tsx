import * as React from "react";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { SegmentedTabs, SegmentedTabsClient } from "./segmented-tabs";

const meta = {
  title: "Patterns/SegmentedTabs",
  tags: ["autodocs"],
  parameters: { layout: "padded" },
} satisfies Meta;
export default meta;
type Story = StoryObj;

export const LinkBased: Story = {
  render: () => (
    <SegmentedTabs
      activeKey="open"
      items={[
        { key: "open", label: "Open", href: "#" },
        { key: "lost", label: "Lost", href: "#" },
        { key: "won", label: "Won", href: "#" },
      ]}
    />
  ),
};

function ClientDemo() {
  const [active, setActive] = React.useState("current");
  return (
    <SegmentedTabsClient
      activeKey={active}
      onChange={setActive}
      items={[
        { key: "current", label: "Current" },
        { key: "past", label: "Past" },
      ]}
    />
  );
}

export const ClientState: Story = {
  render: () => <ClientDemo />,
};
