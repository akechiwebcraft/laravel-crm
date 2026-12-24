/**
 * SERVER-ONLY configuration for the marketing (public) branch of the merged
 * app. Sign-in and other authenticated links are same-origin now (`/portal`,
 * `/admin`, `/app` — see src/components/site/{header,footer}.tsx), not a
 * separate deployment, so this file no longer needs an app-origin URL for
 * that purpose.
 *
 * The billingUrl/crmUrl/knowledgeBaseUrl bridge is GONE: `api.ts` reads plans,
 * published articles and writes captured leads straight out of
 * `@rocketcrm/db` now, so there is no standalone service to address and no
 * service-to-service secret (INTERNAL_AUTH_SECRET) to stamp a request with.
 */
export const serverConfig = {
  /**
   * Tenant that owns marketing-sourced leads. Every lead the public contact
   * form captures is written under this id, so it must be a tenant that really
   * exists in the database — a lead row pointing at a missing tenant is
   * invisible to every portal view that filters by tenant, which looks exactly
   * like the form having silently failed.
   */
  leadTenantId: process.env.MARKETING_LEAD_TENANT_ID ?? '00000000-0000-0000-0000-000000000001',
};

export const publicConfig = {
  appName: process.env.NEXT_PUBLIC_APP_NAME ?? 'AKechi CRM',
  /**
   * This deployment's own canonical origin — used for metadataBase/OG tags.
   * In production that is `https://crm.akechiwebcraft.com`, with no path
   * suffix: the app owns its origin there. It must include the basePath
   * (`…/akechi-crm`) only in the Multi-Zones arrangement where this app is
   * proxied behind the root akechi-webcraft site, because metadataBase does
   * NOT get the basePath folded in automatically — see next.config.mjs's
   * NEXT_PUBLIC_BASE_PATH comment and .env.local.example.
   */
  appUrl: process.env.NEXT_PUBLIC_APP_URL ?? 'http://localhost:3500',
};
