import type { Meta, StoryObj } from "@storybook/react-vite";

import { PageContainer } from "./page-container";

const meta = {
  title: "Patterns/PageContainer",
  component: PageContainer,
  tags: ["autodocs"],
  parameters: { layout: "fullscreen" },
  argTypes: {
    size: {
      control: "select",
      options: ["sm", "default", "lg", "full"],
    },
  },
} satisfies Meta<typeof PageContainer>;
export default meta;
type Story = StoryObj<typeof meta>;

function Demo() {
  return (
    <div className="rounded-lg border border-dashed border-border bg-muted/40 p-8 text-center text-sm text-muted-foreground">
      Page content is centered and constrained to the container max-width.
    </div>
  );
}

export const Default: Story = {
  args: { size: "default" },
  render: (args) => (
    <div className="bg-background py-8">
      <PageContainer {...args}>
        <Demo />
      </PageContainer>
    </div>
  ),
};

export const Small: Story = {
  ...Default,
  args: { size: "sm" },
};

export const Large: Story = {
  ...Default,
  args: { size: "lg" },
};

export const Full: Story = {
  ...Default,
  args: { size: "full" },
};
