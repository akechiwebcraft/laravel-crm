/** Cross-service enums. Kept as const objects (string unions) so they are
 *  safe to share between services without coupling to a single ORM/runtime. */

export const TokenType = {
  ACCESS: 'ACCESS',
  REFRESH: 'REFRESH',
  API: 'API',
} as const;
export type TokenType = (typeof TokenType)[keyof typeof TokenType];

export const MfaMethod = {
  TOTP: 'TOTP',
  // SMS / EMAIL / WEBAUTHN reserved for future providers
} as const;
export type MfaMethod = (typeof MfaMethod)[keyof typeof MfaMethod];

export const UserStatus = {
  PENDING: 'PENDING',
  ACTIVE: 'ACTIVE',
  SUSPENDED: 'SUSPENDED',
  DEACTIVATED: 'DEACTIVATED',
} as const;
export type UserStatus = (typeof UserStatus)[keyof typeof UserStatus];

export const NotificationChannel = {
  EMAIL: 'EMAIL',
  IN_APP: 'IN_APP',
  // SMS / WHATSAPP / PUSH / SLACK / TEAMS reserved for future providers
} as const;
export type NotificationChannel =
  (typeof NotificationChannel)[keyof typeof NotificationChannel];

export const AuditAction = {
  LOGIN: 'LOGIN',
  LOGOUT: 'LOGOUT',
  CREATE: 'CREATE',
  UPDATE: 'UPDATE',
  DELETE: 'DELETE',
  RESTORE: 'RESTORE',
  IMPORT: 'IMPORT',
  EXPORT: 'EXPORT',
  PERMISSION_CHANGE: 'PERMISSION_CHANGE',
  SETTINGS_CHANGE: 'SETTINGS_CHANGE',
  API_CALL: 'API_CALL',
} as const;
export type AuditAction = (typeof AuditAction)[keyof typeof AuditAction];
