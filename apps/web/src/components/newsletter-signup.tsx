'use client';

import { useState } from 'react';

/**
 * Footer email capture for the retention engine. Opts a visitor into the weekly
 * research-visibility update. Posts to /api/v1/subscribe (rate-limited); shows a
 * uniform success message without revealing whether the address already existed.
 */
export function NewsletterSignup({ source = 'footer' }: { source?: string }) {
  const [email, setEmail] = useState('');
  const [state, setState] = useState<'idle' | 'loading' | 'done' | 'error'>('idle');
  const [message, setMessage] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (state === 'loading') return;
    setState('loading');
    setMessage(null);
    try {
      const res = await fetch('/api/v1/subscribe', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ email, source }),
      });
      const body = (await res.json().catch(() => ({}))) as { data?: { subscribed?: boolean; message?: string }; error?: { message?: string } };
      if (!res.ok) {
        setState('error');
        setMessage(body.error?.message ?? 'Something went wrong. Please try again.');
        return;
      }
      if (body.data?.subscribed) {
        setState('done');
        setMessage(body.data.message ?? 'You’re in — check your inbox.');
        setEmail('');
      } else {
        setState('error');
        setMessage(body.data?.message ?? 'Please enter a valid email address.');
      }
    } catch {
      setState('error');
      setMessage('Network error. Please try again.');
    }
  }

  return (
    <div>
      <h2 className="text-sm font-semibold text-rt-text">Research Visibility Weekly</h2>
      <p className="mt-1 text-sm text-rt-muted">
        Get the most-read research, new citations, and visibility tips — free, every week.
      </p>
      {state === 'done' ? (
        <p className="mt-3 text-sm font-medium text-rt-success">{message}</p>
      ) : (
        <form onSubmit={submit} className="mt-3 flex flex-col gap-2 sm:flex-row">
          <label htmlFor="newsletter-email" className="sr-only">Email address</label>
          <input
            id="newsletter-email"
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@institution.edu"
            autoComplete="email"
            className="min-w-0 flex-1 rounded-lg border border-rt-border bg-rt-white px-3 py-2 text-sm text-rt-text"
          />
          <button
            type="submit"
            disabled={state === 'loading'}
            className="rounded-lg bg-rt-blue px-4 py-2 text-sm font-medium text-white disabled:opacity-60"
          >
            {state === 'loading' ? 'Subscribing…' : 'Subscribe'}
          </button>
        </form>
      )}
      {state === 'error' && message ? <p className="mt-2 text-xs text-rt-error">{message}</p> : null}
      <p className="mt-2 text-xs text-rt-muted">No spam. Unsubscribe anytime.</p>
    </div>
  );
}
