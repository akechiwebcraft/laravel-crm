import type { Meta, StoryObj } from "@storybook/react-vite";

import { Badge } from "./badge";
import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
} from "./table";

const meta = {
  title: "Components/Table",
  component: Table,
  tags: ["autodocs"],
  parameters: { layout: "padded" },
} satisfies Meta<typeof Table>;
export default meta;
type Story = StoryObj<typeof meta>;

const deals = [
  { id: "D-1001", name: "Acme Corp — Enterprise", stage: "Proposal", amount: "$48,000" },
  { id: "D-1002", name: "Globex — Renewal", stage: "Negotiation", amount: "$22,500" },
  { id: "D-1003", name: "Initech — New Logo", stage: "Discovery", amount: "$9,800" },
  { id: "D-1004", name: "Umbrella — Expansion", stage: "Closed Won", amount: "$76,200" },
];

export const Default: Story = {
  render: () => (
    <Table>
      <TableCaption>Open opportunities for Q2 2026.</TableCaption>
      <TableHeader>
        <TableRow>
          <TableHead>Deal ID</TableHead>
          <TableHead>Account</TableHead>
          <TableHead>Stage</TableHead>
          <TableHead className="text-right">Amount</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {deals.map((deal) => (
          <TableRow key={deal.id}>
            <TableCell className="font-mono text-xs">{deal.id}</TableCell>
            <TableCell className="font-medium">{deal.name}</TableCell>
            <TableCell>
              <Badge variant="secondary">{deal.stage}</Badge>
            </TableCell>
            <TableCell className="text-right tabular-nums">
              {deal.amount}
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
      <TableFooter>
        <TableRow>
          <TableCell colSpan={3}>Total pipeline</TableCell>
          <TableCell className="text-right tabular-nums">$156,500</TableCell>
        </TableRow>
      </TableFooter>
    </Table>
  ),
};
