/**
 * POST /api/auth/login: signs in against the Laravel API and keeps its
 * Sanctum token in httpOnly cookies, so the browser never sees it.
 *
 * Body and answers are the original route's: `{ tenant | tenantId, email,
 * password, mfaCode? }` in, `{ user: SessionUser }` out, and one "Invalid
 * email or password" for an unknown workspace, an unknown email, a wrong
 * password, or an account that is not a member of that workspace.
 * Laravel records the sign-in (audit) and throttles repeated attempts.
 */
import { NextResponse } from 'next/server';
import { writeSession, setActiveSelection } from '@/lib/session';
import type { ApiResponse, SessionUser } from '@/lib/types';
import { LaravelError, laravel } from '@/server/laravel/client';
import { toSessionUser, type LaravelSession } from '@/server/laravel/session';

interface LoginBody {
  tenantId?: string;
  tenant?: string;
  email?: string;
  password?: string;
  mfaCode?: string;
}

interface LaravelLogin extends LaravelSession {
  token: string;
  expiresAt: string;
}

function fail(status: number, message: string, code: string): NextResponse {
  const body: ApiResponse = { success: false, message, data: null, errors: [{ code, message }], meta: {} };
  return NextResponse.json(body, { status });
}

export async function POST(req: Request): Promise<NextResponse> {
  let body: LoginBody;
  try {
    body = (await req.json()) as LoginBody;
  } catch {
    return fail(400, 'Invalid request body', 'INVALID_BODY');
  }

  const tenant = (body.tenantId ?? body.tenant)?.trim();
  const email = body.email?.trim().toLowerCase();
  const password = body.password;
  if (!tenant || !email || !password) {
    return fail(422, 'tenant (or tenantId), email and password are required', 'VALIDATION_ERROR');
  }

  let login: LaravelLogin;
  try {
    login = await laravel<LaravelLogin>('auth/login', {
      method: 'POST',
      token: null,
      body: { tenant, email, password },
      headers: {
        'User-Agent': req.headers.get('user-agent') ?? 'akechi-crm-web',
        ...(req.headers.get('x-forwarded-for') ? { 'X-Forwarded-For': req.headers.get('x-forwarded-for') as string } : {}),
      },
    });
  } catch (error) {
    if (error instanceof LaravelError) {
      if (error.status === 401 || error.status === 403 || error.status === 422) {
        return fail(401, 'Invalid email or password', 'INVALID_CREDENTIALS');
      }
      if (error.status === 429) {
        return fail(429, 'Too many sign-in attempts. Try again later.', 'TOO_MANY_ATTEMPTS');
      }
      return fail(error.status >= 500 ? 502 : error.status, error.message, error.code);
    }
    throw error;
  }

  const user: SessionUser = toSessionUser(login);
  const expiresIn = Math.max(60, Math.floor((new Date(login.expiresAt).getTime() - Date.now()) / 1000));

  // Sanctum has no refresh token: the one token is the whole session.
  await writeSession({ accessToken: login.token, refreshToken: 'sanctum', expiresIn, tokenType: 'Bearer' }, user);
  await setActiveSelection({ tenantId: user.tenantId });

  return NextResponse.json<ApiResponse<{ user: SessionUser }>>({
    success: true,
    message: 'Signed in',
    data: { user },
    errors: [],
    meta: {},
  });
}