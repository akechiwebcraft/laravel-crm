/** Static marketing copy (features, stats, modules). */
import type { LucideIcon } from 'lucide-react';
import {
  Users,
  FolderKanban,
  CreditCard,
  Workflow,
  ShieldCheck,
  Sparkles,
  BarChart3,
  Plug,
  Clock,
  Layers,
} from 'lucide-react';

export interface Feature {
  icon: LucideIcon;
  title: string;
  description: string;
}

export const FEATURES: Feature[] = [
  { icon: Users, title: 'CRM that keeps up', description: 'Leads, contacts, companies and activities with a pipeline that converts and a timeline you can trust.' },
  { icon: FolderKanban, title: 'Projects & work', description: 'Plan projects, break down work, track tasks on Kanban boards and log time — all in one place.' },
  { icon: CreditCard, title: 'Billing built in', description: 'Plans, subscriptions, invoices and payments handled natively, with usage you can see at a glance.' },
  { icon: Workflow, title: 'Workflows & automation', description: 'Wire modules together with events so the right thing happens at the right time, automatically.' },
  { icon: ShieldCheck, title: 'Enterprise security', description: 'Multi-tenant isolation, RBAC down to the action, SSO and a full audit trail on every change.' },
  { icon: Sparkles, title: 'AI assistant', description: 'Ask questions, search across everything and let the assistant draft the busywork for you.' },
];

export interface PlatformModule {
  icon: LucideIcon;
  title: string;
  description: string;
}

export const MODULES: PlatformModule[] = [
  { icon: BarChart3, title: 'Analytics', description: 'Dashboards and insights across every module.' },
  { icon: Plug, title: 'Open API', description: 'A clean REST API and keys to integrate anything.' },
  { icon: Clock, title: 'Timesheets', description: 'Capacity planning and time tracking for teams.' },
  { icon: Layers, title: 'Modular', description: 'Turn modules on per tenant with feature flags.' },
];

export const STATS = [
  { value: '20+', label: 'Microservices' },
  { value: '99.9%', label: 'Uptime target' },
  { value: 'SOC2', label: 'Ready architecture' },
  { value: '<100ms', label: 'Gateway latency' },
];
