import * as React from "react";
import type { Meta, StoryObj } from "@storybook/react-vite";

import { RichTextEditor, RichTextRenderer, type TipTapDoc } from "./rich-text-editor";

const PEOPLE = [
  { id: "u1", label: "Ada Lovelace" },
  { id: "u2", label: "Grace Hopper" },
];

const SAMPLE_DOC: TipTapDoc = {
  type: "doc",
  content: [
    {
      type: "paragraph",
      content: [
        { type: "text", text: "Nice work on this — " },
        { type: "text", text: "shipping today", marks: [{ type: "bold" }] },
        { type: "text", text: "." },
      ],
    },
  ],
};

function EditorDemo() {
  const [value, setValue] = React.useState<TipTapDoc>(SAMPLE_DOC);
  const searchUsers = React.useCallback(
    async (q: string) => PEOPLE.filter((p) => p.label.toLowerCase().includes(q.toLowerCase())),
    [],
  );
  return <RichTextEditor value={value} onChange={setValue} searchUsers={searchUsers} />;
}

const meta = {
  title: "Patterns/RichTextEditor",
  component: RichTextEditor,
  tags: ["autodocs"],
  parameters: { layout: "padded" },
} satisfies Meta<typeof RichTextEditor>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Editable: Story = {
  args: { value: SAMPLE_DOC, onChange: () => {} },
  render: () => <EditorDemo />,
};

export const ReadOnlyRenderer: Story = {
  args: { value: SAMPLE_DOC, onChange: () => {} },
  render: () => <RichTextRenderer value={SAMPLE_DOC} />,
};
