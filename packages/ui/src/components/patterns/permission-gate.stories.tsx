import type { Meta, StoryObj } from "@storybook/react-vite";
import { PermissionGate } from "./permission-gate";
import { Badge } from "../ui/badge";

const meta = {
  title: "Patterns/PermissionGate",
  component: PermissionGate,
  tags: ["autodocs"],
  parameters: { layout: "padded" },
} satisfies Meta<typeof PermissionGate>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Allowed: Story = {
  args: {
    can: () => true,
    permission: "crm.lead.create",
    children: <Badge>Visible — permission granted</Badge>,
  },
};

export const Denied: Story = {
  args: {
    can: () => false,
    permission: "crm.lead.create",
    fallback: <Badge variant="outline">Fallback — permission denied</Badge>,
    children: <Badge>Hidden</Badge>,
  },
};
