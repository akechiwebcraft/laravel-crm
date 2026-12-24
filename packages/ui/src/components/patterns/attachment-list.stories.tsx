import type { Meta, StoryObj } from "@storybook/react-vite";

import { AttachmentList, type AttachmentListItem } from "./attachment-list";

const meta = {
  title: "Patterns/AttachmentList",
  component: AttachmentList,
  tags: ["autodocs"],
  parameters: { layout: "padded" },
} satisfies Meta<typeof AttachmentList>;
export default meta;
type Story = StoryObj<typeof meta>;

const items: AttachmentListItem[] = [
  {
    id: "a1",
    displayName: "requirements-spec.pdf",
    sizeBytes: 245_760,
    scanStatus: "CLEAN",
    uploadedBy: "u1",
    createdAt: "2026-07-13T10:00:00Z",
  },
  {
    id: "a2",
    displayName: "kickoff-notes.docx",
    sizeBytes: 51_200,
    scanStatus: "PENDING",
    uploadedBy: "u2",
    createdAt: "2026-07-13T11:00:00Z",
  },
  {
    id: "a3",
    displayName: "eicar-test.txt",
    sizeBytes: 68,
    scanStatus: "INFECTED",
    uploadedBy: "u1",
    createdAt: "2026-07-13T11:05:00Z",
  },
];

export const MixedStates: Story = {
  args: {
    attachments: items,
    onDownload: async (id) => `https://example.test/signed/${id}`,
    onDelete: async () => {},
  },
};

export const ReadOnly: Story = {
  args: {
    attachments: [items[0]],
    onDownload: async (id) => `https://example.test/signed/${id}`,
  },
};

export const Empty: Story = {
  args: {
    attachments: [],
    onDownload: async () => "",
  },
};
