import type { Meta, StoryObj } from "@storybook/react-vite";

import { Input } from "./input";
import { Label } from "./label";

const meta = {
  title: "Components/Label",
  component: Label,
  tags: ["autodocs"],
  parameters: { layout: "centered" },
} satisfies Meta<typeof Label>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  args: { htmlFor: "email", children: "Email address" },
};

export const WithInput: Story = {
  render: () => (
    <div className="grid w-72 gap-2">
      <Label htmlFor="company">Company name</Label>
      <Input id="company" placeholder="Acme Inc." />
    </div>
  ),
};

export const PeerDisabled: Story = {
  render: () => (
    <div className="grid w-72 gap-2">
      <Input id="disabled" className="peer" placeholder="Disabled" disabled />
      <Label htmlFor="disabled">This label dims when disabled</Label>
    </div>
  ),
};
