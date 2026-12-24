/**
 * Identity Service client — auth lifecycle, the current principal, sessions and
 * personal API tokens. Maps to the gateway `identity` upstream
 * (`/auth`, `/users`, `/sessions`, `/api-tokens`).
 */
import type { ApiClient } from '../core/api-client';
import type { ApiResponse, TokenPair } from '../core/types';
import type {
  ApiToken,
  AuthenticatedUser,
  Invitation,
  LoginRequest,
  LoginResult,
  PasswordPolicy,
  Session,
  SessionPolicy,
  UserProfile,
} from './models';

export class IdentityService {
  constructor(private readonly client: ApiClient) {}

  // ── Auth ──
  login(body: LoginRequest): Promise<ApiResponse<LoginResult>> {
    return this.client.post<LoginResult>('/auth/login', body);
  }

  /** Rotate tokens explicitly. (The SDK also does this automatically on 401.) */
  refresh(refreshToken: string): Promise<ApiResponse<TokenPair>> {
    return this.client.post<TokenPair>('/auth/refresh', { refreshToken });
  }

  logout(refreshToken?: string): Promise<ApiResponse<{ loggedOut: boolean }>> {
    return this.client.post<{ loggedOut: boolean }>('/auth/logout', { refreshToken });
  }

  /** The authenticated principal (id, tenant, roles, permissions). */
  me(): Promise<ApiResponse<AuthenticatedUser>> {
    return this.client.get<AuthenticatedUser>('/auth/me');
  }

  changePassword(body: { currentPassword: string; newPassword: string }): Promise<ApiResponse<void>> {
    return this.client.post<void>('/auth/change-password', body);
  }

  forgotPassword(body: { tenantId: string; email: string; redirectUrl?: string }): Promise<ApiResponse<void>> {
    return this.client.post<void>('/auth/forgot-password', body);
  }

  resetPassword(body: { token: string; newPassword: string }): Promise<ApiResponse<void>> {
    return this.client.post<void>('/auth/reset-password', body);
  }

  // ── Invitations (doc 07) ──
  listInvitations(status?: string): Promise<ApiResponse<Invitation[]>> {
    return this.client.get<Invitation[]>(`/invitations${status ? `?status=${encodeURIComponent(status)}` : ''}`);
  }

  createInvitation(body: {
    email: string;
    roleIds: string[];
    redirectUrl?: string;
  }): Promise<ApiResponse<Invitation>> {
    return this.client.post<Invitation>('/invitations', body);
  }

  resendInvitation(id: string, redirectUrl?: string): Promise<ApiResponse<Invitation>> {
    return this.client.post<Invitation>(`/invitations/${encodeURIComponent(id)}/resend`, { redirectUrl });
  }

  revokeInvitation(id: string): Promise<ApiResponse<void>> {
    return this.client.del<void>(`/invitations/${encodeURIComponent(id)}`);
  }

  /** Public: no auth token required (a fresh invitee has none yet). */
  acceptInvitation(body: {
    token: string;
    password: string;
    firstName?: string;
    lastName?: string;
  }): Promise<ApiResponse<{ userId: string; tenantId: string; email: string }>> {
    return this.client.post('/invitations/accept', body);
  }

  // ── MFA ──
  /** `otpAuthUrl` casing matches AuthService.setupMfa's actual response field. */
  setupMfa(): Promise<ApiResponse<{ secret: string; otpAuthUrl: string }>> {
    return this.client.post<{ secret: string; otpAuthUrl: string }>('/auth/mfa/setup');
  }

  confirmMfa(code: string): Promise<ApiResponse<{ recoveryCodes: string[] }>> {
    return this.client.post<{ recoveryCodes: string[] }>('/auth/mfa/confirm', { code });
  }

  disableMfa(code: string): Promise<ApiResponse<void>> {
    return this.client.post<void>('/auth/mfa/disable', { code });
  }

  // ── Profile (users) ──
  getProfile(): Promise<ApiResponse<UserProfile>> {
    return this.client.get<UserProfile>('/users/me');
  }

  updateProfile(
    patch: Partial<Pick<UserProfile, 'firstName' | 'lastName' | 'locale' | 'timezone'>>,
  ): Promise<ApiResponse<UserProfile>> {
    return this.client.patch<UserProfile>('/users/me', patch);
  }

  // ── Sessions ──
  listSessions(): Promise<ApiResponse<Session[]>> {
    return this.client.get<Session[]>('/sessions');
  }

  revokeSession(id: string): Promise<ApiResponse<void>> {
    return this.client.del<void>(`/sessions/${encodeURIComponent(id)}`);
  }

  revokeOtherSessions(): Promise<ApiResponse<void>> {
    return this.client.del<void>('/sessions/others');
  }

  // ── Tenant security policies (doc 08) ──
  getPasswordPolicy(): Promise<ApiResponse<PasswordPolicy>> {
    return this.client.get<PasswordPolicy>('/policies/password');
  }

  updatePasswordPolicy(body: Omit<PasswordPolicy, 'isDefault'>): Promise<ApiResponse<PasswordPolicy>> {
    return this.client.put<PasswordPolicy>('/policies/password', body);
  }

  getSessionPolicy(): Promise<ApiResponse<SessionPolicy>> {
    return this.client.get<SessionPolicy>('/policies/session');
  }

  updateSessionPolicy(body: Omit<SessionPolicy, 'isDefault'>): Promise<ApiResponse<SessionPolicy>> {
    return this.client.put<SessionPolicy>('/policies/session', body);
  }

  // ── API tokens ──
  listApiTokens(): Promise<ApiResponse<ApiToken[]>> {
    return this.client.get<ApiToken[]>('/api-tokens');
  }

  createApiToken(name: string): Promise<ApiResponse<ApiToken>> {
    return this.client.post<ApiToken>('/api-tokens', { name });
  }

  revokeApiToken(id: string): Promise<ApiResponse<void>> {
    return this.client.del<void>(`/api-tokens/${encodeURIComponent(id)}`);
  }
}
