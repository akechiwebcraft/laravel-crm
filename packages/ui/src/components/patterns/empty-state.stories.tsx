import type { Meta, StoryObj } from "@storybook/react-vite";
import { Inbox, Plus, Search, Users } from "lucide-react";

import { Button } from "../ui/button";
import { EmptyState } from "./empty-state";

const meta = {
  title: "Patterns/EmptyState",
  component: EmptyState,
  tags: ["autodocs"],
  parameters: { layout: "padded" },
  argTypes: {
    size: {
      control: "inline-radio",
      options: ["sm", "default", "lg"],
    },
  },
} satisfies Meta<typeof EmptyState>;
export default meta;
type Story = StoryObj<typeof meta>;

export const NoContacts: Story = {
  args: {
    icon: <Users aria-hidden="true" />,
    title: "No contacts yet",
    description:
      "Add your first contact to start tracking conversations and deals.",
    action: (
      <Button>
        <Plus aria-hidden="true" />
        Add contact
      </Button>
    ),
  },
};

export const NoResults: Story = {
  args: {
    icon: <Search aria-hidden="true" />,
    title: "No results found",
    description: "Try adjusting your filters or search terms.",
  },
};

export const EmptyInbox: Story = {
  args: {
    size: "lg",
    icon: <Inbox aria-hidden="true" />,
    title: "You're all caught up",
    description: "There are no tasks waiting for your attention.",
  },
};

export const Compact: Story = {
  args: {
    size: "sm",
    title: "No notes",
    description: "Notes you add will appear here.",
  },
};
