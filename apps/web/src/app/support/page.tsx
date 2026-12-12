import type { Metadata } from 'next';
import Link from 'next/link';
import { Card, Button, Badge } from '@researchtrics/ui';

const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? 'http://localhost:3000';
/**
 * Optional outbound donation link (e.g. Ko-fi, Buy Me a Coffee, PayPal.me,
 * Paystack, Open Collective). Set NEXT_PUBLIC_DONATE_URL to show the Donate
 * card; leave it unset and the card is simply hidden (no broken links).
 */
const donateUrl = process.env.NEXT_PUBLIC_DONATE_URL;

export const metadata: Metadata = {
  title: 'Support ResearchTrics',
  description:
    'ResearchTrics is independent, mission-driven scholarly infrastructure. Donate, go Premium, or partner with us to keep research visibility free for everyone.',
  alternates: { canonical: `${appUrl}/support` },
};

export default function SupportPage() {
  return (
    <div className="mx-auto max-w-4xl px-4 py-12">
      <h1 className="text-3xl font-semibold text-rt-text">Support ResearchTrics</h1>
      <p className="mt-2 max-w-2xl text-rt-muted">
        ResearchTrics is independent scholarly infrastructure from{' '}
        <Link href="/about" className="text-rt-blue hover:underline">Psychtrix Initiative Limited</Link>.
        Public profiles, discovery, free DOIs and indexing are — and will stay — free for researchers
        everywhere. Hosting, DOI registration and email still cost money, so if ResearchTrics is useful
        to you, here are a few ways to help keep it running and growing.
      </p>

      <div className="mt-8 grid gap-6 sm:grid-cols-2">
        {donateUrl ? (
          <Card className="border-rt-gold p-6">
            <div className="flex items-center gap-2">
              <h2 className="text-lg font-semibold text-rt-text">Make a donation</h2>
              <Badge variant="gold">Every bit helps</Badge>
            </div>
            <p className="mt-2 text-sm text-rt-muted">
              Chip in any amount — one-off or monthly. Even a few dollars covers DOIs and hosting for
              dozens of researchers and keeps the platform free and ad-light.
            </p>
            <Button asChild size="sm" className="mt-6">
              <a href={donateUrl} target="_blank" rel="noopener noreferrer">
                Donate
              </a>
            </Button>
          </Card>
        ) : null}

        <Card className="p-6">
          <h2 className="text-lg font-semibold text-rt-text">Go Premium</h2>
          <p className="mt-2 text-sm text-rt-muted">
            For a few dollars a month, Premium adds more AI, web-browsing drafts with cited sources,
            deep analytics and downloadable impact reports — and directly funds the free tier.
          </p>
          <Button asChild variant="secondary" size="sm" className="mt-6">
            <Link href="/pricing">See plans</Link>
          </Button>
        </Card>

        <Card className="p-6">
          <h2 className="text-lg font-semibold text-rt-text">Partner or sponsor</h2>
          <p className="mt-2 text-sm text-rt-muted">
            Universities, journals, publishers and funders: feature your calls for papers, promote
            an opportunity, or sponsor our weekly digest that reaches thousands of researchers.
            Tasteful, clearly labelled, and relevant to the community.
          </p>
          <Button asChild variant="secondary" size="sm" className="mt-6">
            <Link href="/contact">Talk to us</Link>
          </Button>
        </Card>

        <Card className="p-6">
          <h2 className="text-lg font-semibold text-rt-text">Spread the word</h2>
          <p className="mt-2 text-sm text-rt-muted">
            The simplest support is free: claim and share your profile, add a ResearchTrics link to
            your email signature, and tell a colleague who deserves to be more visible.
          </p>
          <Button asChild variant="secondary" size="sm" className="mt-6">
            <Link href="/discover">Explore ResearchTrics</Link>
          </Button>
        </Card>
      </div>

      <p className="mt-8 text-sm text-rt-muted">
        Questions about supporting ResearchTrics, sponsorship or institutional plans?{' '}
        <Link href="/contact" className="text-rt-blue hover:underline">Get in touch</Link>.
      </p>
    </div>
  );
}
