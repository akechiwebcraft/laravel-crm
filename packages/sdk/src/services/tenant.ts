/**
 * Tenant Service client — tenant directory, public slug resolution (used
 * pre-login) and branding. Maps to the gateway `tenant` upstream (`/tenants*`).
 */
import type { ApiClient } from '../core/api-client';
import type { ApiResponse } from '../core/types';
import type {
  ListQuery,
  Tenant,
  TenantBranding,
  TenantDomain,
  TenantSettings,
  TenantTranslationLocaleSummary,
  TenantTranslations,
} from './models';
import { buildQuery } from './query';

export class TenantService {
  constructor(private readonly client: ApiClient) {}

  /** Resolve a tenant by slug — a PUBLIC endpoint, used before authentication. */
  resolveBySlug(slug: string): Promise<ApiResponse<Tenant>> {
    return this.client.get<Tenant>(`/tenants/resolve?slug=${encodeURIComponent(slug)}`);
  }

  list(query?: ListQuery): Promise<ApiResponse<{ items: Tenant[] }>> {
    return this.client.get<{ items: Tenant[] }>(`/tenants${buildQuery(query)}`);
  }

  get(id: string): Promise<ApiResponse<Tenant>> {
    return this.client.get<Tenant>(`/tenants/${encodeURIComponent(id)}`);
  }

  create(body: Pick<Tenant, 'name' | 'slug'> & Partial<Tenant>): Promise<ApiResponse<Tenant>> {
    return this.client.post<Tenant>('/tenants', body);
  }

  update(id: string, patch: Partial<Tenant>): Promise<ApiResponse<Tenant>> {
    return this.client.patch<Tenant>(`/tenants/${encodeURIComponent(id)}`, patch);
  }

  remove(id: string): Promise<ApiResponse<void>> {
    return this.client.del<void>(`/tenants/${encodeURIComponent(id)}`);
  }

  // ── Branding ──
  getBranding(tenantId: string): Promise<ApiResponse<TenantBranding>> {
    return this.client.get<TenantBranding>(`/tenants/${encodeURIComponent(tenantId)}/branding`);
  }

  updateBranding(tenantId: string, patch: Partial<TenantBranding>): Promise<ApiResponse<TenantBranding>> {
    return this.client.patch<TenantBranding>(
      `/tenants/${encodeURIComponent(tenantId)}/branding`,
      patch,
    );
  }

  // ── Settings (locale/timezone/currency defaults, doc 21) ──
  getSettings(tenantId: string): Promise<ApiResponse<TenantSettings>> {
    return this.client.get<TenantSettings>(`/tenants/${encodeURIComponent(tenantId)}/settings`);
  }

  updateSettings(tenantId: string, patch: Partial<TenantSettings>): Promise<ApiResponse<TenantSettings>> {
    return this.client.patch<TenantSettings>(`/tenants/${encodeURIComponent(tenantId)}/settings`, patch);
  }

  // ── Translations (per-tenant message overrides, doc 21) ──
  /** Locales this tenant has any overrides for, with counts. */
  listTranslationLocales(tenantId: string): Promise<ApiResponse<TenantTranslationLocaleSummary[]>> {
    return this.client.get<TenantTranslationLocaleSummary[]>(
      `/tenants/${encodeURIComponent(tenantId)}/translations`,
    );
  }

  getTranslations(tenantId: string, locale: string): Promise<ApiResponse<TenantTranslations>> {
    return this.client.get<TenantTranslations>(
      `/tenants/${encodeURIComponent(tenantId)}/translations?locale=${encodeURIComponent(locale)}`,
    );
  }

  upsertTranslations(
    tenantId: string,
    locale: string,
    items: Array<{ key: string; value: string }>,
  ): Promise<ApiResponse<TenantTranslations>> {
    return this.client.post<TenantTranslations>(`/tenants/${encodeURIComponent(tenantId)}/translations`, {
      locale,
      items,
    });
  }

  deleteTranslation(tenantId: string, locale: string, key: string): Promise<ApiResponse<void>> {
    return this.client.del<void>(
      `/tenants/${encodeURIComponent(tenantId)}/translations/${encodeURIComponent(locale)}/${encodeURIComponent(key)}`,
    );
  }

  // ── Tenant lifecycle (doc 27) ──
  suspend(id: string, reason: string): Promise<ApiResponse<Tenant>> {
    return this.client.post<Tenant>(`/tenants/${encodeURIComponent(id)}/suspend`, { reason });
  }

  resume(id: string): Promise<ApiResponse<Tenant>> {
    return this.client.post<Tenant>(`/tenants/${encodeURIComponent(id)}/resume`, {});
  }

  archive(id: string): Promise<ApiResponse<Tenant>> {
    return this.client.post<Tenant>(`/tenants/${encodeURIComponent(id)}/archive`, {});
  }

  // ── Custom domains (doc 27) ──
  listDomains(tenantId: string): Promise<ApiResponse<TenantDomain[]>> {
    return this.client.get<TenantDomain[]>(`/tenants/${encodeURIComponent(tenantId)}/domains`);
  }

  addDomain(tenantId: string, domain: string, isPrimary?: boolean): Promise<ApiResponse<TenantDomain>> {
    return this.client.post<TenantDomain>(`/tenants/${encodeURIComponent(tenantId)}/domains`, { domain, isPrimary });
  }

  verifyDomain(tenantId: string, domainId: string): Promise<ApiResponse<TenantDomain>> {
    return this.client.post<TenantDomain>(`/tenants/${encodeURIComponent(tenantId)}/domains/${encodeURIComponent(domainId)}/verify`, {});
  }

  removeDomain(tenantId: string, domainId: string): Promise<ApiResponse<void>> {
    return this.client.del<void>(`/tenants/${encodeURIComponent(tenantId)}/domains/${encodeURIComponent(domainId)}`);
  }
}
