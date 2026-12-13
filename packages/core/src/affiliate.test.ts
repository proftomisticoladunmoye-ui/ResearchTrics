import { describe, it, expect } from 'vitest';
import { affiliateLinksFromEnv } from './affiliate';

const json = (v: unknown) => ({ AFFILIATE_LINKS: JSON.stringify(v) });

describe('affiliateLinksFromEnv', () => {
  it('returns [] when unset, empty, or malformed', () => {
    expect(affiliateLinksFromEnv({})).toEqual([]);
    expect(affiliateLinksFromEnv({ AFFILIATE_LINKS: '  ' })).toEqual([]);
    expect(affiliateLinksFromEnv({ AFFILIATE_LINKS: 'not json' })).toEqual([]);
    expect(affiliateLinksFromEnv({ AFFILIATE_LINKS: '{"label":"x"}' })).toEqual([]); // not an array
  });

  it('parses valid links with optional note', () => {
    const r = affiliateLinksFromEnv(
      json([
        { label: 'Acme Editing', note: 'Fast manuscript editing', url: 'https://acme.example/ref?aff=rt' },
        { label: 'No note', url: 'http://tool.example' },
      ]),
    );
    expect(r).toEqual([
      { label: 'Acme Editing', note: 'Fast manuscript editing', url: 'https://acme.example/ref?aff=rt' },
      { label: 'No note', url: 'http://tool.example' },
    ]);
  });

  it('drops items without a label or with a non-http(s) URL', () => {
    const r = affiliateLinksFromEnv(
      json([
        { label: '', url: 'https://ok.example' },
        { label: 'Bad', url: 'javascript:alert(1)' },
        { label: 'No url' },
        { label: 'Good', url: 'https://ok.example' },
      ]),
    );
    expect(r.map((l) => l.label)).toEqual(['Good']);
  });

  it('caps at 6 links', () => {
    const env = json(Array.from({ length: 12 }, (_, i) => ({ label: `L${i}`, url: `https://x${i}.example` })));
    expect(affiliateLinksFromEnv(env)).toHaveLength(6);
  });
});
