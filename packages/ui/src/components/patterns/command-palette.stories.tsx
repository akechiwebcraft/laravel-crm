import type { Meta, StoryObj } from "@storybook/react-vite";
import {
  CreditCard,
  LayoutDashboard,
  Plus,
  Settings,
  Users,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { toast, Toaster } from "@/components/ui/sonner";
import {
  CommandPalette,
  useCommandPalette,
  type CommandPaletteGroup,
} from "./command-palette";

const meta = {
  title: "Patterns/CommandPalette",
  component: CommandPalette,
  tags: ["autodocs"],
  parameters: { layout: "centered" },
} satisfies Meta<typeof CommandPalette>;
export default meta;
// Showcase stories drive props via `render`; not binding required args.
type Story = StoryObj;

export const Default: Story = {
  render: function Render() {
    const { open, setOpen } = useCommandPalette();

    const groups: CommandPaletteGroup[] = [
      {
        heading: "Navigation",
        items: [
          {
            label: "Dashboard",
            icon: LayoutDashboard,
            shortcut: "⌘D",
            onSelect: () => toast("Navigated to Dashboard"),
          },
          {
            label: "Contacts",
            icon: Users,
            onSelect: () => toast("Navigated to Contacts"),
          },
        ],
      },
      {
        heading: "Actions",
        items: [
          {
            label: "Create deal",
            icon: Plus,
            shortcut: "⌘N",
            onSelect: () => toast("Create deal"),
          },
          {
            label: "Billing",
            icon: CreditCard,
            onSelect: () => toast("Open billing"),
          },
          {
            label: "Settings",
            icon: Settings,
            shortcut: "⌘,",
            onSelect: () => toast("Open settings"),
          },
        ],
      },
    ];

    return (
      <div className="flex flex-col items-center gap-3">
        <p className="text-sm text-muted-foreground">
          Press{" "}
          <kbd className="rounded border border-border bg-muted px-1.5 py-0.5 text-xs">
            ⌘K
          </kbd>{" "}
          or click the button.
        </p>
        <Button variant="outline" onClick={() => setOpen(true)}>
          Open command palette
        </Button>
        <CommandPalette open={open} onOpenChange={setOpen} groups={groups} />
        <Toaster />
      </div>
    );
  },
};
