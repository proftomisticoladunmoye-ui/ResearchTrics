import { describe, it, expect } from 'vitest';
import { featuredListingsFromEnv } from './featured';

const json = (v: unknown) => ({ FEATURED_LISTINGS: JSON.stringify(v) });

describe('featuredListingsFromEnv', () => {
  it('returns [] when unset or empty', () => {
    expect(featuredListingsFromEnv({})).toEqual([]);
    expect(featuredListingsFromEnv({ FEATURED_LISTINGS: '   ' })).toEqual([]);
  });

  it('returns [] on malformed JSON (never throws)', () => {
    expect(featuredListingsFromEnv({ FEATURED_LISTINGS: '{not json' })).toEqual([]);
    expect(featuredListingsFromEnv({ FEATURED_LISTINGS: '{"title":"x"}' })).toEqual([]); // not an array
  });

  it('parses valid listings and defaults surface to both', () => {
    const r = featuredListingsFromEnv(
      json([{ title: 'Acme CFP', subtitle: 'Deadline 30 Jun', url: 'https://acme.example/cfp', badge: 'Journal' }]),
    );
    expect(r).toEqual([
      { title: 'Acme CFP', subtitle: 'Deadline 30 Jun', url: 'https://acme.example/cfp', badge: 'Journal', surface: 'both' },
    ]);
  });

  it('drops items without a title or with a non-http(s) URL', () => {
    const r = featuredListingsFromEnv(
      json([
        { title: '', url: 'https://ok.example' },
        { title: 'Bad scheme', url: 'javascript:alert(1)' },
        { title: 'No url' },
        { title: 'Good', url: 'http://ok.example' },
      ]),
    );
    expect(r.map((l) => l.title)).toEqual(['Good']);
  });

  it('filters by surface (including both)', () => {
    const env = json([
      { title: 'D only', url: 'https://d.example', surface: 'discover' },
      { title: 'O only', url: 'https://o.example', surface: 'opportunities' },
      { title: 'Everywhere', url: 'https://e.example' },
    ]);
    expect(featuredListingsFromEnv(env, 'discover').map((l) => l.title)).toEqual(['D only', 'Everywhere']);
    expect(featuredListingsFromEnv(env, 'opportunities').map((l) => l.title)).toEqual(['O only', 'Everywhere']);
  });

  it('caps at 4 listings', () => {
    const env = json(Array.from({ length: 10 }, (_, i) => ({ title: `L${i}`, url: `https://x${i}.example` })));
    expect(featuredListingsFromEnv(env)).toHaveLength(4);
  });
});
