import * as React from "react";
import type { Meta, StoryObj } from "@storybook/react-vite";

import { Badge } from "../ui/badge";
import { AccessibleBoard, type AccessibleBoardColumn } from "./accessible-board";

const meta = {
  title: "Patterns/AccessibleBoard",
  tags: ["autodocs"],
  parameters: { layout: "padded" },
} satisfies Meta;
export default meta;
type Story = StoryObj;

interface Deal {
  id: string;
  account: string;
  owner: string;
  value: string;
  stage: string;
}

const COLUMNS: AccessibleBoardColumn[] = [
  { key: "discovery", label: "Discovery", accentColor: "bg-chart-1" },
  { key: "proposal", label: "Proposal", accentColor: "bg-chart-3" },
  { key: "negotiation", label: "Negotiation", accentColor: "bg-warning" },
  { key: "closed_won", label: "Closed Won", accentColor: "bg-success" },
];

const INITIAL_DEALS: Deal[] = [
  { id: "1", account: "Initech", owner: "Sofia R.", value: "$9,800", stage: "discovery" },
  { id: "2", account: "Hooli", owner: "Liam P.", value: "$14,200", stage: "discovery" },
  { id: "3", account: "Acme Corp", owner: "Maya O.", value: "$48,000", stage: "proposal" },
  { id: "4", account: "Globex", owner: "Liam P.", value: "$22,500", stage: "negotiation" },
  { id: "5", account: "Soylent", owner: "Aria T.", value: "$76,200", stage: "negotiation" },
  { id: "6", account: "Umbrella", owner: "Noah B.", value: "$31,400", stage: "closed_won" },
];

function BoardDemo() {
  const [deals, setDeals] = React.useState(INITIAL_DEALS);

  const itemsByColumn = React.useMemo(() => {
    const groups: Record<string, Deal[]> = Object.fromEntries(COLUMNS.map((c) => [c.key, []]));
    for (const deal of deals) (groups[deal.stage] ??= []).push(deal);
    return groups;
  }, [deals]);

  const move = (id: string, toColumn: string, toIndex: number) => {
    setDeals((prev) => {
      const next = prev.filter((d) => d.id !== id);
      const moved = prev.find((d) => d.id === id);
      if (!moved) return prev;
      const target = next.filter((d) => d.stage === toColumn);
      const rest = next.filter((d) => d.stage !== toColumn);
      target.splice(toIndex, 0, { ...moved, stage: toColumn });
      return [...rest, ...target];
    });
  };

  return (
    <AccessibleBoard<Deal>
      columns={COLUMNS}
      itemsByColumn={itemsByColumn}
      getItemId={(d) => d.id}
      getItemLabel={(d) => d.account}
      onMove={move}
      renderCard={(deal) => (
        <div className="flex flex-col gap-1 rounded-md border bg-card p-3 text-sm shadow-xs">
          <div className="flex items-start justify-between gap-2">
            <span className="font-medium">{deal.account}</span>
            <Badge variant="outline" className="tabular-nums">
              {deal.value}
            </Badge>
          </div>
          <span className="text-xs text-muted-foreground">Owner · {deal.owner}</span>
        </div>
      )}
    />
  );
}

export const DealPipeline: Story = {
  render: () => <BoardDemo />,
};

interface Note {
  id: string;
  text: string;
}

function ListDemo() {
  const [notes, setNotes] = React.useState<Note[]>([
    { id: "n1", text: "Call Acme about renewal" },
    { id: "n2", text: "Draft Q3 roadmap" },
    { id: "n3", text: "Review onboarding checklist copy" },
  ]);

  const move = (id: string, _toColumn: string, toIndex: number) => {
    setNotes((prev) => {
      const from = prev.findIndex((n) => n.id === id);
      if (from === -1) return prev;
      const next = [...prev];
      const [item] = next.splice(from, 1);
      next.splice(toIndex, 0, item);
      return next;
    });
  };

  return (
    <AccessibleBoard<Note>
      variant="list"
      columns={[{ key: "all", label: "Notes" }]}
      itemsByColumn={{ all: notes }}
      getItemId={(n) => n.id}
      getItemLabel={(n) => n.text}
      onMove={move}
      listClassName="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3"
      renderCard={(note) => (
        <div className="rounded-md border bg-card p-3 text-sm shadow-xs">{note.text}</div>
      )}
    />
  );
}

export const SingleListReorder: Story = {
  render: () => <ListDemo />,
};
