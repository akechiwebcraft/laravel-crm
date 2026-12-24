import type { Meta, StoryObj } from "@storybook/react-vite";
import { Building2, Phone, User } from "lucide-react";

import { Tabs, TabsContent, TabsList, TabsTrigger } from "./tabs";

const meta = {
  title: "Components/Tabs",
  component: Tabs,
  tags: ["autodocs"],
  parameters: { layout: "centered" },
} satisfies Meta<typeof Tabs>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  render: () => (
    <Tabs defaultValue="overview" className="w-[420px]">
      <TabsList>
        <TabsTrigger value="overview">Overview</TabsTrigger>
        <TabsTrigger value="activity">Activity</TabsTrigger>
        <TabsTrigger value="notes">Notes</TabsTrigger>
      </TabsList>
      <TabsContent value="overview" className="pt-3 text-sm text-muted-foreground">
        Account overview, key metrics and recent deals.
      </TabsContent>
      <TabsContent value="activity" className="pt-3 text-sm text-muted-foreground">
        Calls, emails and meetings logged against this contact.
      </TabsContent>
      <TabsContent value="notes" className="pt-3 text-sm text-muted-foreground">
        Free-form notes shared with your team.
      </TabsContent>
    </Tabs>
  ),
};

export const WithIcons: Story = {
  render: () => (
    <Tabs defaultValue="contact" className="w-[460px]">
      <TabsList>
        <TabsTrigger value="contact">
          <User aria-hidden="true" />
          Contact
        </TabsTrigger>
        <TabsTrigger value="company">
          <Building2 aria-hidden="true" />
          Company
        </TabsTrigger>
        <TabsTrigger value="calls">
          <Phone aria-hidden="true" />
          Calls
        </TabsTrigger>
      </TabsList>
      <TabsContent value="contact" className="pt-3 text-sm text-muted-foreground">
        Primary contact details.
      </TabsContent>
      <TabsContent value="company" className="pt-3 text-sm text-muted-foreground">
        Company profile and firmographics.
      </TabsContent>
      <TabsContent value="calls" className="pt-3 text-sm text-muted-foreground">
        Call history and recordings.
      </TabsContent>
    </Tabs>
  ),
};

export const DisabledTab: Story = {
  render: () => (
    <Tabs defaultValue="open" className="w-[420px]">
      <TabsList>
        <TabsTrigger value="open">Open deals</TabsTrigger>
        <TabsTrigger value="won">Won</TabsTrigger>
        <TabsTrigger value="archived" disabled>
          Archived
        </TabsTrigger>
      </TabsList>
      <TabsContent value="open" className="pt-3 text-sm text-muted-foreground">
        12 deals in progress.
      </TabsContent>
      <TabsContent value="won" className="pt-3 text-sm text-muted-foreground">
        48 deals closed won this quarter.
      </TabsContent>
    </Tabs>
  ),
};
