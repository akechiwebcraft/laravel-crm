import type { Meta, StoryObj } from "@storybook/react-vite";

import { Button } from "@/components/ui/button";
import { Toaster, toast } from "./sonner";

const meta = {
  title: "Components/Sonner",
  component: Toaster,
  tags: ["autodocs"],
  parameters: { layout: "centered" },
} satisfies Meta<typeof Toaster>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  render: () => (
    <div className="flex flex-wrap gap-2">
      <Button
        variant="outline"
        onClick={() => toast("Event has been created.")}
      >
        Default
      </Button>
      <Button
        variant="outline"
        onClick={() =>
          toast.success("Contact saved", {
            description: "The contact was added to your CRM.",
          })
        }
      >
        Success
      </Button>
      <Button
        variant="outline"
        onClick={() =>
          toast.error("Something went wrong", {
            description: "Please try again later.",
          })
        }
      >
        Error
      </Button>
      <Button
        variant="outline"
        onClick={() => toast.warning("Your trial ends in 3 days.")}
      >
        Warning
      </Button>
      <Button
        variant="outline"
        onClick={() => toast.info("A new version is available.")}
      >
        Info
      </Button>
      <Button
        variant="outline"
        onClick={() =>
          toast("Deal moved to Won", {
            action: { label: "Undo", onClick: () => toast("Reverted") },
          })
        }
      >
        With action
      </Button>
      <Toaster />
    </div>
  ),
};
