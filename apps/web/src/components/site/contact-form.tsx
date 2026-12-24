'use client';

import { useState } from 'react';
import { Check, Loader2, AlertCircle } from 'lucide-react';

type Status = 'idle' | 'submitting' | 'success' | 'error';

const inputClass =
  'w-full rounded-xl border border-[var(--color-border-strong)] bg-[var(--color-bg-soft)] px-4 py-2.5 text-sm text-[var(--color-fg)] placeholder:text-[var(--color-fg-subtle)] focus:border-[var(--color-brand)] focus:outline-none';

export function ContactForm() {
  const [status, setStatus] = useState<Status>('idle');
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setStatus('submitting');
    setError(null);
    const form = new FormData(e.currentTarget);
    const payload = {
      name: String(form.get('name') ?? ''),
      email: String(form.get('email') ?? ''),
      company: String(form.get('company') ?? ''),
      phone: String(form.get('phone') ?? ''),
      message: String(form.get('message') ?? ''),
    };
    try {
      const res = await fetch('/api/leads', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = (await res.json()) as { ok: boolean; error?: string };
      if (res.ok && data.ok) {
        // Doc 28 — record consent alongside the lead capture.
        void fetch('/api/consent', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            email: payload.email,
            source: 'MARKETING_LEAD_CAPTURE',
            version: '2026-07',
            granted: true,
          }),
        }).catch(() => {/* non-blocking — consent failure must not block the form */});
        setStatus('success');
      } else {
        setStatus('error');
        setError(data.error ?? 'Something went wrong. Please try again.');
      }
    } catch {
      setStatus('error');
      setError('Network error. Please try again.');
    }
  }

  if (status === 'success') {
    return (
      <div className="flex flex-col items-center gap-3 rounded-2xl border border-[var(--color-brand)]/50 bg-[var(--color-surface)] p-10 text-center">
        <span className="flex size-12 items-center justify-center rounded-full bg-[var(--color-brand)] text-white">
          <Check className="size-6" />
        </span>
        <h3 className="text-xl font-semibold">Thanks — we&apos;ll be in touch</h3>
        <p className="max-w-sm text-sm text-[var(--color-fg-muted)]">
          Your request has reached our team. We typically respond within one business day.
        </p>
      </div>
    );
  }

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4 rounded-2xl border-hairline bg-[var(--color-surface)] p-6 sm:p-8">
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="flex flex-col gap-1.5 text-sm">
          <span className="text-[var(--color-fg-muted)]">Name *</span>
          <input name="name" required className={inputClass} placeholder="Ada Lovelace" />
        </label>
        <label className="flex flex-col gap-1.5 text-sm">
          <span className="text-[var(--color-fg-muted)]">Work email *</span>
          <input name="email" type="email" required className={inputClass} placeholder="ada@company.com" />
        </label>
        <label className="flex flex-col gap-1.5 text-sm">
          <span className="text-[var(--color-fg-muted)]">Company</span>
          <input name="company" className={inputClass} placeholder="Analytical Engines Ltd" />
        </label>
        <label className="flex flex-col gap-1.5 text-sm">
          <span className="text-[var(--color-fg-muted)]">Phone</span>
          <input name="phone" className={inputClass} placeholder="+1 555 0100" />
        </label>
      </div>
      <label className="flex flex-col gap-1.5 text-sm">
        <span className="text-[var(--color-fg-muted)]">How can we help?</span>
        <textarea name="message" rows={4} className={inputClass} placeholder="Tell us about your team and what you'd like to see." />
      </label>

      {status === 'error' && error && (
        <p className="flex items-center gap-2 text-sm text-red-400">
          <AlertCircle className="size-4" /> {error}
        </p>
      )}

      <button
        type="submit"
        disabled={status === 'submitting'}
        className="inline-flex items-center justify-center gap-2 rounded-full bg-[var(--color-brand)] px-6 py-3 text-sm font-medium text-white transition-colors hover:bg-[var(--color-brand-600)] disabled:opacity-60"
      >
        {status === 'submitting' ? (
          <>
            <Loader2 className="size-4 animate-spin" /> Submitting…
          </>
        ) : (
          'Request a demo'
        )}
      </button>
      <p className="text-xs text-[var(--color-fg-subtle)]">
        By submitting, you agree to be contacted about AKechi CRM. We never share your details.
      </p>
    </form>
  );
}
