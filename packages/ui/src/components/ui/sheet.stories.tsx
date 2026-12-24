import type { Meta, StoryObj } from "@storybook/react-vite";

import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "./sheet";

const meta = {
  title: "Components/Sheet",
  component: Sheet,
  tags: ["autodocs"],
  parameters: { layout: "centered" },
} satisfies Meta<typeof Sheet>;
export default meta;
type Story = StoryObj<typeof meta>;

function DemoSheet({ side }: { side: "top" | "bottom" | "left" | "right" }) {
  return (
    <Sheet>
      <SheetTrigger asChild>
        <Button variant="outline" className="capitalize">
          Open {side}
        </Button>
      </SheetTrigger>
      <SheetContent side={side}>
        <SheetHeader>
          <SheetTitle>Edit profile</SheetTitle>
          <SheetDescription>
            Update your details. Changes are saved when you close the panel.
          </SheetDescription>
        </SheetHeader>
        <div className="px-6 text-sm text-muted-foreground">
          Sheet body content for the <strong>{side}</strong> side.
        </div>
        <SheetFooter>
          <SheetClose asChild>
            <Button>Save changes</Button>
          </SheetClose>
          <SheetClose asChild>
            <Button variant="outline">Cancel</Button>
          </SheetClose>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}

export const Right: Story = { render: () => <DemoSheet side="right" /> };
export const Left: Story = { render: () => <DemoSheet side="left" /> };
export const Top: Story = { render: () => <DemoSheet side="top" /> };
export const Bottom: Story = { render: () => <DemoSheet side="bottom" /> };

export const AllSides: Story = {
  render: () => (
    <div className="flex flex-wrap gap-2">
      <DemoSheet side="top" />
      <DemoSheet side="right" />
      <DemoSheet side="bottom" />
      <DemoSheet side="left" />
    </div>
  ),
};
