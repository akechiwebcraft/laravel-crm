import type { Meta, StoryObj } from "@storybook/react-vite";

import { Card, CardContent, CardHeader, CardTitle } from "../ui/card";
import { Grid, GridItem } from "./grid";

const meta = {
  title: "Patterns/Grid",
  component: Grid,
  tags: ["autodocs"],
  parameters: { layout: "padded" },
} satisfies Meta<typeof Grid>;
export default meta;
type Story = StoryObj<typeof meta>;

const metrics = [
  { label: "Open deals", value: "128" },
  { label: "Pipeline value", value: "$2.4M" },
  { label: "Win rate", value: "31%" },
  { label: "New contacts", value: "412" },
];

export const ResponsiveCards: Story = {
  render: () => (
    <Grid cols={{ base: 1, sm: 2, lg: 4 }} gap="default">
      {metrics.map((m) => (
        <Card key={m.label}>
          <CardHeader>
            <CardTitle className="text-sm font-medium text-muted-foreground">
              {m.label}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-2xl font-semibold text-foreground">
            {m.value}
          </CardContent>
        </Card>
      ))}
    </Grid>
  ),
};

export const TwelveColumnSpans: Story = {
  render: () => (
    <Grid cols={12} gap="default">
      <GridItem span={{ base: 12, md: 8 }}>
        <Card>
          <CardHeader>
            <CardTitle>Pipeline by stage</CardTitle>
          </CardHeader>
          <CardContent className="text-sm text-muted-foreground">
            Spans 8 of 12 columns on md+ screens.
          </CardContent>
        </Card>
      </GridItem>
      <GridItem span={{ base: 12, md: 4 }}>
        <Card>
          <CardHeader>
            <CardTitle>Quota</CardTitle>
          </CardHeader>
          <CardContent className="text-sm text-muted-foreground">
            Spans 4 of 12 columns on md+ screens.
          </CardContent>
        </Card>
      </GridItem>
    </Grid>
  ),
};

export const FixedThreeColumns: Story = {
  render: () => (
    <Grid cols={3} gap="lg">
      {Array.from({ length: 6 }).map((_, i) => (
        <div
          key={i}
          className="flex h-24 items-center justify-center rounded-md bg-muted text-sm text-muted-foreground"
        >
          Cell {i + 1}
        </div>
      ))}
    </Grid>
  ),
};
