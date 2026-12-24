import type { Meta, StoryObj } from "@storybook/react-vite";

import { FileUpload } from "./file-upload";

const meta = {
  title: "Patterns/FileUpload",
  component: FileUpload,
  tags: ["autodocs"],
  parameters: { layout: "padded" },
} satisfies Meta<typeof FileUpload>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  args: {
    onUpload: async (_file, onProgress) => {
      for (let pct = 0; pct <= 100; pct += 20) {
        onProgress(pct);
        await new Promise((r) => setTimeout(r, 150));
      }
    },
  },
};

export const RestrictedTypeAndSize: Story = {
  args: {
    accept: ["application/pdf", "image/png"],
    maxSizeBytes: 5 * 1024 * 1024,
    onUpload: async () => {
      await new Promise((r) => setTimeout(r, 500));
    },
  },
};

export const Disabled: Story = {
  args: {
    disabled: true,
    onUpload: async () => {},
  },
};
