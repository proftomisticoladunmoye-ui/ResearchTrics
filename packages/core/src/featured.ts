/**
 * Featured / promoted listings (a paid, clearly-labelled placement on Discover
 * and Opportunities). Driven by a single JSON env var so a sold slot can be
 * filled and cleared without a code deploy — the same model as the newsletter
 * sponsor slot. No DB, no payment API.
 *
 * FEATURED_LISTINGS is a JSON array, e.g.:
 *   [{"title":"Call for Papers — J. of X","subtitle":"Deadline 30 Jun",
 *     "url":"https://example.org/cfp","badge":"Journal","surface":"opportunities"}]
 */
export interface FeaturedListing {
  title: string;
  subtitle?: string;
  url: string;
  badge?: string;
  /** Where to show it. Defaults to 'both'. */
  surface?: 'discover' | 'opportunities' | 'both';
}

const MAX_LISTINGS = 4;

/**
 * Parse and validate featured listings from env. Returns [] on anything
 * malformed — a bad JSON blob never breaks the page. Each item must have a
 * non-empty title and an http(s) URL (no javascript:/data: links). When
 * `surface` is given, only listings for that surface (or 'both') are returned.
 */
export function featuredListingsFromEnv(
  env: Record<string, string | undefined> = process.env,
  surface?: 'discover' | 'opportunities',
): FeaturedListing[] {
  const raw = env.FEATURED_LISTINGS?.trim();
  if (!raw) return [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return [];
  }
  if (!Array.isArray(parsed)) return [];

  const out: FeaturedListing[] = [];
  for (const item of parsed) {
    if (!item || typeof item !== 'object') continue;
    const o = item as Record<string, unknown>;
    const title = typeof o.title === 'string' ? o.title.trim() : '';
    const url = typeof o.url === 'string' ? o.url.trim() : '';
    if (!title || !/^https?:\/\//i.test(url)) continue;
    const sfc =
      o.surface === 'discover' || o.surface === 'opportunities' ? o.surface : 'both';
    const listing: FeaturedListing = { title, url, surface: sfc };
    if (typeof o.subtitle === 'string' && o.subtitle.trim()) listing.subtitle = o.subtitle.trim();
    if (typeof o.badge === 'string' && o.badge.trim()) listing.badge = o.badge.trim();
    out.push(listing);
  }

  const filtered = surface
    ? out.filter((l) => l.surface === 'both' || l.surface === surface)
    : out;
  return filtered.slice(0, MAX_LISTINGS);
}
