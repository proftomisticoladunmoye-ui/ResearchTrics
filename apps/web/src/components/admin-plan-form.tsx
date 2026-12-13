'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Input, Button } from '@researchtrics/ui';

/** Admin form to grant/revoke Premium by email, slug, or RTX id. */
export function AdminPlanForm() {
  const router = useRouter();
  const [query, setQuery] = useState('');
  const [plan, setPlan] = useState<'premium' | 'free'>('premium');
  const [months, setMonths] = useState('12');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    try {
      const body: { query: string; plan: string; months?: number } = { query: query.trim(), plan };
      if (plan === 'premium' && months.trim()) body.months = Number(months);
      const res = await fetch('/api/v1/admin/plans', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
      });
      const json = await res.json();
      if (!res.ok) {
        setMsg({ ok: false, text: json?.error?.message ?? 'Request failed' });
      } else {
        const d = json.data;
        const until = d.planUntil ? ` until ${new Date(d.planUntil).toLocaleDateString('en-GB')}` : '';
        setMsg({
          ok: true,
          text: `${d.researcher.displayName} is now ${d.plan === 'premium' ? `Premium${until}` : 'Free'}.`,
        });
        setQuery('');
        router.refresh();
      }
    } catch {
      setMsg({ ok: false, text: 'Network error — please try again.' });
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="mt-4 grid gap-3 sm:grid-cols-[1fr_auto_auto_auto] sm:items-end">
      <label className="block">
        <span className="text-sm text-rt-muted">Email, slug, or RTX id</span>
        <Input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="jane@uni.edu"
          required
          className="mt-1"
        />
      </label>
      <label className="block">
        <span className="text-sm text-rt-muted">Plan</span>
        <select
          value={plan}
          onChange={(e) => setPlan(e.target.value as 'premium' | 'free')}
          className="mt-1 block h-10 rounded-md border border-rt-border bg-rt-white px-3 text-sm"
        >
          <option value="premium">Premium</option>
          <option value="free">Free (revoke)</option>
        </select>
      </label>
      <label className="block">
        <span className="text-sm text-rt-muted">Months</span>
        <Input
          type="number"
          min={1}
          max={60}
          value={months}
          onChange={(e) => setMonths(e.target.value)}
          disabled={plan !== 'premium'}
          placeholder="∞"
          className="mt-1 w-24"
        />
      </label>
      <Button type="submit" disabled={busy || !query.trim()}>
        {busy ? 'Saving…' : 'Apply'}
      </Button>

      {msg ? (
        <p className={`sm:col-span-4 text-sm ${msg.ok ? 'text-rt-success' : 'text-rt-error'}`}>{msg.text}</p>
      ) : null}
    </form>
  );
}
