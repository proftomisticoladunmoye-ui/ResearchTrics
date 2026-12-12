'use client';

import { useState } from 'react';

type Prefs = { emailNewsletter: boolean; emailDigest: boolean; emailMilestones: boolean; emailOnboarding: boolean };

const OPTIONS: { key: keyof Prefs; label: string; desc: string }[] = [
  { key: 'emailNewsletter', label: 'Research Visibility Weekly', desc: 'The weekly newsletter — most-read research across the platform.' },
  { key: 'emailDigest', label: 'Weekly activity digest', desc: 'Reads, downloads, profile views and new citations of your work.' },
  { key: 'emailMilestones', label: 'Milestone alerts', desc: 'When your research reaches a new read or citation milestone.' },
  { key: 'emailOnboarding', label: 'Tips & getting started', desc: 'Short guidance on making your research more visible.' },
];

/**
 * Email preference center (§41). Auto-saves each toggle to the profile endpoint.
 * Account/security emails (verification, etc.) are always sent and not listed.
 */
export function EmailPreferences({ initial }: { initial: Prefs }) {
  const [prefs, setPrefs] = useState<Prefs>(initial);
  const [state, setState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');

  async function toggle(key: keyof Prefs) {
    const next = { ...prefs, [key]: !prefs[key] };
    setPrefs(next);
    setState('saving');
    try {
      const res = await fetch('/api/v1/researchers/me', {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ emailPreferences: next }),
      });
      setState(res.ok ? 'saved' : 'error');
    } catch {
      setState('error');
    }
  }

  return (
    <div>
      <div className="flex items-center justify-between">
        <h2 className="text-base font-semibold text-rt-text">Email preferences</h2>
        {state === 'saving' ? <span className="text-xs text-rt-muted">Saving…</span> : null}
        {state === 'saved' ? <span className="text-xs text-rt-success">Saved</span> : null}
        {state === 'error' ? <span className="text-xs text-rt-error">Couldn’t save — try again</span> : null}
      </div>
      <p className="mt-1 text-sm text-rt-muted">
        Choose what we email you. Account and security emails are always sent.
      </p>
      <ul className="mt-4 space-y-3">
        {OPTIONS.map((o) => (
          <li key={o.key} className="flex items-start justify-between gap-4">
            <div>
              <label htmlFor={`pref-${o.key}`} className="text-sm font-medium text-rt-text">{o.label}</label>
              <p className="text-xs text-rt-muted">{o.desc}</p>
            </div>
            <button
              id={`pref-${o.key}`}
              role="switch"
              aria-checked={prefs[o.key]}
              aria-label={o.label}
              onClick={() => toggle(o.key)}
              className={`relative mt-0.5 inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${
                prefs[o.key] ? 'bg-rt-blue' : 'bg-rt-border'
              }`}
            >
              <span
                className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform ${
                  prefs[o.key] ? 'translate-x-5' : 'translate-x-0.5'
                }`}
              />
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
