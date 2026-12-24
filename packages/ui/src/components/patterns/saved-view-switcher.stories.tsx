import type { Meta, StoryObj } from "@storybook/react-vite";

import { SavedViewSwitcher, type SavedViewSummary } from "./saved-view-switcher";

const views: SavedViewSummary[] = [
  { id: "v1", name: "My open leads", shared: false, isDefault: true, personal: true },
  { id: "v2", name: "Hot leads this quarter", shared: true, isDefault: false, personal: false },
];

const meta = {
  title: "Patterns/SavedViewSwitcher",
  component: SavedViewSwitcher,
  tags: ["autodocs"],
  parameters: { layout: "padded" },
} satisfies Meta<typeof SavedViewSwitcher>;
export default meta;
type Story = StoryObj<typeof meta>;

export const WithViews: Story = {
  args: {
    views,
    activeId: "v1",
    canShare: true,
    onApply: () => {},
    onSaveCurrent: () => {},
    onDelete: () => {},
  },
};

export const Empty: Story = {
  args: { views: [], onApply: () => {}, onSaveCurrent: () => {} },
};
