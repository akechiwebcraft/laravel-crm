import type { Meta, StoryObj } from "@storybook/react-vite";

import { Badge } from "./badge";
import { Button } from "./button";
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "./card";

const meta = {
  title: "Components/Card",
  component: Card,
  tags: ["autodocs"],
  parameters: { layout: "centered" },
} satisfies Meta<typeof Card>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  render: () => (
    <Card className="w-80">
      <CardHeader>
        <CardTitle>Acme Corporation</CardTitle>
        <CardDescription>Enterprise account · 1,200 seats</CardDescription>
      </CardHeader>
      <CardContent className="text-sm text-muted-foreground">
        Renewal due in 14 days. Last contacted by Jordan Rivera.
      </CardContent>
      <CardFooter className="gap-2">
        <Button>Open deal</Button>
        <Button variant="outline">Snooze</Button>
      </CardFooter>
    </Card>
  ),
};

export const WithAction: Story = {
  render: () => (
    <Card className="w-80">
      <CardHeader>
        <CardTitle>Q3 Pipeline</CardTitle>
        <CardDescription>Updated 5 minutes ago</CardDescription>
        <CardAction>
          <Badge variant="success">On track</Badge>
        </CardAction>
      </CardHeader>
      <CardContent className="text-2xl font-semibold">$1.2M</CardContent>
    </Card>
  ),
};
