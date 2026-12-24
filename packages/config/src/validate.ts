import type { z } from 'zod';

/**
 * Build a validate function compatible with `@nestjs/config`'s
 * `ConfigModule.forRoot({ validate })`. On failure it throws with every
 * offending variable listed, so misconfiguration fails fast at boot.
 */
export function createEnvValidator<T extends z.ZodTypeAny>(schema: T) {
  return (rawConfig: Record<string, unknown>): z.infer<T> => {
    const result = schema.safeParse(rawConfig);
    if (!result.success) {
      const issues = result.error.issues
        .map((i) => `  - ${i.path.join('.') || '(root)'}: ${i.message}`)
        .join('\n');
      throw new Error(`Invalid environment configuration:\n${issues}`);
    }
    return result.data;
  };
}
