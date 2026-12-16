import Link from 'next/link';
import { prisma } from '@researchtrics/db';
import { MetricCard, Card, Button, Badge } from '@researchtrics/ui';
import { featuredListingsFromEnv, affiliateLinksFromEnv, newsletterSponsorFromEnv } from '@researchtrics/core';
import { DigestTriggerButton } from '@/components/digest-trigger-button';
import { EmailTestButton } from '@/components/email-test-button';

export const dynamic = 'force-dynamic';

export default async function AdminOverviewPage() {
  const [
    researchers,
    publications,
    institutions,
    ojsSources,
    registeredUsers,
    premiumUsers,
    apiKeysActive,
    subscribers,
    openOpportunities,
  ] = await Promise.all([
    prisma.researcher.count({ where: { deletedAt: null } }),
    prisma.publication.count({ where: { deletedAt: null } }),
    prisma.institution.count({ where: { deletedAt: null } }),
    prisma.ojsSource.count(),
    prisma.researcher.count({ where: { deletedAt: null, userId: { not: null } } }),
    prisma.researcher.count({ where: { deletedAt: null, plan: 'premium' } }),
    prisma.apiKey.count({ where: { revokedAt: null } }),
    prisma.subscriber.count({ where: { status: 'active' } }),
    prisma.opportunity.count({ where: { status: 'open' } }),
  ]);

  // Revenue-channel status (read straight from env) so the admin sees at a glance
  // what is switched on without hunting through Render.
  const channels = [
    { name: 'Donations', on: !!process.env.NEXT_PUBLIC_DONATE_URL?.trim(), detail: 'NEXT_PUBLIC_DONATE_URL (web)' },
    { name: 'Newsletter sponsor', on: !!newsletterSponsorFromEnv(), detail: 'NEWSLETTER_SPONSOR_* (worker)' },
    { name: 'Featured listings', on: featuredListingsFromEnv().length > 0, detail: `FEATURED_LISTINGS (web) · ${featuredListingsFromEnv().length} live` },
    { name: 'Affiliate tools', on: affiliateLinksFromEnv().length > 0, detail: `AFFILIATE_LINKS (web) · ${affiliateLinksFromEnv().length} live` },
  ];

  return (
    <div>
      <h1 className="text-2xl font-semibold text-rt-text">Overview</h1>
      <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <MetricCard label="Researchers" value={researchers} />
        <MetricCard label="Publications" value={publications} />
        <MetricCard label="Institutions" value={institutions} />
        <MetricCard label="OJS sources" value={ojsSources} emphasis="gold" />
      </div>

      <h2 className="mt-10 text-lg font-semibold text-rt-text">Business &amp; growth</h2>
      <div className="mt-3 grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <MetricCard label="Registered users" value={registeredUsers} />
        <MetricCard label="Premium" value={premiumUsers} emphasis="gold" />
        <MetricCard label="Active API keys" value={apiKeysActive} />
        <MetricCard label="Newsletter subs" value={subscribers} />
        <MetricCard label="Opportunities" value={openOpportunities} />
      </div>

      <Card className="mt-6 p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-semibold text-rt-text">Revenue channels</h2>
          <div className="flex flex-wrap gap-2">
            <Button asChild size="sm" variant="secondary"><Link href="/admin/plans">Manage plans</Link></Button>
            <Button asChild size="sm" variant="secondary"><Link href="/admin/email">Email dashboard</Link></Button>
          </div>
        </div>
        <ul className="mt-4 divide-y divide-rt-border">
          {channels.map((c) => (
            <li key={c.name} className="flex items-center justify-between gap-2 py-2">
              <div>
                <span className="text-sm font-medium text-rt-text">{c.name}</span>
                <span className="ml-2 font-mono text-xs text-rt-muted">{c.detail}</span>
              </div>
              {c.on ? <Badge variant="gold">Live</Badge> : <Badge variant="outline">Off</Badge>}
            </li>
          ))}
        </ul>
        <p className="mt-3 text-xs text-rt-muted">
          Premium, institutional CSV exports and the keyed API are always on; the four above switch on
          when their env vars are set.
        </p>
      </Card>

      <Card className="mt-8 p-6">
        <h2 className="text-base font-semibold text-rt-text">Engagement email digests</h2>
        <p className="mt-1 text-sm text-rt-muted">
          Send the weekly summary now — it reaches every verified, opted-in researcher with published
          work (quiet weeks include all-time standing), not only those active this week. Needs the
          worker&rsquo;s email transport configured (EMAIL_PROVIDER=resend).
        </p>
        <div className="mt-4 flex flex-wrap items-start gap-3">
          <DigestTriggerButton />
          <EmailTestButton />
        </div>
      </Card>

      <Card className="mt-6 p-6">
        <h2 className="text-base font-semibold text-rt-text">Research Bulletin</h2>
        <p className="mt-1 text-sm text-rt-muted">
          Publish scholarly bulletins (write or import from Word), mint DOIs, group into collections, and moderate discussion.
        </p>
        <div className="mt-4 flex flex-wrap gap-2">
          <Button asChild size="sm">
            <Link href="/admin/research-bulletin/new">+ New bulletin</Link>
          </Button>
          <Button asChild size="sm" variant="secondary">
            <Link href="/admin/research-bulletin">Manage bulletins</Link>
          </Button>
        </div>
      </Card>

      <Card className="mt-6 p-6">
        <h2 className="text-base font-semibold text-rt-text">Blog</h2>
        <p className="mt-1 text-sm text-rt-muted">Author and manage blog posts shown on the public site.</p>
        <div className="mt-4">
          <Button asChild size="sm">
            <Link href="/admin/blog">Manage blog</Link>
          </Button>
        </div>
      </Card>
    </div>
  );
}
