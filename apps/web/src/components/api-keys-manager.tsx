'use client';

import { useCallback, useEffect, useState } from 'react';
import { Card, Input, Button, Badge } from '@researchtrics/ui';

interface KeyRow {
  id: string;
  name: string;
  prefix: string;
  createdAt: string;
  lastUsedAt: string | null;
  revoked: boolean;
}

const ENDPOINT = '/api/v1/researchers/me/api-keys';

export function ApiKeysManager() {
  const [keys, setKeys] = useState<KeyRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [freshKey, setFreshKey] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(ENDPOINT);
      const json = await res.json();
      if (res.ok) setKeys(json.data as KeyRow[]);
      else setError(json?.error?.message ?? 'Failed to load keys');
    } catch {
      setError('Network error loading keys');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function create(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setFreshKey(null);
    try {
      const res = await fetch(ENDPOINT, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ name: name.trim() || undefined }),
      });
      const json = await res.json();
      if (res.ok) {
        setFreshKey(json.data.key as string);
        setName('');
        await load();
      } else {
        setError(json?.error?.message ?? 'Failed to create key');
      }
    } catch {
      setError('Network error creating key');
    } finally {
      setBusy(false);
    }
  }

  async function revoke(id: string) {
    if (!confirm('Revoke this key? Any app using it will stop working immediately.')) return;
    setError(null);
    try {
      const res = await fetch(`${ENDPOINT}/${id}`, { method: 'DELETE' });
      if (res.ok) await load();
      else {
        const json = await res.json().catch(() => ({}));
        setError(json?.error?.message ?? 'Failed to revoke key');
      }
    } catch {
      setError('Network error revoking key');
    }
  }

  return (
    <div>
      <form onSubmit={create} className="flex flex-wrap items-end gap-3">
        <label className="block">
          <span className="text-sm text-rt-muted">Key name</span>
          <Input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="My integration"
            maxLength={80}
            className="mt-1"
          />
        </label>
        <Button type="submit" disabled={busy}>
          {busy ? 'Creating…' : 'Create key'}
        </Button>
      </form>

      {error ? <p className="mt-3 text-sm text-rt-error">{error}</p> : null}

      {freshKey ? (
        <Card className="mt-4 border-rt-gold p-4">
          <p className="text-sm font-medium text-rt-text">
            Copy your key now — it won&rsquo;t be shown again.
          </p>
          <div className="mt-2 flex items-center gap-2">
            <code className="block grow overflow-x-auto rounded bg-rt-blue-light px-3 py-2 font-mono text-sm">
              {freshKey}
            </code>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => {
                void navigator.clipboard?.writeText(freshKey);
                setCopied(true);
                setTimeout(() => setCopied(false), 2000);
              }}
            >
              {copied ? 'Copied' : 'Copy'}
            </Button>
          </div>
        </Card>
      ) : null}

      <h2 className="mt-8 text-lg font-semibold text-rt-text">Your keys</h2>
      {loading ? (
        <p className="mt-3 text-sm text-rt-muted">Loading…</p>
      ) : keys.length === 0 ? (
        <p className="mt-3 text-sm text-rt-muted">No API keys yet. Create one above to get started.</p>
      ) : (
        <ul className="mt-3 divide-y divide-rt-border">
          {keys.map((k) => (
            <li key={k.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
              <div className="min-w-0">
                <p className="font-medium text-rt-text">
                  {k.name}{' '}
                  {k.revoked ? <Badge variant="outline">Revoked</Badge> : null}
                </p>
                <p className="font-mono text-xs text-rt-muted">
                  {k.prefix}… · created {new Date(k.createdAt).toLocaleDateString('en-GB')}
                  {k.lastUsedAt ? ` · last used ${new Date(k.lastUsedAt).toLocaleDateString('en-GB')}` : ' · never used'}
                </p>
              </div>
              {!k.revoked ? (
                <Button type="button" variant="secondary" size="sm" onClick={() => revoke(k.id)}>
                  Revoke
                </Button>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
