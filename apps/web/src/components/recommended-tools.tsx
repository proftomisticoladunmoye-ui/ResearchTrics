import { Card } from '@researchtrics/ui';
import { affiliateLinksFromEnv } from '@researchtrics/core';

/**
 * Clearly-labelled "Recommended tools" affiliate block. Content comes from the
 * AFFILIATE_LINKS env var (see @researchtrics/core affiliateLinksFromEnv), so the
 * list is curated without a deploy. Renders nothing when none are configured.
 *
 * Links use rel="sponsored nofollow" per Google's paid-link guidance, and the
 * block carries an explicit affiliate disclosure (FTC-style).
 */
export function RecommendedTools({ className }: { className?: string }) {
  const links = affiliateLinksFromEnv(process.env);
  if (links.length === 0) return null;

  return (
    <section aria-label="Recommended tools" className={className}>
      <div className="mb-2 flex items-center gap-2">
        <h2 className="text-sm font-semibold text-rt-text">Recommended tools</h2>
        <span className="text-[11px] uppercase tracking-wide text-rt-muted">Affiliate</span>
      </div>
      <ul className="grid gap-3 sm:grid-cols-2">
        {links.map((l, i) => (
          <li key={`${l.url}-${i}`}>
            <Card className="p-4">
              <a
                href={l.url}
                target="_blank"
                rel="sponsored nofollow noopener noreferrer"
                className="block"
              >
                <span className="font-medium text-rt-text">{l.label}</span>
                {l.note ? <p className="mt-1 text-sm text-rt-muted">{l.note}</p> : null}
              </a>
            </Card>
          </li>
        ))}
      </ul>
      <p className="mt-3 text-xs text-rt-muted">
        Some links above are affiliate links — if you sign up we may earn a small commission at no
        extra cost to you, which helps keep ResearchTrics free.
      </p>
    </section>
  );
}
