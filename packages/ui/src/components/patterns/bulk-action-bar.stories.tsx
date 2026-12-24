import type { Meta, StoryObj } from "@storybook/react-vite";
import { UserPlus, Trash2 } from "lucide-react";

import { BulkActionBar } from "./bulk-action-bar";

const meta = {
  title: "Patterns/BulkActionBar",
  component: BulkActionBar,
  tags: ["autodocs"],
  parameters: { layout: "padded" },
} satisfies Meta<typeof BulkActionBar>;
export default meta;
type Story = StoryObj<typeof meta>;

const actions = [
  {
    key: "assign",
    label: "Assign owner",
    permission: "crm.lead.update",
    icon: <UserPlus className="size-4" aria-hidden="true" />,
    onSelect: () => {},
  },
  {
    key: "delete",
    label: "Delete",
    permission: "crm.lead.delete",
    destructive: true,
    icon: <Trash2 className="size-4" aria-hidden="true" />,
    onSelect: () => {},
  },
];

export const PageSelection: Story = {
  args: {
    selectedCount: 12,
    totalMatching: 3000,
    actions,
    onClear: () => {},
    onSelectAllMatching: () => {},
  },
};

export const AllMatchingSelected: Story = {
  args: {
    selectedCount: 3000,
    totalMatching: 3000,
    allMatchingSelected: true,
    actions,
    onClear: () => {},
    onSelectAllMatching: () => {},
  },
};

export const PermissionGated: Story = {
  args: {
    selectedCount: 5,
    actions,
    onClear: () => {},
    can: (p: string) => p !== "crm.lead.delete",
  },
};
