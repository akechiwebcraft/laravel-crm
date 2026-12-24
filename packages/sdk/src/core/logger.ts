/**
 * Logger — a tiny level-aware logger plus a no-op implementation. The default
 * console logger redacts obviously-sensitive fields so tokens never land in
 * logs. Hosts can pass their own {@link Logger} (e.g. pino) via SdkConfig.
 */
import type { Logger, LogLevel } from './types';

const LEVEL_WEIGHT: Record<Exclude<LogLevel, 'silent'>, number> = {
  debug: 10,
  info: 20,
  warn: 30,
  error: 40,
};

const REDACT_KEYS = new Set([
  'authorization',
  'accesstoken',
  'refreshtoken',
  'password',
  'token',
  'cookie',
  'set-cookie',
]);

/** Shallowly redact sensitive keys from a metadata object before logging. */
export function redact(meta?: Record<string, unknown>): Record<string, unknown> | undefined {
  if (!meta) return meta;
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(meta)) {
    out[key] = REDACT_KEYS.has(key.toLowerCase()) ? '[redacted]' : value;
  }
  return out;
}

export const noopLogger: Logger = {
  debug: () => undefined,
  info: () => undefined,
  warn: () => undefined,
  error: () => undefined,
};

/**
 * Console logger gated at `level`. Messages below the threshold are dropped;
 * 'silent' disables all output.
 */
export function createConsoleLogger(level: LogLevel = 'warn', prefix = '[rocketcrm-sdk]'): Logger {
  if (level === 'silent') return noopLogger;
  const threshold = LEVEL_WEIGHT[level];

  const emit =
    (lvl: Exclude<LogLevel, 'silent'>, sink: (...args: unknown[]) => void) =>
    (message: string, meta?: Record<string, unknown>) => {
      if (LEVEL_WEIGHT[lvl] < threshold) return;
      const safe = redact(meta);
      if (safe) sink(`${prefix} ${message}`, safe);
      else sink(`${prefix} ${message}`);
    };

  return {
    debug: emit('debug', console.debug.bind(console)),
    info: emit('info', console.info.bind(console)),
    warn: emit('warn', console.warn.bind(console)),
    error: emit('error', console.error.bind(console)),
  };
}
