/**
 * Server-only environment access for the authenticated branches (portal/
 * admin/app). Only import this from Route Handlers and Server Components —
 * these values must never reach the browser bundle. Marketing's own
 * (separate, public-safe) config lives in lib/marketing/config.ts.
 */
function required(name: string, fallback?: string): string {
  const value = process.env[name] ?? fallback;
  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
}

export const serverEnv = {
  isProduction: process.env.NODE_ENV === 'production',
  observability: {
    dashboardUrl: process.env.OBSERVABILITY_DASHBOARD_URL,
    provider: (process.env.OBSERVABILITY_DASHBOARD_PROVIDER ?? 'azure') as 'azure' | 'grafana',
  },
};

/** Values safe to expose to the browser. */
export const publicEnv = {
  appName: process.env.NEXT_PUBLIC_APP_NAME ?? 'AKechi CRM',
  /** Portal (main workspace) branding for its chrome, title and manifest. */
  portalName: process.env.NEXT_PUBLIC_PORTAL_NAME ?? 'AKechi CRM Business Portal',
  /** Admin console branding for its chrome, title and manifest. */
  adminName: process.env.NEXT_PUBLIC_ADMIN_NAME ?? 'AKechi CRM Admin',
  /**
   * Customer portal branding. Renamed from the old NEXT_PUBLIC_PORTAL_NAME
   * (which collided with the portal app's own var of the same name before
   * the merge) to NEXT_PUBLIC_CUSTOMER_PORTAL_NAME.
   */
  customerPortalName: process.env.NEXT_PUBLIC_CUSTOMER_PORTAL_NAME ?? 'AKechi CRM Customer Portal',
};
