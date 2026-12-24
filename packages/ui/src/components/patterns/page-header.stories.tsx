import type { Meta, StoryObj } from "@storybook/react-vite";
import { Building2, Download, Plus } from "lucide-react";

import { Badge } from "../ui/badge";
import { Button } from "../ui/button";
import { PageHeader } from "./page-header";

const meta = {
  title: "Patterns/PageHeader",
  component: PageHeader,
  tags: ["autodocs"],
  parameters: { layout: "padded" },
} satisfies Meta<typeof PageHeader>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  args: {
    title: "Contacts",
    description: "Manage every person across your accounts.",
  },
};

export const WithBreadcrumbsAndActions: Story = {
  args: {
    title: "Acme Corp",
    description: "Enterprise account · 250 seats · Renewal in 32 days.",
    breadcrumbs: [
      { label: "Dashboard", href: "/" },
      { label: "Accounts", href: "/accounts" },
      { label: "Acme Corp" },
    ],
    icon: <Building2 aria-hidden="true" />,
    badge: <Badge variant="success">Active</Badge>,
    actions: (
      <>
        <Button variant="outline">
          <Download aria-hidden="true" />
          Export
        </Button>
        <Button>
          <Plus aria-hidden="true" />
          New deal
        </Button>
      </>
    ),
  },
};

export const TitleOnly: Story = {
  args: {
    title: "Settings",
  },
};
