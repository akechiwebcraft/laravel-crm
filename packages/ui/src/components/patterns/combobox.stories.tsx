import * as React from "react";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { Building2, Crown, User } from "lucide-react";

import { Combobox } from "./combobox";

const meta = {
  title: "Patterns/Combobox",
  component: Combobox,
  tags: ["autodocs"],
  parameters: { layout: "centered" },
} satisfies Meta<typeof Combobox>;
export default meta;
// Showcase stories drive props via `render`; not binding required args.
type Story = StoryObj;

const frameworks = [
  { label: "Next.js", value: "next" },
  { label: "SvelteKit", value: "sveltekit" },
  { label: "Nuxt.js", value: "nuxt" },
  { label: "Remix", value: "remix" },
  { label: "Astro", value: "astro" },
];

export const Default: Story = {
  render: function Render() {
    const [value, setValue] = React.useState("");
    return (
      <Combobox
        options={frameworks}
        value={value}
        onValueChange={setValue}
        placeholder="Select framework…"
        searchPlaceholder="Search framework…"
        emptyText="No framework found."
      />
    );
  },
};

const roles = [
  { label: "Owner", value: "owner", icon: Crown },
  { label: "Member", value: "member", icon: User },
  { label: "Organization", value: "org", icon: Building2 },
];

export const WithIcons: Story = {
  render: function Render() {
    const [value, setValue] = React.useState("member");
    return (
      <Combobox
        options={roles}
        value={value}
        onValueChange={setValue}
        placeholder="Select role…"
      />
    );
  },
};

export const Disabled: Story = {
  render: () => (
    <Combobox options={frameworks} disabled placeholder="Disabled" />
  ),
};
