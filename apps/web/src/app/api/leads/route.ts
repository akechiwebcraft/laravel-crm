/**
 * Public lead-capture endpoint. Accepts the contact / request-a-demo form and
 * creates a real Lead in the CRM (server-side, with the marketing tenant id).
 * Validates minimally and never leaks backend errors.
 */
import { NextResponse } from 'next/server';
import { createLead } from '@/lib/marketing/api';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function POST(request: Request): Promise<NextResponse> {
  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ ok: false, error: 'Invalid request.' }, { status: 400 });
  }

  const name = typeof body.name === 'string' ? body.name.trim() : '';
  const email = typeof body.email === 'string' ? body.email.trim() : '';
  const company = typeof body.company === 'string' ? body.company.trim() : undefined;
  const phone = typeof body.phone === 'string' ? body.phone.trim() : undefined;
  const message = typeof body.message === 'string' ? body.message.trim() : undefined;

  if (name.length < 2) {
    return NextResponse.json({ ok: false, error: 'Please enter your name.' }, { status: 422 });
  }
  if (!EMAIL_RE.test(email)) {
    return NextResponse.json({ ok: false, error: 'Please enter a valid email address.' }, { status: 422 });
  }

  const created = await createLead({ name, email, company, phone, message });
  if (!created) {
    return NextResponse.json(
      { ok: false, error: 'We couldn’t submit your request right now. Please try again shortly.' },
      { status: 502 },
    );
  }
  return NextResponse.json({ ok: true });
}
