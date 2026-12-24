/**
 * Pure, client-safe CRM helpers — status/source option lists and small
 * display helpers shared by the Leads, Contacts, Companies and Activities
 * views. No server-only dependencies (server loaders live in `crm-data.ts`).
 *
 * Ported from apps/portal/src/lib/crm-utils.ts, one-thing-at-a-time (this
 * module's established discipline, see `format.ts`'s own comment): only
 * `normalizeKey`/`LEAD_STATUSES`/`LEAD_SOURCES`/`withAll`/`scoreTone` are
 * carried over, since those are all the Leads list actually calls.
 * `CONTACT_STATUSES`/`COMPANY_STATUSES`/`ACTIVITY_TYPES` belong to the not-
 * yet-built Contacts/Companies/Activities views; `contactName`/`initialsOf`/
 * `companyDomain` belong to Contacts/Companies; `leadFunnel`/`totalLeadValue`/
 * `groupActivitiesByDay`/`relatedHref` belong to the CRM Overview page, which
 * this pass explicitly does not port (see docs/MASTER_PROGRESS.md's latest
 * entry — it pulls in its own summary widgets, a separate future increment).
 */

export interface OptionDef {
  value: string;
  label: string;
}

/** Normalize a status/type key: lower-case, spaces/hyphens → underscore. */
export function normalizeKey(value: string): string {
  return value.replace(/[\s-]+/g, '_').toLowerCase();
}

// ── Lead status/source ───────────────────────────────────────────────────────
export const LEAD_STATUSES: OptionDef[] = [
  { value: 'new', label: 'New' },
  { value: 'contacted', label: 'Contacted' },
  { value: 'qualified', label: 'Qualified' },
  { value: 'unqualified', label: 'Unqualified' },
  { value: 'converted', label: 'Converted' },
];

export const LEAD_SOURCES: OptionDef[] = [
  { value: 'web', label: 'Website' },
  { value: 'referral', label: 'Referral' },
  { value: 'event', label: 'Event' },
  { value: 'outbound', label: 'Outbound' },
  { value: 'partner', label: 'Partner' },
];

/** Prefix an option list with an "All …" entry for filter Selects. */
export function withAll(options: OptionDef[], label = 'All'): OptionDef[] {
  return [{ value: 'all', label }, ...options];
}

/** Tailwind tone class for a lead score band (0–100). */
export function scoreTone(score?: number): string {
  if (score === undefined || score === null) return 'bg-muted-foreground';
  if (score >= 75) return 'bg-success';
  if (score >= 40) return 'bg-warning';
  return 'bg-muted-foreground';
}
