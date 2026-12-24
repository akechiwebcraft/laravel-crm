import type { Meta, StoryObj } from "@storybook/react-vite";

import { DiffViewer } from "./diff-viewer";

const meta = {
  title: "Patterns/DiffViewer",
  component: DiffViewer,
  tags: ["autodocs"],
  parameters: { layout: "padded" },
} satisfies Meta<typeof DiffViewer>;
export default meta;
type Story = StoryObj<typeof meta>;

export const FieldChanges: Story = {
  args: {
    changes: [
      { field: "status", before: "OPEN", after: "IN_PROGRESS" },
      { field: "budget", before: 12000, after: 18000 },
      { field: "description", before: null, after: "Migrate the billing pipeline to the new adapter." },
    ],
  },
};

export const LongValueTruncates: Story = {
  args: {
    changes: [
      {
        field: "description",
        before: "A".repeat(400),
        after: "B".repeat(400),
      },
    ],
  },
};

export const NoChanges: Story = {
  args: { changes: [] },
};
