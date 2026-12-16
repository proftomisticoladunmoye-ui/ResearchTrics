'use client';

import { useState } from 'react';
import { Card, Button } from '@researchtrics/ui';

function CopyBox({ label, value, multiline }: { label: string; value: string; multiline?: boolean }) {
  const [copied, setCopied] = useState(false);
  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      /* clipboard unavailable */
    }
  }
  return (
    <div>
      <div className="flex items-center justify-between gap-2">
        <span className="text-sm font-medium text-rt-text">{label}</span>
        <Button type="button" size="sm" variant="secondary" onClick={copy}>
          {copied ? 'Copied' : 'Copy'}
        </Button>
      </div>
      {multiline ? (
        <pre className="mt-1 overflow-x-auto rounded bg-rt-blue-light px-3 py-2 text-xs text-rt-text">
          <code>{value}</code>
        </pre>
      ) : (
        <code className="mt-1 block overflow-x-auto rounded bg-rt-blue-light px-3 py-2 font-mono text-sm text-rt-text">
          {value}
        </code>
      )}
    </div>
  );
}

export function ShareKit({
  profileUrl,
  badgeUrl,
  displayName,
}: {
  profileUrl: string;
  badgeUrl: string;
  displayName: string;
}) {
  const enc = encodeURIComponent;
  const embed = `<a href="${profileUrl}"><img src="${badgeUrl}" alt="${displayName} on ResearchTrics" width="260" height="44" /></a>`;
  const signature = `${displayName} · Research profile: ${profileUrl}`;
  const social = [
    { label: 'Share on X', href: `https://twitter.com/intent/tweet?url=${enc(profileUrl)}&text=${enc(`My research profile on ResearchTrics`)}` },
    { label: 'Share on LinkedIn', href: `https://www.linkedin.com/sharing/share-offsite/?url=${enc(profileUrl)}` },
    { label: 'Email', href: `mailto:?subject=${enc('My research profile')}&body=${enc(profileUrl)}` },
  ];

  return (
    <div className="space-y-6">
      <Card className="p-5">
        <CopyBox label="Your profile link" value={profileUrl} />
        <p className="mt-2 text-xs text-rt-muted">
          Add this to your ORCID &ldquo;Websites&rdquo;, university bio, and social profiles — each
          link helps your ResearchTrics profile rank in Google.
        </p>
      </Card>

      <Card className="p-5">
        <CopyBox label="Email signature" value={signature} />
      </Card>

      <Card className="p-5">
        <div className="mb-3 flex items-center gap-3">
          <span className="text-sm font-medium text-rt-text">Website badge</span>
          <img src={badgeUrl} alt="ResearchTrics profile badge preview" width={260} height={44} />
        </div>
        <CopyBox label="Embed code (paste on your site/blog)" value={embed} multiline />
      </Card>

      <Card className="p-5">
        <span className="text-sm font-medium text-rt-text">Share on social</span>
        <div className="mt-2 flex flex-wrap gap-2">
          {social.map((s) => (
            <Button key={s.label} asChild size="sm" variant="secondary">
              <a href={s.href} target="_blank" rel="noopener noreferrer">
                {s.label}
              </a>
            </Button>
          ))}
        </div>
      </Card>
    </div>
  );
}
