/**
 * Public consent-recording endpoint for the marketing site.
 * Forwards the consent record to audit-service's compliance module.
 * Doc 28 — GDPR consent capture at the lead-capture form.
 */
import { NextResponse } from 'next/server';

const AUDIT_SERVICE_URL = process.env.AUDIT_SERVICE_URL ?? 'http://localhost:3004';
const INTERNAL_AUTH_SECRET = process.env.INTERNAL_AUTH_SECRET ?? '';

export async function POST(request: Request): Promise<NextResponse> {
  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ ok: false }, { status: 400 });
  }

  const email = typeof body.email === 'string' ? body.email.trim() : '';
  if (!email) return NextResponse.json({ ok: false }, { status: 422 });

  try {
    await fetch(`${AUDIT_SERVICE_URL}/api/v1/compliance/consent`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-internal-auth': INTERNAL_AUTH_SECRET,
        'x-forwarded-for': request.headers.get('x-forwarded-for') ?? '',
        'user-agent': request.headers.get('user-agent') ?? '',
      },
      body: JSON.stringify({
        email,
        source: body.source ?? 'MARKETING_LEAD_CAPTURE',
        version: body.version ?? '2026-07',
        granted: body.granted ?? true,
      }),
      // Every other outbound call in this app bounds itself; this one did not,
      // so an audit-service that accepts the connection and then never answers
      // would hold this handler — and its Next.js request slot — indefinitely.
      // The catch below already treats a failure as non-blocking; the timeout is
      // what makes "failure" reachable.
      signal: AbortSignal.timeout(5000),
    });
  } catch {
    // Non-critical — consent failure must not block the UI.
  }

  return NextResponse.json({ ok: true });
}
