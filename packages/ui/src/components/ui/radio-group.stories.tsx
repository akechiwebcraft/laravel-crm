import type { Meta, StoryObj } from "@storybook/react-vite";

import { Label } from "./label";
import { RadioGroup, RadioGroupItem } from "./radio-group";

const meta = {
  title: "Components/RadioGroup",
  component: RadioGroup,
  tags: ["autodocs"],
  parameters: { layout: "centered" },
} satisfies Meta<typeof RadioGroup>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  render: () => (
    <RadioGroup defaultValue="email">
      <div className="flex items-center gap-2">
        <RadioGroupItem value="email" id="r-email" />
        <Label htmlFor="r-email">Email</Label>
      </div>
      <div className="flex items-center gap-2">
        <RadioGroupItem value="sms" id="r-sms" />
        <Label htmlFor="r-sms">SMS</Label>
      </div>
      <div className="flex items-center gap-2">
        <RadioGroupItem value="push" id="r-push" />
        <Label htmlFor="r-push">Push notification</Label>
      </div>
    </RadioGroup>
  ),
};

export const Disabled: Story = {
  render: () => (
    <RadioGroup defaultValue="a" disabled>
      <div className="flex items-center gap-2">
        <RadioGroupItem value="a" id="d-a" />
        <Label htmlFor="d-a">Option A</Label>
      </div>
      <div className="flex items-center gap-2">
        <RadioGroupItem value="b" id="d-b" />
        <Label htmlFor="d-b">Option B</Label>
      </div>
    </RadioGroup>
  ),
};
