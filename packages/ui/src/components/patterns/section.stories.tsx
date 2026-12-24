import type { Meta, StoryObj } from "@storybook/react-vite";
import { Plus } from "lucide-react";

import { Button } from "../ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "../ui/card";
import { Section, SectionHeader } from "./section";

const meta = {
  title: "Patterns/Section",
  component: Section,
  tags: ["autodocs"],
  parameters: { layout: "padded" },
} satisfies Meta<typeof Section>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  render: () => (
    <Section className="w-[640px]">
      <SectionHeader
        title="Open deals"
        description="Deals currently moving through your pipeline."
        actions={
          <Button size="sm">
            <Plus aria-hidden="true" />
            Add deal
          </Button>
        }
      />
      <Card>
        <CardHeader>
          <CardTitle>Acme Corp — Enterprise</CardTitle>
        </CardHeader>
        <CardContent className="text-sm text-muted-foreground">
          $120,000 · Negotiation · closes in 12 days.
        </CardContent>
      </Card>
    </Section>
  ),
};

export const HeaderOnly: Story = {
  render: () => (
    <Section className="w-[640px]">
      <SectionHeader title="Team members" description="People with access to this workspace." />
    </Section>
  ),
};
