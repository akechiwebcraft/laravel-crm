import type { Meta, StoryObj } from "@storybook/react-vite";

import { Slider } from "./slider";

const meta = {
  title: "Components/Slider",
  component: Slider,
  tags: ["autodocs"],
  parameters: { layout: "padded" },
} satisfies Meta<typeof Slider>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  args: { defaultValue: [40], max: 100, step: 1, "aria-label": "Value" },
  render: (args) => (
    <div className="w-72">
      <Slider {...args} />
    </div>
  ),
};

export const Range: Story = {
  args: { defaultValue: [25, 75], max: 100, step: 1 },
  render: (args) => (
    <div className="w-72">
      <Slider {...args} />
    </div>
  ),
};

export const Disabled: Story = {
  args: { defaultValue: [50], disabled: true },
  render: (args) => (
    <div className="w-72">
      <Slider {...args} />
    </div>
  ),
};
