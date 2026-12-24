import { Inject, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { CompiledFieldDefinition } from '@rocketcrm/contracts';
import { CORRELATION_ID_HEADER, INTERNAL_AUTH_HEADER, TENANT_ID_HEADER } from '../constants/index';
import { RequestContext } from '../context/request-context';

/** Raised when definitions cannot be resolved (service down + cold cache). */
export class MetadataUnavailableError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'MetadataUnavailableError';
  }
}

interface CacheEntry {
  definitions: CompiledFieldDefinition[];
  expiresAt: number;
}

/**
 * Client for metadata-service's `@Internal()` compiled-definitions endpoint
 * (doc 23). Mirrors `OpsAttachmentsClient` (doc 19): plain `fetch`, a short
 * abort timeout, stamps tenant/correlation/internal-auth headers.
 *
 * Compiled definitions are cached per (tenant, entity) with a 60s TTL —
 * matching doc 15's facet-cache + doc 02's grant-cache pattern — rather than
 * standing up a live `metadata.fields.changed` event subscriber (v1 honest
 * approach: definitions are low-churn; a stale window ≤60s is acceptable and
 * documented). On a fetch failure a still-warm cache entry is served stale;
 * a cold cache fails closed so unvalidated custom data is never written.
 */
@Injectable()
export class MetadataClient {
  private readonly logger = new Logger(MetadataClient.name);
  private readonly baseUrl: string;
  private readonly internalAuthSecret?: string;
  private readonly ttlMs = 60_000;
  private readonly cache = new Map<string, CacheEntry>();

  constructor(@Inject(ConfigService) configService: ConfigService) {
    this.baseUrl = (configService.get<string>('metadataServiceUrl') ?? process.env.METADATA_SERVICE_URL ?? '').replace(
      /\/$/,
      '',
    );
    this.internalAuthSecret = process.env.INTERNAL_AUTH_SECRET;
  }

  private headers(tenantId: string): Record<string, string> {
    return {
      [TENANT_ID_HEADER]: tenantId,
      [CORRELATION_ID_HEADER]: RequestContext.correlationId ?? '',
      ...(this.internalAuthSecret ? { [INTERNAL_AUTH_HEADER]: this.internalAuthSecret } : {}),
    };
  }

  /**
   * Resolve the tenant's compiled definitions for an entity. Uses the cache
   * when fresh; refetches otherwise; serves a stale entry if the refetch fails;
   * throws `MetadataUnavailableError` only when there is nothing cached at all.
   */
  async getDefinitions(tenantId: string, entity: string): Promise<CompiledFieldDefinition[]> {
    const cacheKey = `${tenantId}:${entity}`;
    const cached = this.cache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) return cached.definitions;
    if (!this.baseUrl) {
      if (cached) return cached.definitions;
      throw new MetadataUnavailableError('METADATA_SERVICE_URL is not configured');
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5_000);
    try {
      const response = await fetch(
        `${this.baseUrl}/api/v1/internal/metadata/${encodeURIComponent(entity)}/compiled`,
        { method: 'GET', headers: this.headers(tenantId), signal: controller.signal },
      );
      if (!response.ok) throw new Error(`metadata-service responded ${response.status}`);
      const json = (await response.json()) as { data: { definitions: CompiledFieldDefinition[] } };
      const definitions = json.data?.definitions ?? [];
      this.cache.set(cacheKey, { definitions, expiresAt: Date.now() + this.ttlMs });
      return definitions;
    } catch (err) {
      this.logger.warn(`metadata-service compiled lookup failed (${entity}): ${String(err)}`);
      if (cached) return cached.definitions;
      throw new MetadataUnavailableError(`Custom-field definitions unavailable for ${entity}`);
    } finally {
      clearTimeout(timer);
    }
  }
}
