import * as React from "react";
import type { Meta, StoryObj } from "@storybook/react-vite";

import {
  FilterBuilder,
  emptyFilterGroup,
  type FilterField,
  type FilterGroup,
} from "./filter-builder";

const fields: FilterField[] = [
  {
    key: "status",
    label: "Status",
    operators: ["eq", "neq"],
    options: [
      { value: "new", label: "New" },
      { value: "qualified", label: "Qualified" },
    ],
  },
  { key: "name", label: "Name", operators: ["contains", "eq"] },
  { key: "score", label: "Score", operators: ["gte", "lte", "eq"] },
];

const meta = {
  title: "Patterns/FilterBuilder",
  component: FilterBuilder,
  tags: ["autodocs"],
  parameters: { layout: "padded" },
} satisfies Meta<typeof FilterBuilder>;
export default meta;
type Story = StoryObj<typeof meta>;

function Interactive() {
  const [group, setGroup] = React.useState<FilterGroup>({
    combinator: "and",
    conditions: [
      { field: "status", operator: "eq", value: "qualified" },
      { field: "score", operator: "gte", value: "70" },
    ],
  });
  return <FilterBuilder fields={fields} value={group} onChange={setGroup} onApply={() => {}} onClear={() => setGroup(emptyFilterGroup())} />;
}

export const Default: Story = {
  render: () => <Interactive />,
  args: { fields, value: emptyFilterGroup(), onChange: () => {} },
};
