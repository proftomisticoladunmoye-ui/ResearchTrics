/**
 * Affiliate "Recommended tools" links (manuscript editing, reference managers,
 * writing tools, books, etc.). Driven by the AFFILIATE_LINKS JSON env var so the
 * list can be curated without a deploy — the same model as featured listings and
 * the newsletter sponsor slot. No DB, no payment API; revenue is via the
 * partner's own affiliate program.
 *
 * AFFILIATE_LINKS is a JSON array, e.g.:
 *   [{"label":"Acme Editing","note":"Fast manuscript editing","url":"https://acme.example/ref?aff=rt"}]
 */
export interface AffiliateLink {
  label: string;
  url: string;
  note?: string;
}

const MAX_LINKS = 6;

/**
 * Parse and validate affiliate links from env. Returns [] on anything malformed
 * — a bad JSON blob never breaks the page. Each item needs a non-empty label and
 * an http(s) URL (no javascript:/data: links). Capped at 6.
 */
export function affiliateLinksFromEnv(
  env: Record<string, string | undefined> = process.env,
): AffiliateLink[] {
  const raw = env.AFFILIATE_LINKS?.trim();
  if (!raw) return [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return [];
  }
  if (!Array.isArray(parsed)) return [];

  const out: AffiliateLink[] = [];
  for (const item of parsed) {
    if (!item || typeof item !== 'object') continue;
    const o = item as Record<string, unknown>;
    const label = typeof o.label === 'string' ? o.label.trim() : '';
    const url = typeof o.url === 'string' ? o.url.trim() : '';
    if (!label || !/^https?:\/\//i.test(url)) continue;
    const link: AffiliateLink = { label, url };
    if (typeof o.note === 'string' && o.note.trim()) link.note = o.note.trim();
    out.push(link);
  }
  return out.slice(0, MAX_LINKS);
}
