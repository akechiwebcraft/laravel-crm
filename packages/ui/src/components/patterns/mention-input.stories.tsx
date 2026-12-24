import * as React from "react";
import type { Meta, StoryObj } from "@storybook/react-vite";

import { MentionInput, type MentionCandidate } from "./mention-input";

const PEOPLE: MentionCandidate[] = [
  { id: "u1", label: "Ada Lovelace" },
  { id: "u2", label: "Grace Hopper" },
  { id: "u3", label: "Alan Turing" },
];

function Demo() {
  const [value, setValue] = React.useState("Great work team, ");
  const searchUsers = React.useCallback(
    async (q: string) => PEOPLE.filter((p) => p.label.toLowerCase().includes(q.toLowerCase())),
    [],
  );
  return (
    <MentionInput
      value={value}
      onValueChange={setValue}
      onMention={(c) => console.log("mentioned", c)}
      searchUsers={searchUsers}
      placeholder="Type @ to mention someone…"
    />
  );
}

const meta = {
  title: "Patterns/MentionInput",
  component: MentionInput,
  tags: ["autodocs"],
  parameters: { layout: "padded" },
} satisfies Meta<typeof MentionInput>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  args: {
    value: "",
    onValueChange: () => {},
    onMention: () => {},
    searchUsers: async () => PEOPLE,
  },
  render: () => <Demo />,
};
