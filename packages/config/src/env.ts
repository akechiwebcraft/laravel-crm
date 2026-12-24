import { z } from 'zod';

/** Coerce common string env representations of booleans. */
export const booleanFromString = z
  .union([z.boolean(), z.string()])
  .transform((v) => (typeof v === 'boolean' ? v : ['1', 'true', 'yes', 'on'].includes(v.toLowerCase())));

/** Reusable schema fragments services compose into their own config schema. */

export const baseEnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  LOG_LEVEL: z.enum(['debug', 'verbose', 'log', 'warn', 'error']).default('log'),
});

export const redisEnvSchema = z.object({
  REDIS_HOST: z.string().default('localhost'),
  REDIS_PORT: z.coerce.number().int().positive().default(6379),
  REDIS_PASSWORD: z.string().optional().default(''),
});

export const corsEnvSchema = z.object({
  CORS_ORIGINS: z.string().default('http://localhost:3000'),
});

export const rateLimitEnvSchema = z.object({
  RATE_LIMIT_TTL: z.coerce.number().int().positive().default(60),
  RATE_LIMIT_LIMIT: z.coerce.number().int().positive().default(120),
});

export const jwtEnvSchema = z.object({
  JWT_ACCESS_SECRET: z.string().min(32, 'JWT_ACCESS_SECRET must be at least 32 chars'),
  JWT_REFRESH_SECRET: z.string().min(32, 'JWT_REFRESH_SECRET must be at least 32 chars'),
  JWT_ACCESS_TTL: z.coerce.number().int().positive().default(900),
  JWT_REFRESH_TTL: z.coerce.number().int().positive().default(2592000),
  JWT_ISSUER: z.string().default('rocketcrm'),
  JWT_AUDIENCE: z.string().default('rocketcrm-clients'),
});

/**
 * Env fragment for services enforcing permissions via `@rocketcrm/authz`.
 * `AUTHORIZATION_SERVICE_URL` is mandatory — a service importing the guard
 * must fail at boot rather than silently run without an authorizer.
 */
export const authzEnvSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    AUTHORIZATION_SERVICE_URL: z.string().url(),
    /** Audit decision-log sink; when unset, decision events are logged locally only. */
    AUDIT_SERVICE_URL: z.string().url().optional(),
    /** Feature-flags service URL (doc 22); when unset, @RequireFlag passes. */
    FEATURE_FLAGS_SERVICE_URL: z.string().url().optional(),
    /** Fraction of *allowed* decisions audited (denials are always audited). */
    AUTHZ_AUDIT_SAMPLE_RATE: z.coerce.number().min(0).max(1).default(0.01),
    AUTHZ_CACHE_TTL_MS: z.coerce.number().int().positive().default(60_000),
    AUTHZ_CACHE_MAX_ENTRIES: z.coerce.number().int().positive().default(10_000),
    /**
     * Shared service-to-service secret: the `@Internal()` route bypass in
     * `@rocketcrm/authz` and the blanket `InternalAuthMiddleware` in
     * `@rocketcrm/common` (doc 05). Optional in dev (unset disables both
     * checks); mandatory, >=32 chars, non-default in production.
     */
    INTERNAL_AUTH_SECRET: z.string().optional(),
  })
  .superRefine((env, ctx) => {
    if (env.NODE_ENV !== 'production') return;
    if (!env.INTERNAL_AUTH_SECRET || env.INTERNAL_AUTH_SECRET.length < 32) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['INTERNAL_AUTH_SECRET'],
        message: 'INTERNAL_AUTH_SECRET must be set (>=32 chars) in production',
      });
    } else if (/change-me|^dev-/i.test(env.INTERNAL_AUTH_SECRET)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['INTERNAL_AUTH_SECRET'],
        message: 'INTERNAL_AUTH_SECRET is a development default; set a real secret in production',
      });
    }
  });

/**
 * Env fragment for OTel tracing (doc 09). Parsed directly by
 * `initTracing()` in `@rocketcrm/common/tracing` — that call happens before
 * Nest's `ConfigModule` exists, so it reads `process.env` itself rather than
 * merging into each service's own schema (mirrors `authzEnvSchema`).
 */
export const otelEnvSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    /** OTel Collector endpoint (fans out to App Insights or Prometheus/Tempo at the collector — never a vendor SDK in app code). */
    OTEL_EXPORTER_OTLP_ENDPOINT: z.string().url().optional(),
  })
  .superRefine((env, ctx) => {
    if (env.NODE_ENV !== 'production') return;
    if (!env.OTEL_EXPORTER_OTLP_ENDPOINT) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['OTEL_EXPORTER_OTLP_ENDPOINT'],
        message:
          'OTEL_EXPORTER_OTLP_ENDPOINT must be set in production (doc 09) — point it at the OTel Collector.',
      });
    }
  });

/**
 * Which infra profile a running instance is actually wired to (doc 10, blueprint
 * §13 hosting policy). Purely informational — nothing in the app branches on
 * it — it exists so `/health` can surface "this pod is on the free-tier
 * fallback" for fleet visibility instead of that being silently invisible.
 */
export const deployEnvSchema = z.object({
  DEPLOY_PROFILE: z.enum(['azure', 'fallback', 'local']).default('local'),
});

/**
 * Env fragment for business services that call ops-service's attachment
 * endpoints internally (doc 19). Mirrors `authzEnvSchema`'s
 * `AUTHORIZATION_SERVICE_URL` shape: mandatory once a service imports the
 * attachments client, so a misconfigured deployment fails at boot rather than
 * 500ing on first upload.
 */
export const opsServiceUrlEnvSchema = z.object({
  OPS_SERVICE_URL: z.string().url(),
});

/** Doc 23 — owning services call metadata-service's `@Internal()` compiled
 *  definitions endpoint to validate `customFields`. */
export const metadataServiceUrlEnvSchema = z.object({
  METADATA_SERVICE_URL: z.string().url(),
});

/** Doc 30 W8 — services that push rows into reporting-service's read models. */
export const reportingServiceUrlEnvSchema = z.object({
  REPORTING_SERVICE_URL: z.string().url(),
});

/** Doc 30 W7 — services that fire domain events at the workflow engine. */
export const workflowServiceUrlEnvSchema = z.object({
  WORKFLOW_SERVICE_URL: z.string().url(),
});

/**
 * Doc 30 — project-service resolves a project's client against crm-service's
 * `@Internal()` company lookup; timesheet-service validates task/project ids
 * and pushes time rollups against task-service. Same mandatory-once-imported
 * shape as `opsServiceUrlEnvSchema`.
 */
export const crmServiceUrlEnvSchema = z.object({
  CRM_SERVICE_URL: z.string().url(),
});

export const taskServiceUrlEnvSchema = z.object({
  TASK_SERVICE_URL: z.string().url(),
});

export const projectServiceUrlEnvSchema = z.object({
  PROJECT_SERVICE_URL: z.string().url(),
});

/** Parse a comma-separated env value into a trimmed string array. */
export function parseList(value: string | undefined): string[] {
  if (!value) return [];
  return value
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}
