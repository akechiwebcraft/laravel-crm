import type { Meta, StoryObj } from "@storybook/react-vite";
import {
  Activity, Bell, Briefcase, Building2, Calendar, Check, ChevronRight,
  CircleUser, Clock, Cloud, Contact, CreditCard, Download, Filter, Globe,
  Home, Inbox, LayoutDashboard, Mail, MapPin, MoreHorizontal, Phone, Plus,
  Search, Settings, Star, Tag, Target, Trash2, TrendingUp, Users, X, Zap,
} from "lucide-react";

/**
 * AKechi CRM uses lucide-react for iconography — a single, consistent, tree-shaken
 * stroke-based set. Default size 16px (size-4); 20px (size-5) for emphasis.
 * Decorative icons must set aria-hidden; icon-only buttons need an aria-label.
 */
const meta = {
  title: "Design System/Icons",
  parameters: { layout: "fullscreen" },
  tags: ["autodocs"],
} satisfies Meta;
export default meta;
type Story = StoryObj;

const ICONS = {
  LayoutDashboard, Users, Contact, Building2, Briefcase, Target, TrendingUp,
  Activity, Mail, Phone, Calendar, Clock, Bell, Inbox, Search, Filter, Plus,
  Download, Trash2, Settings, Home, Globe, MapPin, CreditCard, Tag, Star,
  CircleUser, Cloud, Zap, Check, X, ChevronRight, MoreHorizontal,
};

export const Library: Story = {
  render: () => (
    <div className="bg-background p-8 text-foreground">
      <h2 className="mb-1 text-lg font-semibold">Icon library</h2>
      <p className="mb-6 text-sm text-muted-foreground">
        A representative subset for CRM modules. Import any icon from{" "}
        <code className="text-2xs">lucide-react</code>.
      </p>
      <div className="grid grid-cols-3 gap-3 sm:grid-cols-4 md:grid-cols-6 lg:grid-cols-8">
        {Object.entries(ICONS).map(([name, Icon]) => (
          <div
            key={name}
            className="flex flex-col items-center gap-2 rounded-lg border border-border bg-card p-4"
          >
            <Icon className="size-5" aria-hidden="true" />
            <code className="text-2xs text-muted-foreground">{name}</code>
          </div>
        ))}
      </div>

      <h3 className="mt-8 mb-3 text-base font-semibold">Sizes</h3>
      <div className="flex items-end gap-6">
        {[
          ["size-3", "12"],
          ["size-4", "16 (default)"],
          ["size-5", "20"],
          ["size-6", "24"],
          ["size-8", "32"],
        ].map(([cls, label]) => (
          <div key={cls} className="flex flex-col items-center gap-2">
            <Zap className={cls} aria-hidden="true" />
            <code className="text-2xs text-muted-foreground">{label}</code>
          </div>
        ))}
      </div>
    </div>
  ),
};
