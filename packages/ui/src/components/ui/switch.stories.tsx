import type { Meta, StoryObj } from "@storybook/react-vite";

import { Label } from "./label";
import { Switch } from "./switch";

const meta = {
  title: "Components/Switch",
  component: Switch,
  tags: ["autodocs"],
  parameters: { layout: "centered" },
} satisfies Meta<typeof Switch>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = { args: { "aria-label": "Toggle" } };
export const Checked: Story = {
  args: { defaultChecked: true, "aria-label": "Toggle" },
};
export const Disabled: Story = {
  args: { disabled: true, "aria-label": "Toggle" },
};
export const DisabledChecked: Story = {
  args: { disabled: true, defaultChecked: true, "aria-label": "Toggle" },
};

export const WithLabel: Story = {
  render: () => (
    <div className="flex items-center gap-2">
      <Switch id="marketing" defaultChecked />
      <Label htmlFor="marketing">Send marketing emails</Label>
    </div>
  ),
};
