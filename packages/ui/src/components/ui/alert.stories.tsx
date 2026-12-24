import type { Meta, StoryObj } from "@storybook/react-vite";
import {
  AlertCircle,
  CheckCircle2,
  Info,
  Terminal,
  TriangleAlert,
} from "lucide-react";

import { Alert, AlertDescription, AlertTitle } from "./alert";

const meta = {
  title: "Components/Alert",
  component: Alert,
  tags: ["autodocs"],
  parameters: { layout: "padded" },
} satisfies Meta<typeof Alert>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  render: () => (
    <Alert>
      <Terminal />
      <AlertTitle>Heads up!</AlertTitle>
      <AlertDescription>
        You can add components to your app using the CLI.
      </AlertDescription>
    </Alert>
  ),
};

export const Destructive: Story = {
  render: () => (
    <Alert variant="destructive">
      <AlertCircle />
      <AlertTitle>Unable to process payment</AlertTitle>
      <AlertDescription>
        Your card was declined. Try a different payment method.
      </AlertDescription>
    </Alert>
  ),
};

export const Success: Story = {
  render: () => (
    <Alert variant="success">
      <CheckCircle2 />
      <AlertTitle>Saved successfully</AlertTitle>
      <AlertDescription>Your changes have been saved.</AlertDescription>
    </Alert>
  ),
};

export const Warning: Story = {
  render: () => (
    <Alert variant="warning">
      <TriangleAlert />
      <AlertTitle>Approaching limit</AlertTitle>
      <AlertDescription>
        You have used 90% of your monthly quota.
      </AlertDescription>
    </Alert>
  ),
};

export const InfoVariant: Story = {
  render: () => (
    <Alert variant="info">
      <Info />
      <AlertTitle>New version available</AlertTitle>
      <AlertDescription>Refresh to get the latest features.</AlertDescription>
    </Alert>
  ),
};

export const WithoutIcon: Story = {
  render: () => (
    <Alert>
      <AlertTitle>No icon</AlertTitle>
      <AlertDescription>
        The grid layout collapses cleanly when no leading icon is provided.
      </AlertDescription>
    </Alert>
  ),
};
