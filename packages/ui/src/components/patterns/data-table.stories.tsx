import type { Meta, StoryObj } from "@storybook/react-vite";

import { Badge } from "../ui/badge";
import { DataTable, type DataTableColumn } from "./data-table";

const meta = {
  title: "Patterns/DataTable",
  component: DataTable,
  tags: ["autodocs"],
  parameters: { layout: "padded" },
} satisfies Meta<typeof DataTable>;
export default meta;

interface Contact {
  id: string;
  name: string;
  company: string;
  status: "Active" | "Lead" | "Churned";
  deals: number;
  value: number;
}

const contacts: Contact[] = [
  { id: "1", name: "Maya Okonkwo", company: "Acme Corp", status: "Active", deals: 4, value: 48000 },
  { id: "2", name: "Liam Petrov", company: "Globex", status: "Lead", deals: 1, value: 22500 },
  { id: "3", name: "Sofia Rossi", company: "Initech", status: "Active", deals: 2, value: 9800 },
  { id: "4", name: "Noah Becker", company: "Umbrella", status: "Churned", deals: 0, value: 0 },
  { id: "5", name: "Aria Tanaka", company: "Soylent", status: "Active", deals: 6, value: 76200 },
];

const statusVariant = {
  Active: "success",
  Lead: "info",
  Churned: "destructive",
} as const;

const columns: DataTableColumn<Contact>[] = [
  { key: "name", header: "Contact", sortable: true },
  { key: "company", header: "Company", sortable: true },
  {
    key: "status",
    header: "Status",
    cell: (row) => <Badge variant={statusVariant[row.status]}>{row.status}</Badge>,
  },
  { key: "deals", header: "Deals", sortable: true, align: "right" },
  {
    key: "value",
    header: "Pipeline value",
    sortable: true,
    align: "right",
    cell: (row) =>
      row.value.toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }),
  },
];

// Showcase stories drive props via `render`; not binding required args.
type Story = StoryObj;

export const Default: Story = {
  render: () => (
    <DataTable<Contact>
      columns={columns}
      data={contacts}
      getRowId={(row) => row.id}
      caption="Sortable contacts directory — click a sortable header to sort."
      onRowClick={(row) => alert(`Open ${row.name}`)}
    />
  ),
};

export const Loading: Story = {
  render: () => (
    <DataTable<Contact> columns={columns} data={[]} loading loadingRows={5} />
  ),
};

export const Empty: Story = {
  render: () => <DataTable<Contact> columns={columns} data={[]} />,
};
