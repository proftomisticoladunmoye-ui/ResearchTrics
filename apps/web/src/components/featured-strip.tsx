import { Card, Badge } from '@researchtrics/ui';
import { featuredListingsFromEnv } from '@researchtrics/core';

/**
 * Paid, clearly-labelled "Featured" placement on Discover / Opportunities.
 * Content comes from the FEATURED_LISTINGS env var (see @researchtrics/core
 * featuredListingsFromEnv), so slots are sold and filled without a deploy.
 * Renders nothing when no listing targets this surface.
 *
 * Links use rel="sponsored nofollow" per Google's paid-link guidance so a
 * promoted placement never passes ranking signal.
 */
export function FeaturedStrip({ surface }: { surface: 'discover' | 'opportunities' }) {
  const items = featuredListingsFromEnv(process.env, surface);
  if (items.length === 0) return null;

  return (
    <section aria-label="Featured listings" className="mt-8">
      <div className="mb-2 flex items-center gap-2">
        <h2 className="text-sm font-semibold text-rt-text">Featured</h2>
        <span className="text-[11px] uppercase tracking-wide text-rt-muted">Promoted</span>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        {items.map((it, i) => (
          <Card key={`${it.url}-${i}`} className="border-rt-gold/60 p-4">
            <a
              href={it.url}
              target="_blank"
              rel="sponsored nofollow noopener noreferrer"
              className="block"
            >
              <div className="flex items-center gap-2">
                <span className="font-medium text-rt-text">{it.title}</span>
                {it.badge ? <Badge variant="gold">{it.badge}</Badge> : null}
              </div>
              {it.subtitle ? <p className="mt-1 text-sm text-rt-muted">{it.subtitle}</p> : null}
            </a>
          </Card>
        ))}
      </div>
    </section>
  );
}
