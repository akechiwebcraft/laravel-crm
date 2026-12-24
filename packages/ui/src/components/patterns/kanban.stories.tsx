import type { Meta, StoryObj } from "@storybook/react-vite";

import { Badge } from "../ui/badge";
import { KanbanBoard, KanbanCard, KanbanColumn } from "./kanban";

const meta = {
  title: "Patterns/Kanban",
  component: KanbanBoard,
  tags: ["autodocs"],
  parameters: { layout: "padded" },
} satisfies Meta<typeof KanbanBoard>;
export default meta;
type Story = StoryObj<typeof meta>;

interface Deal {
  id: string;
  account: string;
  owner: string;
  value: string;
}

const pipeline: {
  title: string;
  accent: string;
  deals: Deal[];
}[] = [
  {
    title: "Discovery",
    accent: "bg-chart-1",
    deals: [
      { id: "1", account: "Initech", owner: "Sofia R.", value: "$9,800" },
      { id: "2", account: "Hooli", owner: "Liam P.", value: "$14,200" },
    ],
  },
  {
    title: "Proposal",
    accent: "bg-chart-3",
    deals: [{ id: "3", account: "Acme Corp", owner: "Maya O.", value: "$48,000" }],
  },
  {
    title: "Negotiation",
    accent: "bg-warning",
    deals: [
      { id: "4", account: "Globex", owner: "Liam P.", value: "$22,500" },
      { id: "5", account: "Soylent", owner: "Aria T.", value: "$76,200" },
    ],
  },
  {
    title: "Closed Won",
    accent: "bg-success",
    deals: [{ id: "6", account: "Umbrella", owner: "Noah B.", value: "$31,400" }],
  },
];

export const DealPipeline: Story = {
  render: () => (
    <KanbanBoard>
      {pipeline.map((column) => (
        <KanbanColumn
          key={column.title}
          title={column.title}
          count={column.deals.length}
          accentColor={column.accent}
        >
          {column.deals.map((deal) => (
            <KanbanCard
              key={deal.id}
              onClick={() => console.log("open", deal.id)}
              onDragStart={() => console.log("drag", deal.id)}
            >
              <div className="flex items-start justify-between gap-2">
                <span className="font-medium">{deal.account}</span>
                <Badge variant="outline" className="tabular-nums">
                  {deal.value}
                </Badge>
              </div>
              <span className="text-xs text-muted-foreground">
                Owner · {deal.owner}
              </span>
            </KanbanCard>
          ))}
        </KanbanColumn>
      ))}
    </KanbanBoard>
  ),
};
