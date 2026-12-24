import type { Meta, StoryObj } from "@storybook/react-vite";

import { OnboardingChecklist } from "./onboarding-checklist";

const meta = {
  title: "Patterns/OnboardingChecklist",
  component: OnboardingChecklist,
  tags: ["autodocs"],
  parameters: { layout: "padded" },
} satisfies Meta<typeof OnboardingChecklist>;
export default meta;
type Story = StoryObj<typeof meta>;

export const JustStarted: Story = {
  args: {
    title: "Get started",
    description: "A few quick things to make AKechi CRM feel like home.",
    onDismiss: () => {},
    items: [
      { id: "profile", label: "Complete your profile", done: false, href: "/settings" },
      { id: "modules", label: "Explore your modules", done: false, href: "/dashboard" },
      { id: "search", label: "Try Cmd-K search", done: false, onSelect: () => {} },
    ],
  },
};

export const InProgress: Story = {
  args: {
    title: "Get started",
    onDismiss: () => {},
    items: [
      { id: "profile", label: "Complete your profile", done: true, href: "/settings" },
      { id: "modules", label: "Explore your modules", done: false, href: "/dashboard" },
      { id: "search", label: "Try Cmd-K search", done: false, onSelect: () => {} },
    ],
  },
};

export const AllDone: Story = {
  args: {
    title: "Get started",
    items: [
      { id: "profile", label: "Complete your profile", done: true },
      { id: "modules", label: "Explore your modules", done: true },
      { id: "search", label: "Try Cmd-K search", done: true },
    ],
  },
};
