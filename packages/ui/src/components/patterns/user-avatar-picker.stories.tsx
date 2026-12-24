import { useState } from "react";
import type { Meta, StoryObj } from "@storybook/react-vite";

import { UserAvatarPicker, type UserAvatarPickerOption } from "./user-avatar-picker";

const OPTIONS: UserAvatarPickerOption[] = [
  { id: "u1", name: "Ada Lovelace" },
  { id: "u2", name: "Grace Hopper" },
  { id: "u3", name: "Alan Turing" },
];

const meta = {
  title: "Patterns/UserAvatarPicker",
  component: UserAvatarPicker,
  tags: ["autodocs"],
  parameters: { layout: "padded" },
} satisfies Meta<typeof UserAvatarPicker>;
export default meta;
type Story = StoryObj<typeof meta>;

function SingleDemo() {
  const [value, setValue] = useState<string | null>(null);
  return <UserAvatarPicker options={OPTIONS} value={value} onChange={setValue} placeholder="Assign to…" />;
}

function MultiDemo() {
  const [value, setValue] = useState<string[]>(["u1"]);
  return <UserAvatarPicker mode="multi" options={OPTIONS} value={value} onChange={setValue} placeholder="Add recipients…" />;
}

export const SingleSelect: Story = { args: { options: OPTIONS }, render: () => <SingleDemo /> };
export const MultiSelect: Story = { args: { options: OPTIONS, mode: "multi" }, render: () => <MultiDemo /> };
