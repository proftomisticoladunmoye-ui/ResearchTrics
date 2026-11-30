import { NextResponse } from 'next/server';
import { SITEMAP_TYPES, renderSitemapIndex, XML_HEADERS, type SitemapEntry } from '@/lib/sitemap';
import { buildSitemapEntries, latestLastmod } from '@/lib/sitemap-data';

// ISR: the index derives each child's <lastmod> from its entries, so building it
// touches every type (~5.5k rows). Cache it for 3h so a crawler fetch is served
// from cache instead of running all those queries on a cold instance (which
// intermittently 503'd → "Couldn't fetch" in Search Console).
export const revalidate = 10800;

const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? 'http://localhost:3000';

/**
 * Sitemap index → per-type sitemaps (Spec §42, §71). Each child carries a
 * <lastmod> derived from its newest entry. Resilient: if one type's lookup
 * fails, that child is still listed (without a lastmod) rather than failing the
 * whole index.
 */
export async function GET(): Promise<NextResponse> {
  const results = await Promise.allSettled(
    SITEMAP_TYPES.map(async (t): Promise<SitemapEntry> => ({
      loc: `${appUrl}/sitemaps/${t}`,
      lastmod: latestLastmod(await buildSitemapEntries(t)),
    })),
  );
  const entries: SitemapEntry[] = results.map((r, i) =>
    r.status === 'fulfilled' ? r.value : { loc: `${appUrl}/sitemaps/${SITEMAP_TYPES[i]}` },
  );
  return new NextResponse(renderSitemapIndex(entries), { headers: XML_HEADERS });
}
