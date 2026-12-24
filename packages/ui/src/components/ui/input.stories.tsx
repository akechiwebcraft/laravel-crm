import type { Meta, StoryObj } from "@storybook/react-vite";

import { Input } from "./input";

const meta = {
  title: "Components/Input",
  component: Input,
  tags: ["autodocs"],
  parameters: { layout: "centered" },
} satisfies Meta<typeof Input>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  args: { placeholder: "you@rocketcrm.com" },
};

export const WithValue: Story = {
  args: { defaultValue: "Acme Inc." },
};

export const Disabled: Story = {
  args: { placeholder: "Disabled", disabled: true },
};

export const Invalid: Story = {
  args: {
    placeholder: "Invalid",
    defaultValue: "bad value",
    "aria-invalid": true,
  },
};

export const Password: Story = {
  args: { type: "password", defaultValue: "supersecret" },
};

export const File: Story = {
  args: { type: "file" },
};
