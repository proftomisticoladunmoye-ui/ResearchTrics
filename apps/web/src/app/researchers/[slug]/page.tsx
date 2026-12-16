import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import {
  getResearcherBySlug,
  getResearcherAnalytics,
  listResearcherPublications,
  getFollowState,
  isAdmin,
} from '@researchtrics/core';
import {
  Avatar,
  Badge,
  Button,
  Card,
  MetricCard,
  VerificationBadge,
  OrcidBadge,
} from '@researchtrics/ui';
import { getCurrentUser } from '@/lib/current-user';
import { ReferButton } from '@/components/refer-button';
import { track } from '@/lib/track';
import { ConnectButton } from '@/components/connect-button';
import { FollowButton } from '@/components/follow-button';

const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? 'http://localhost:3000';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const r = await getResearcherBySlug(slug);
  if (!r || r.profileVisibility !== 'public') {
    return { title: 'Researcher', robots: { index: false } };
  }
  const aff = r.affiliations.find((a) => a.isPrimary) ?? r.affiliations[0];
  // A keyword-rich title like ResearchGate/Academia profiles: name, role and
  // affiliation — the strongest signal for name + institution searches.
  const titleBits = [r.academicRank, aff?.institution.name].filter(Boolean).join(', ');
  const title = titleBits ? `${r.displayName} — ${titleBits}` : r.displayName;
  // A substantive description even when the bio is empty, so the profile isn't
  // a thin page: role, affiliation, fields, and a clear "what you'll find".
  const interests = r.interests.slice(0, 4).map((i) => i.label).join(', ');
  const description = r.biography?.trim()
    ? r.biography.slice(0, 300)
    : r.aiSummary?.trim()
      ? r.aiSummary.slice(0, 300)
      : `${r.displayName}${titleBits ? ` — ${titleBits}` : ''}. ` +
        `${interests ? `Research in ${interests}. ` : ''}` +
        `View publications, citations and research profile on ResearchTrics.`;
  const ogImage = r.photoUrl ?? '/logo.png';
  return {
    title,
    description,
    alternates: { canonical: `${appUrl}/researchers/${r.slug}` },
    openGraph: {
      type: 'profile',
      title,
      description,
      url: `${appUrl}/researchers/${r.slug}`,
      siteName: 'ResearchTrics',
      images: [{ url: ogImage }],
    },
    twitter: { card: 'summary', title, description, images: [ogImage] },
  };
}

/** Map a scholarly identifier to its canonical public URL (for sameAs). */
function identifierUrl(scheme: string, value: string): string | null {
  switch (scheme) {
    case 'orcid': return `https://orcid.org/${value}`;
    case 'scopus': return `https://www.scopus.com/authid/detail.uri?authorId=${value}`;
    case 'wos': return `https://www.webofscience.com/wos/author/record/${value}`;
    case 'openalex': return `https://openalex.org/${value}`;
    case 'scholar_url': return /^https?:\/\//.test(value) ? value : null;
    default: return null;
  }
}

export default async function ResearcherProfilePage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const r = await getResearcherBySlug(slug);
  if (!r) notFound();

  // Visibility enforcement (Spec §36): non-public profiles are only visible to
  // the owner or an admin.
  const viewer = await getCurrentUser();
  const isOwner = viewer?.researcher?.id === r.id;
  const canView = r.profileVisibility === 'public' || isOwner || (viewer && isAdmin(viewer.actor));
  if (!canView) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-20 text-center">
        <h1 className="text-xl font-semibold text-rt-text">This profile is private</h1>
        <p className="mt-2 text-rt-muted">The researcher has restricted visibility of this profile.</p>
      </div>
    );
  }

  // Record a profile view (not for the owner; bots filtered inside track()). Run
  // it CONCURRENTLY with the data fetches rather than before them, so it never
  // adds latency to the page a visitor (or Googlebot) is waiting for.
  const viewPromise = isOwner
    ? Promise.resolve()
    : track('profile_view', 'researcher', r.id).catch(() => {});
  const [analytics, publications, followState] = await Promise.all([
    getResearcherAnalytics(r.id),
    listResearcherPublications(r.id, { take: 100 }),
    getFollowState(r.id, viewer?.researcher?.id ?? null),
  ]);
  await viewPromise;

  const orcid = r.orcidConnection?.orcid ?? r.identifiers.find((i) => i.scheme === 'orcid')?.value;
  const primaryAffiliation = r.affiliations.find((a) => a.isPrimary) ?? r.affiliations[0];
  const profileUrl = `${appUrl}/researchers/${r.slug}`;
  const host = new URL(appUrl).host.replace(/^www\./, '');
  const googleUrl = `https://www.google.com/search?q=${encodeURIComponent(`site:${host} ${r.displayName}`)}`;

  // Link the person entity out to every canonical scholarly identity we hold
  // (ORCID, Scopus, Web of Science, OpenAlex, Google Scholar, personal site) so
  // Google reconciles the profile with the known researcher across the web (§11).
  const sameAs = [
    ...new Set(
      [
        ...r.identifiers.map((i) => identifierUrl(i.scheme, i.value)),
        orcid ? `https://orcid.org/${orcid}` : null,
        r.website ?? null,
      ].filter((u): u is string => !!u),
    ),
  ];

  // The affiliation as a linked Organization — ROR + homepage as its sameAs, and
  // a link to its ResearchTrics page, so the institution entity is connected too.
  const inst = primaryAffiliation?.institution;
  const affiliationOrg = inst
    ? {
        '@type': 'Organization',
        name: inst.name,
        url: `${appUrl}/institutions/${inst.slug}`,
        ...((inst.rorId || inst.website)
          ? { sameAs: [inst.rorId ? `https://ror.org/${inst.rorId}` : null, inst.website].filter((u): u is string => !!u) }
          : {}),
      }
    : null;

  const person = {
    '@type': 'Person',
    name: r.displayName,
    ...(r.photoUrl ? { image: r.photoUrl } : {}),
    ...(r.academicRank ? { jobTitle: r.academicRank } : {}),
    ...(r.biography ? { description: r.biography } : r.aiSummary ? { description: r.aiSummary } : {}),
    identifier: orcid ? `https://orcid.org/${orcid}` : r.researchtricsId,
    ...(sameAs.length ? { sameAs } : {}),
    ...(r.interests.length ? { knowsAbout: r.interests.map((i) => i.label) } : {}),
    ...(affiliationOrg ? { affiliation: affiliationOrg, worksFor: affiliationOrg } : {}),
    url: profileUrl,
    mainEntityOfPage: profileUrl,
  };

  // ProfilePage is Google's dedicated markup for a page that is primarily about
  // one person — the standard for researcher/author profiles (ResearchGate,
  // Academia, Scholar-style). The Person is its mainEntity.
  const profilePageJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'ProfilePage',
    dateModified: r.updatedAt.toISOString(),
    mainEntity: person,
  };

  const breadcrumbJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Home', item: appUrl },
      { '@type': 'ListItem', position: 2, name: 'Researchers', item: `${appUrl}/researchers` },
      { '@type': 'ListItem', position: 3, name: r.displayName, item: `${appUrl}/researchers/${r.slug}` },
    ],
  };

  // The body of work as ScholarlyArticle items — this is what lets Google (and
  // Google Scholar) understand the researcher's output as individual, citable
  // works linked back to this profile, the way ResearchGate/Academia expose it.
  const authorRef = {
    '@type': 'Person',
    name: r.displayName,
    url: profileUrl,
    ...(orcid ? { sameAs: `https://orcid.org/${orcid}` } : {}),
  };
  const worksJsonLd = publications.length
    ? {
        '@context': 'https://schema.org',
        '@type': 'ItemList',
        name: `Publications by ${r.displayName}`,
        itemListElement: publications.slice(0, 50).map((p, i) => ({
          '@type': 'ListItem',
          position: i + 1,
          item: {
            '@type': 'ScholarlyArticle',
            name: p.title,
            url: `${appUrl}/publications/${p.slug}`,
            author: authorRef,
            ...(p.year ? { datePublished: String(p.year) } : {}),
            ...(p.venue ? { isPartOf: { '@type': 'Periodical', name: p.venue } } : {}),
            ...(p.doi ? { sameAs: `https://doi.org/${p.doi}` } : {}),
          },
        })),
      }
    : null;

  return (
    <div className="mx-auto max-w-5xl px-4 py-12">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(profilePageJsonLd) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbJsonLd) }}
      />
      {worksJsonLd ? (
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(worksJsonLd) }}
        />
      ) : null}

      {/* Unclaimed profile — discovered from public scholarly metadata (§4, §68) */}
      {!r.userId && ['discovered', 'unclaimed', 'claim_pending'].includes(r.profileStatus) ? (
        <div className="mb-6 rounded-lg border border-rt-gold bg-rt-gold-light/30 p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <Badge variant="gold">Unclaimed profile</Badge>
              <p className="mt-2 text-sm text-rt-text">
                This scholarly profile was discovered from public research metadata and has{' '}
                <strong>not yet been claimed</strong>. Is this your research profile?
              </p>
            </div>
            <div className="flex items-center gap-3">
              <Button asChild size="sm">
                <Link href={`/researchers/${r.slug}/claim`}>Claim this profile</Link>
              </Button>
              <Link
                href={`/researchers/${r.slug}/claim?not_me=1`}
                className="text-sm text-rt-muted hover:underline"
              >
                This isn&rsquo;t me
              </Link>
              {viewer ? <ReferButton researcherId={r.id} /> : null}
            </div>
          </div>
        </div>
      ) : null}

      {/* Header */}
      <div className="flex flex-col gap-5 sm:flex-row sm:items-center">
        <Avatar name={r.displayName} src={r.photoUrl ?? undefined} size="lg" />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-semibold text-rt-text">{r.displayName}</h1>
            <VerificationBadge level={r.verificationLevel} />
          </div>
          <p className="mt-1 text-rt-muted">
            {r.academicRank ? `${r.academicRank}` : 'Researcher'}
            {primaryAffiliation ? ` · ${primaryAffiliation.institution.name}` : ''}
            {r.country ? ` · ${r.country}` : ''}
          </p>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <Badge variant="gold" className="font-mono">
              {r.researchtricsId}
            </Badge>
            {orcid ? <OrcidBadge orcid={orcid} /> : null}
            {r.website ? (
              <a
                href={r.website}
                target="_blank"
                rel="noopener noreferrer nofollow"
                className="text-sm text-rt-blue hover:underline"
              >
                Website
              </a>
            ) : null}
            {viewer && !isOwner && viewer.researcher ? (
              <FollowButton researcherId={r.id} initialFollowing={followState.isFollowing} name={r.displayName} />
            ) : null}
            {viewer && !isOwner && viewer.researcher ? (
              <ConnectButton toResearcherId={r.id} />
            ) : null}
            <Link href={`/researchers/${r.slug}/followers`} className="text-sm text-rt-muted hover:text-rt-blue">
              <strong className="text-rt-text">{followState.followers.toLocaleString()}</strong>{' '}
              follower{followState.followers === 1 ? '' : 's'}
            </Link>
            <Link href={`/researchers/${r.slug}/following`} className="text-sm text-rt-muted hover:text-rt-blue">
              <strong className="text-rt-text">{followState.following.toLocaleString()}</strong> following
            </Link>
            <Link
              href={`/researchers/${r.slug}/network`}
              className="text-sm text-rt-blue hover:underline"
            >
              Research network →
            </Link>
          </div>
        </div>
      </div>

      {/* Owner toolbar — your tools, right on your profile. */}
      {isOwner ? (
        <div className="mt-6 flex flex-wrap gap-2 rounded-lg border border-rt-border bg-rt-blue-light/30 p-3">
          <Button asChild size="sm" variant="ghost">
            <Link href="/dashboard/profile">Edit profile</Link>
          </Button>
          <Button asChild size="sm" variant="ghost">
            <Link href="/dashboard/publications">Add publication</Link>
          </Button>
          <Button asChild size="sm" variant="ghost">
            <Link href="/dashboard/assistant">AI Assistant</Link>
          </Button>
          <Button asChild size="sm" variant="ghost">
            <Link href="/dashboard/analytics">Analytics</Link>
          </Button>
          <Button asChild size="sm" variant="ghost">
            <Link href="/dashboard/rvm">Visibility (RVM)</Link>
          </Button>
          <Button asChild size="sm" variant="ghost">
            <Link href="/dashboard/report">Impact report</Link>
          </Button>
        </div>
      ) : null}

      {/* Owner-only visibility proof — what we do for discoverability, and a way
          to verify it on Google directly. */}
      {isOwner ? (
        <Card className="mt-4 border-rt-blue/30 bg-rt-blue-light/20 p-5">
          <h2 className="text-base font-semibold text-rt-text">Your visibility</h2>
          <p className="mt-1 text-sm text-rt-muted">
            This profile is built for discovery — submitted to Google in our sitemap, marked up with
            schema.org structured data (your profile <em>and</em> each publication as a citable work),
            and linked to your ORCID / Scholar identities so search engines connect your work to you.
            New or updated pages can take a few weeks to appear in results.
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-4">
            <a
              href={googleUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="text-sm font-medium text-rt-blue hover:underline"
            >
              See your Google results →
            </a>
            <Link href="/dashboard/analytics" className="text-sm text-rt-blue hover:underline">
              Reader analytics →
            </Link>
            <Link href="/dashboard/rvm" className="text-sm text-rt-blue hover:underline">
              Visibility score →
            </Link>
            <Link href="/dashboard/share" className="text-sm font-medium text-rt-blue hover:underline">
              Share kit →
            </Link>
          </div>
        </Card>
      ) : null}

      {/* Research snapshot (Spec §8) — counts arrive with later phases. */}
      <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <MetricCard label="Publications" value={analytics.publicationCount} />
        <MetricCard label="Citations" value={analytics.citationTotal} hint="max across sources" />
        <MetricCard label="Profile views" value={analytics.profileViews} hint="bot-filtered" />
        <MetricCard label="Verification" value={`L${r.verificationLevel}`} emphasis="gold" />
      </div>

      <div className="mt-8 grid gap-8 lg:grid-cols-3">
        <div className="lg:col-span-2">
          {r.biography ? (
            <section>
              <h2 className="text-lg font-semibold text-rt-text">About</h2>
              <p className="mt-2 whitespace-pre-line text-rt-text">{r.biography}</p>
            </section>
          ) : r.aiSummary ? (
            <section>
              <div className="flex items-center gap-2">
                <h2 className="text-lg font-semibold text-rt-text">Overview</h2>
                <Badge variant="neutral">AI-generated</Badge>
              </div>
              <p className="mt-2 whitespace-pre-line text-rt-text">{r.aiSummary}</p>
              <p className="mt-1 text-xs text-rt-muted">
                An AI overview generated from this profile&rsquo;s verified records — an
                interpretation, not a verified statement.{isOwner ? ' Add a bio to replace it.' : ''}
              </p>
            </section>
          ) : null}

          {r.interests.length > 0 ? (
            <section className="mt-8">
              <h2 className="text-lg font-semibold text-rt-text">Research interests</h2>
              <ul className="mt-3 flex flex-wrap gap-2">
                {r.interests.map((i) => (
                  <li key={i.id}>
                    <Badge variant="neutral">{i.label}</Badge>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}

          {/* Publications — the heart of the profile (Spec §8, §11) */}
          <section className="mt-8">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-lg font-semibold text-rt-text">
                Publications{publications.length ? ` (${publications.length})` : ''}
              </h2>
              {isOwner ? (
                <Link href="/dashboard/publications" className="text-sm text-rt-blue hover:underline">
                  Add / manage →
                </Link>
              ) : null}
            </div>

            {publications.length === 0 ? (
              <p className="mt-3 text-sm text-rt-muted">
                {isOwner ? (
                  <>
                    No publications yet.{' '}
                    <Link href="/dashboard/publications" className="text-rt-blue hover:underline">
                      Import by DOI or add one
                    </Link>
                    .
                  </>
                ) : (
                  'No public publications recorded yet.'
                )}
              </p>
            ) : (
              <ul className="mt-4 divide-y divide-rt-border">
                {publications.map((p) => (
                  <li key={p.id} className="py-3">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <Link
                          href={`/publications/${p.slug}`}
                          className="font-medium text-rt-blue hover:underline"
                        >
                          {p.title}
                        </Link>
                        <p className="mt-0.5 text-sm text-rt-muted">
                          {p.venue ? `${p.venue}` : p.outputType.replace(/_/g, ' ')}
                          {p.year ? ` · ${p.year}` : ''}
                          {p.doi ? (
                            <>
                              {' · '}
                              <a
                                href={`https://doi.org/${p.doi}`}
                                target="_blank"
                                rel="noopener noreferrer nofollow"
                                className="hover:underline"
                              >
                                DOI
                              </a>
                            </>
                          ) : null}
                        </p>
                      </div>
                      {p.citationCount != null && p.citationCount > 0 ? (
                        <span className="shrink-0 text-xs text-rt-muted" title="Citations (max across sources)">
                          {p.citationCount} cite{p.citationCount === 1 ? '' : 's'}
                        </span>
                      ) : null}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>

        <aside className="space-y-6">
          {r.affiliations.length > 0 ? (
            <Card className="p-5">
              <h2 className="text-base font-semibold text-rt-text">Affiliations</h2>
              <ul className="mt-3 space-y-3">
                {r.affiliations.map((a) => (
                  <li key={a.id} className="text-sm">
                    <Link href={`/institutions/${a.institution.slug}`} className="font-medium text-rt-blue hover:underline">
                      {a.institution.name}
                    </Link>
                    <p className="text-rt-muted">
                      {a.department?.name ? `${a.department.name} · ` : ''}
                      {a.role}
                      {a.isPrimary ? ' · Primary' : ''}
                    </p>
                  </li>
                ))}
              </ul>
            </Card>
          ) : null}

          <Card className="p-5">
            <h2 className="text-base font-semibold text-rt-text">External identifiers</h2>
            {r.identifiers.length > 0 ? (
              <ul className="mt-3 space-y-1 text-sm">
                {r.identifiers.map((i) => (
                  <li key={i.id} className="font-mono text-rt-muted">
                    {i.scheme.toUpperCase()}: {i.value}
                    {i.verified ? ' ✓' : ''}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-2 text-sm text-rt-muted">None connected yet.</p>
            )}
          </Card>
        </aside>
      </div>
    </div>
  );
}
