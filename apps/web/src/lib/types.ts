/**
 * Shared auth/session types for the merged app. This is a starting subset
 * (Phase 0 of the collapse plan) — expand it as each domain's business types
 * are ported into src/server/** and consumed by src/app/{portal,admin,app}/**.
 */

export interface ApiError {
  code: string;
  message: string;
  field?: string;
}

export interface PaginationMeta {
  page: number;
  pageSize: number;
  totalItems: number;
  totalPages: number;
  hasNextPage: boolean;
  hasPreviousPage: boolean;
}

export interface ResponseMeta {
  correlationId?: string;
  timestamp?: string;
  pagination?: PaginationMeta;
  [key: string]: unknown;
}

/** The standard envelope every API route returns. */
export interface ApiResponse<T = unknown> {
  success: boolean;
  message: string;
  data: T | null;
  errors: ApiError[];
  meta: ResponseMeta;
}

// ---------------------------------------------------------------------------
// Auth
// ---------------------------------------------------------------------------

export interface TokenPair {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
  tokenType: 'Bearer';
}

/** The principal resolved from a valid access token. */
export interface AuthenticatedUser {
  userId: string;
  tenantId: string;
  sessionId: string;
  email?: string;
  firstName?: string;
  lastName?: string;
  roles?: string[];
  permissions?: string[];
}

/** Which logged-in branch a session belongs to (drives the /login redirect + nav chrome). */
export type AppBranch = 'portal' | 'admin' | 'app';

/** What the browser keeps about the signed-in user (no tokens). */
export interface SessionUser {
  userId: string;
  tenantId: string;
  email: string;
  firstName?: string;
  lastName?: string;
  /** Which branch(es) this user may reach — used by proxy.ts's branch gate. */
  branches: AppBranch[];
  /** RBAC role keys, e.g. "admin", "sales-manager". */
  roles: string[];
  /** Flattened permission keys, e.g. "sales.read", "crm.contact.create". */
  permissions: string[];
  /** Grant version the session's roles/permissions were resolved at. */
  permVersion?: number;
}

// ---------------------------------------------------------------------------
// Notifications
// ---------------------------------------------------------------------------

/**
 * Shape returned by `GET /api/notifications` (and the single-row shape
 * `PATCH /api/notifications/:id/read` acts on). Deliberately NOT
 * `@rocketcrm/sdk`'s `Notification` type — that type has a `type` field this
 * app's real `Notification` model doesn't, and apps/portal's `isUnread`
 * compared its `status` against the string `'read'`, but the real
 * `NotificationStatus` enum is PENDING/SENT/FAILED/DEAD_LETTER (a delivery
 * state, not a read flag) — `readAt` is the only real read-tracking field.
 * First established in `components/dashboard/widgets/notifications-widget.tsx`
 * as an inline copy; centralized here now that `/portal/notifications` and
 * the header bell need the identical shape too, so the three don't drift.
 */
export interface Notification {
  id: string;
  channel: string;
  subject: string | null;
  body: string;
  status: string;
  readAt: string | null;
  createdAt: string;
}
