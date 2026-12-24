import type { Meta, StoryObj } from "@storybook/react-vite";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  XAxis,
  YAxis,
} from "recharts";

import {
  ChartContainer,
  ChartLegend,
  ChartLegendContent,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from "./chart";

const meta = {
  title: "Components/Chart",
  component: ChartContainer,
  tags: ["autodocs"],
  parameters: { layout: "padded" },
} satisfies Meta<typeof ChartContainer>;
export default meta;
// Showcase stories drive props via `render`; not binding required args.
type Story = StoryObj;

const revenueData = [
  { month: "Jan", newBusiness: 18600, renewals: 8000 },
  { month: "Feb", newBusiness: 30500, renewals: 12000 },
  { month: "Mar", newBusiness: 23700, renewals: 15000 },
  { month: "Apr", newBusiness: 27300, renewals: 14000 },
  { month: "May", newBusiness: 40900, renewals: 18000 },
  { month: "Jun", newBusiness: 31400, renewals: 21000 },
];

const config = {
  newBusiness: { label: "New Business", color: "var(--color-chart-1)" },
  renewals: { label: "Renewals", color: "var(--color-chart-2)" },
} satisfies ChartConfig;

export const RevenueLineChart: Story = {
  render: () => (
    <ChartContainer config={config} className="min-h-[240px] w-full">
      <LineChart accessibilityLayer data={revenueData} margin={{ left: 12, right: 12 }}>
        <CartesianGrid vertical={false} />
        <XAxis dataKey="month" tickLine={false} axisLine={false} tickMargin={8} />
        <YAxis tickLine={false} axisLine={false} width={48} />
        <ChartTooltip content={<ChartTooltipContent />} />
        <ChartLegend content={<ChartLegendContent />} />
        <Line
          dataKey="newBusiness"
          type="monotone"
          stroke="var(--color-newBusiness)"
          strokeWidth={2}
          dot={false}
        />
        <Line
          dataKey="renewals"
          type="monotone"
          stroke="var(--color-renewals)"
          strokeWidth={2}
          dot={false}
        />
      </LineChart>
    </ChartContainer>
  ),
};

export const RevenueBarChart: Story = {
  render: () => (
    <ChartContainer config={config} className="min-h-[240px] w-full">
      <BarChart accessibilityLayer data={revenueData}>
        <CartesianGrid vertical={false} />
        <XAxis dataKey="month" tickLine={false} axisLine={false} tickMargin={8} />
        <YAxis tickLine={false} axisLine={false} width={48} />
        <ChartTooltip content={<ChartTooltipContent indicator="dashed" />} />
        <ChartLegend content={<ChartLegendContent />} />
        <Bar dataKey="newBusiness" fill="var(--color-newBusiness)" radius={4} />
        <Bar dataKey="renewals" fill="var(--color-renewals)" radius={4} />
      </BarChart>
    </ChartContainer>
  ),
};
