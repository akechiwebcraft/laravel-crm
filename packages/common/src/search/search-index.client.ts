import { Inject, Injectable, Logger, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { CORRELATION_ID_HEADER, INTERNAL_AUTH_HEADER, TENANT_ID_HEADER } from '../constants/index';
import { RequestContext } from '../context/request-context';

/** One searchable record, as its owning service describes it. */
export interface SearchIndexDocument {
  entityType: string;
  entityId: string;
  title: string;
  subtitle?: string;
  url?: string;
  snippet?: string;
  keywords?: string;
  weight?: number;
  /**
   * Permission this row demands beyond its entity type's own.
   *
   * Only needed for types whose rows differ in visibility — today that is
   * `document` (an attachment is readable by whoever may read the record it
   * hangs off, so a ticket attachment and a lead attachment are not the same
   * audience). Leave unset everywhere else.
   */
  requiredPermission?: string;
}

/**
 * Tenant id for records that belong to no tenant, mirroring the constant in
 * search-service. knowledge-base-service is platform-global — no `tenant_id`
 * column, no tenant header — so its articles index under this sentinel and
 * search returns them to every tenant.
 */
export const PLATFORM_TENANT_ID = '00000000-0000-0000-0000-000000000000';

/**
 * Pushes records into the global search index.
 *
 * ── Why every service needs this ─────────────────────────────────────────
 *
 * `search_documents` had a reader and no writer. `SearchService.search` queried
 * it, all four frontends shipped a search page and a Cmd-K palette, and the only
 * thing that ever inserted a row was search-service's demo seed. Global search
 * therefore returned the demo fixtures and, for any real tenant, nothing —
 * silently, because an empty result set is indistinguishable from "no matches".
 *
 * ── Fire-and-forget, on purpose ──────────────────────────────────────────
 *
 * Indexing never blocks or fails the business write that triggered it. A lead
 * that saved but did not index is a lead you cannot find yet; a lead that failed
 * to save because the search service was down is lost work. Failures are logged
 * and the call returns. This is the same discipline `deliverIntegrationEvent`
 * and `TaskLookupClient` already follow, and the opposite of
 * `TimesheetHoursClient`, which must not fail open because its output is money.
 */
@Injectable()
export class SearchIndexClient {
  private readonly logger = new Logger(SearchIndexClient.name);
  private readonly baseUrl: string;
  private readonly internalAuthSecret?: string;

  constructor(@Optional() @Inject(ConfigService) configService?: ConfigService) {
    this.baseUrl = (
      configService?.get<string>('searchServiceUrl') ??
      process.env.SEARCH_SERVICE_URL ??
      ''
    ).replace(/\/$/, '');
    this.internalAuthSecret = process.env.INTERNAL_AUTH_SECRET;
  }

  private headers(tenantId: string): Record<string, string> {
    return {
      'content-type': 'application/json',
      [TENANT_ID_HEADER]: tenantId,
      [CORRELATION_ID_HEADER]: RequestContext.correlationId ?? '',
      ...(this.internalAuthSecret ? { [INTERNAL_AUTH_HEADER]: this.internalAuthSecret } : {}),
    };
  }

  /**
   * Run an indexing projection, swallowing anything it throws.
   *
   * `index()` and `remove()` already never throw, but the code that *builds*
   * the document runs inside the caller's business write — reading fields,
   * formatting dates, mapping a parent type to a permission key. A bug there
   * (a `select:` that omitted a field, a null where the schema promised one)
   * would throw before the client was ever reached and fail the save that
   * triggered it. That is precisely the outcome fire-and-forget exists to
   * prevent, so the guarantee lives here rather than depending on every
   * service remembering a try/catch.
   */
  safely(project: () => void): void {
    try {
      project();
    } catch (err) {
      this.logger.warn(`search index projection failed: ${String(err)}`);
    }
  }

  /** Index or re-index one record. Never throws. */
  index(tenantId: string, document: SearchIndexDocument): void {
    void this.send(`/api/v1/search/index`, 'POST', tenantId, document);
  }

  /** Index several records at once (backfills). Never throws. */
  indexMany(tenantId: string, documents: SearchIndexDocument[]): void {
    if (documents.length === 0) return;
    void this.send(`/api/v1/search/index/batch`, 'POST', tenantId, { documents });
  }

  /** Drop a record from the index when its source is deleted. Never throws. */
  remove(tenantId: string, entityType: string, entityId: string): void {
    void this.send(
      `/api/v1/search/index/${encodeURIComponent(entityType)}/${encodeURIComponent(entityId)}`,
      'DELETE',
      tenantId,
    );
  }

  private async send(path: string, method: 'POST' | 'DELETE', tenantId: string, body?: unknown): Promise<void> {
    if (!this.baseUrl || !tenantId) return;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5_000);
    try {
      const response = await fetch(`${this.baseUrl}${path}`, {
        method,
        headers: this.headers(tenantId),
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        signal: controller.signal,
      });
      if (!response.ok) throw new Error(`search-service responded ${response.status}`);
    } catch (err) {
      this.logger.warn(`search index ${method} ${path} failed: ${String(err)}`);
    } finally {
      clearTimeout(timer);
    }
  }
}
