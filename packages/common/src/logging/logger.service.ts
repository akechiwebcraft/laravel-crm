import { Injectable, type LoggerService, type LogLevel, Scope } from '@nestjs/common';
import pino, { type Logger as PinoLogger } from 'pino';
import { RequestContext } from '../context/request-context';

const LEVEL_PRIORITY: Record<string, number> = {
  debug: 10,
  verbose: 15,
  log: 20,
  warn: 30,
  error: 40,
};

/** Maps Nest's log levels onto pino's (pino has no "verbose"/"log" — fold them). */
const PINO_LEVEL: Record<string, pino.Level> = {
  debug: 'debug',
  verbose: 'trace',
  log: 'info',
  warn: 'warn',
  error: 'error',
};

/** Case-insensitive keys redacted (value replaced) anywhere in a logged object. */
const REDACTED_KEYS = new Set([
  'authorization',
  'cookie',
  'set-cookie',
  'x-internal-auth',
  'password',
  'newpassword',
  'oldpassword',
  'token',
  'accesstoken',
  'refreshtoken',
  'secret',
  'apikey',
  'otp',
  'otpauthurl',
  'recoverycodes',
]);
const REDACTED = '[REDACTED]';

/** Deep-clone `value`, replacing any key in {@link REDACTED_KEYS} (case-insensitive). */
function redact(value: unknown, seen = new WeakSet<object>()): unknown {
  if (value === null || typeof value !== 'object') return value;
  if (seen.has(value as object)) return '[Circular]';
  seen.add(value as object);
  if (Array.isArray(value)) return value.map((v) => redact(v, seen));
  const out: Record<string, unknown> = {};
  for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
    out[key] = REDACTED_KEYS.has(key.toLowerCase()) ? REDACTED : redact(val, seen);
  }
  return out;
}

/**
 * Structured JSON logger implementing Nest's LoggerService, backed by pino.
 * Emits one JSON object per line (stdout/stderr) so Loki/Promtail (fallback)
 * or Azure Monitor / Application Insights (primary, via the container's stdout
 * ingestion) can pick it up directly. Every entry is enriched with the active
 * correlation id, tenant, user, method, and route from RequestContext, and
 * known-sensitive fields are redacted before serialization. In a non-production,
 * TTY environment without a log collector, falls back to `pino-pretty` for
 * human-readable local dev output (doc 09 edge case).
 */
@Injectable({ scope: Scope.DEFAULT })
export class StructuredLogger implements LoggerService {
  private readonly serviceName: string;
  private readonly minPriority: number;
  private readonly pino: PinoLogger;

  /**
   * @param destination Test-only override (a plain writable with a
   * synchronous `write(line)`); production call sites never pass this —
   * pino's default destination writes to stdout.
   */
  constructor(
    serviceName = process.env.SERVICE_NAME ?? 'rocketcrm',
    destination?: pino.DestinationStream,
  ) {
    this.serviceName = serviceName;
    const level = (process.env.LOG_LEVEL ?? 'log').toLowerCase();
    this.minPriority = LEVEL_PRIORITY[level] ?? LEVEL_PRIORITY.log;
    const options: pino.LoggerOptions = {
      level: 'trace', // gating happens ourselves via minPriority, matching prior behavior
      base: { service: this.serviceName },
      timestamp: pino.stdTimeFunctions.isoTime,
      formatters: {
        level: (label) => ({ level: label }),
      },
    };
    if (destination) {
      this.pino = pino(options, destination);
    } else if (usePrettyTransport()) {
      this.pino = pino({ ...options, transport: { target: 'pino-pretty', options: { singleLine: true } } });
    } else {
      this.pino = pino(options);
    }
  }

  log(message: unknown, context?: string): void {
    this.write('log', message, context);
  }

  error(message: unknown, stackOrContext?: string, context?: string): void {
    this.write('error', message, context, stackOrContext);
  }

  warn(message: unknown, context?: string): void {
    this.write('warn', message, context);
  }

  debug(message: unknown, context?: string): void {
    this.write('debug', message, context);
  }

  verbose(message: unknown, context?: string): void {
    this.write('verbose', message, context);
  }

  setLogLevels?(_levels: LogLevel[]): void {
    // no-op: level is controlled via LOG_LEVEL env var
  }

  private write(level: string, message: unknown, context?: string, stack?: string): void {
    if ((LEVEL_PRIORITY[level] ?? 0) < this.minPriority) {
      return;
    }
    const ctx = RequestContext.get();
    const fields = redact({
      context: context ?? undefined,
      correlationId: ctx?.correlationId,
      tenantId: ctx?.tenantId,
      userId: ctx?.userId,
      method: ctx?.method,
      route: ctx?.route,
      stack: stack || undefined,
    }) as Record<string, unknown>;
    const msg = typeof message === 'string' ? message : safeStringify(redact(message));
    this.pino[PINO_LEVEL[level] ?? 'info'](fields, msg);
  }
}

/** Pretty transport only for interactive local dev (no collector, no CI/containers). */
function usePrettyTransport(): boolean {
  if (process.env.LOG_PRETTY === 'false') return false;
  if (process.env.LOG_PRETTY === 'true') return true;
  return process.env.NODE_ENV !== 'production' && process.stdout.isTTY === true;
}

function safeStringify(value: unknown): string {
  try {
    return JSON.stringify(value);
  } catch {
    return String(value);
  }
}
