import type { Metadata } from 'next';
import Link from 'next/link';
import { affiliateLinksFromEnv } from '@researchtrics/core';
import { RecommendedTools } from '@/components/recommended-tools';

const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? 'http://localhost:3000';

export const metadata: Metadata = {
  title: 'Resources for researchers',
  description:
    'A short, curated list of tools researchers find useful — manuscript editing, reference management, academic writing, and more.',
  alternates: { canonical: `${appUrl}/resources` },
};

// Read AFFILIATE_LINKS at request time so the curated list can change without a
// rebuild.
export const dynamic = 'force-dynamic';

export default function ResourcesPage() {
  const hasLinks = affiliateLinksFromEnv(process.env).length > 0;
  return (
    <div className="mx-auto max-w-4xl px-4 py-12">
      <h1 className="text-3xl font-semibold text-rt-text">Resources for researchers</h1>
      <p className="mt-2 max-w-2xl text-rt-muted">
        A short, hand-picked list of tools researchers tell us they find useful — manuscript editing,
        reference management, academic writing and more.
      </p>

      {hasLinks ? (
        <RecommendedTools className="mt-8" />
      ) : (
        <p className="mt-6 text-sm text-rt-muted">
          We&rsquo;re curating recommendations. Is there a tool you&rsquo;d like us to feature?{' '}
          <Link href="/contact" className="text-rt-blue hover:underline">Tell us</Link>.
        </p>
      )}
    </div>
  );
}
