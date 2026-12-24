// HTTP envelope + cross-cutting filters/interceptors
export * from './http/api-response';
export * from './http/response.interceptor';
export * from './http/all-exceptions.filter';

// Exceptions
export * from './exceptions/domain.exception';

// Request context + correlation
export * from './context/request-context';
export * from './logging/logger.service';
export * from './logging/correlation-id.middleware';

// Internal service-to-service authentication (doc 05)
export * from './auth/internal-auth.middleware';

// Observability: metrics + HTTP instrumentation (doc 09). Tracing bootstrap
// lives at the separate `@rocketcrm/common/tracing` subpath, not here — it
// must be the first thing `main.ts` imports (see observability/tracing.ts).
export * from './observability/metrics.service';
export * from './observability/metrics.controller';
export * from './observability/metrics.middleware';
export * from './observability/observability.module';

// Deploy profile (doc 10 — azure|fallback|local, surfaced via /health)
export * from './config/deploy-profile';

// Pagination
export * from './pagination/pagination';
export * from './pagination/cursor';

// Import staging + CSV parsing (doc 18)
export * from './import/import';

// Bulk operations + CSV export (doc 17)
export * from './bulk/bulk';
export * from './bulk/export-gateway';
export * from './bulk/export-gateway.module';
export * from './csv/csv';

// Custom-field definitions (doc 23 — Metadata). Lived as a byte-identical copy
// in crm-service and task-service; graduated here when the third and fourth
// consumers arrived, on the doc-15 rule that a primitive duplicated across apps
// belongs in the shared package before it drifts.
export * from './metadata/metadata-client';
export * from './metadata/custom-fields';
export * from './workflow/workflow-claim.client';
export * from './search/search-index.client';

// Rich-text sanitization (doc 20 — Collaboration)
export * from './richtext/sanitize';

// Privacy / DSR types (doc 28 — Compliance)
export * from './privacy/privacy.types';

// Domain-event delivery (2026-08-06 audit — every service's EventPublisher
// built a correct envelope and then only logged it, so no domain event had
// ever left the process that raised it)
export * from './events/event-transport';

// Constants
export * from './constants';
