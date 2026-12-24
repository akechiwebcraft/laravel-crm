/**
 * POST /api/auth/logout: revokes the Sanctum token at Laravel (which also
 * records the sign-out) and clears every session cookie. The cookies are
 * cleared even when Laravel cannot be reached.
 */
import { NextResponse } from 'next/server';
import { clearSession, getAccessToken } from '@/lib/session';
import type { ApiResponse } from '@/lib/types';
import { laravel } from '@/server/laravel/client';

export async function POST(): Promise<NextResponse> {
  const token = await getAccessToken();
  if (token) {
    try {
      await laravel('auth/logout', { method: 'POST', token });
    } catch (error) {
      console.warn('[auth/logout] revocation failed, clearing cookies anyway', error);
    }
  }

  await clearSession();
  return NextResponse.json<ApiResponse<{ loggedOut: true }>>({
    success: true,
    message: 'Signed out',
    data: { loggedOut: true },
    errors: [],
    meta: {},
  });
}