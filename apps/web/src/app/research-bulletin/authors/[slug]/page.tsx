import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getBulletinAuthorProfile, SERIES_NAME } from '@researchtrics/core';
import { Card, Badge } from '@researchtrics/ui';

const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? 'https://www.researchtrics.com';

export const revalidate = 300;

function num(n: number | null): string {
  return n == null ? '—' : String(n).padStart(3, '0');
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const profile = await getBulletinAuthorProfile(slug);
  if (!profile) return { title: 'Author', robots: { index: false, follow: false } };
  const url = `${appUrl}/research-bulletin/authors/${slug}`;
  const n = profile.bulletins.length;
  const withAff = profile.affiliation ? `${profile.name}, ${profile.affiliation}` : profile.name;
  const title = `${withAff} — ${SERIES_NAME} author`;
  const description =
    `${withAff} — author of ${n} research ${n === 1 ? 'bulletin' : 'bulletins'} in the ${SERIES_NAME}. ` +
    `Read their scholarly articles, DOIs and citations on ResearchTrics.`;
  return {
    title,
    description,
    alternates: { canonical: url },
    openGraph: { type: 'profile', title, description, url, siteName: 'ResearchTrics', images: [{ url: '/logo.png' }] },
    twitter: { card: 'summary', title, description, images: ['/logo.png'] },
  };
}

export default async function BulletinAuthorPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const profile = await getBulletinAuthorProfile(slug);
  if (!profile) notFound();

  const url = `${appUrl}/research-bulletin/authors/${slug}`;
  const n = profile.bulletins.length;
  // Newest bulletin's date doubles as the profile's dateModified (list is
  // ordered newest-first).
  const dateModified = profile.bulletins.find((b) => b.publicationDate)?.publicationDate ?? null;

  const person = {
    '@type': 'Person',
    name: profile.name,
    description:
      `Author of ${n} research ${n === 1 ? 'bulletin' : 'bulletins'} in the ${SERIES_NAME}` +
      `${profile.affiliation ? `, ${profile.affiliation}` : ''}.`,
    ...(profile.affiliation ? { affiliation: { '@type': 'Organization', name: profile.affiliation }, worksFor: { '@type': 'Organization', name: profile.affiliation } } : {}),
    ...(profile.orcid
      ? { identifier: `https://orcid.org/${profile.orcid}`, sameAs: [`https://orcid.org/${profile.orcid}`] }
      : {}),
    url,
    mainEntityOfPage: url,
  };

  // ProfilePage — Google's dedicated markup for a page about one person; matches
  // the main researcher profiles so bulletin authors get the same profile SEO.
  const profilePageJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'ProfilePage',
    ...(dateModified ? { dateModified: dateModified.toISOString() } : {}),
    mainEntity: person,
  };

  const breadcrumbJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Home', item: appUrl },
      { '@type': 'ListItem', position: 2, name: SERIES_NAME, item: `${appUrl}/research-bulletin` },
      { '@type': 'ListItem', position: 3, name: profile.name, item: url },
    ],
  };

  return (
    <div className="mx-auto max-w-3xl px-4 py-10">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(profilePageJsonLd) }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbJsonLd) }} />
      <nav className="mb-4 text-xs text-rt-muted" aria-label="Breadcrumb">
        <Link href="/research-bulletin" className="hover:underline">Research Bulletin</Link>
        <span className="mx-1">/</span>
        <span>Authors</span>
      </nav>

      <h1 className="text-2xl font-semibold text-rt-text">{profile.name}</h1>
      {profile.affiliation ? <p className="mt-1 text-sm text-rt-muted">{profile.affiliation}</p> : null}
      {profile.orcid ? (
        <p className="mt-1 text-sm">
          <a className="text-rt-blue hover:underline" href={`https://orcid.org/${profile.orcid}`} target="_blank" rel="noopener noreferrer">
            ORCID: {profile.orcid}
          </a>
        </p>
      ) : null}
      <p className="mt-2 text-sm text-rt-muted">
        {profile.bulletins.length} bulletin{profile.bulletins.length === 1 ? '' : 's'} in the {SERIES_NAME}
      </p>

      <ul className="mt-6 space-y-3">
        {profile.bulletins.map((b) => (
          <li key={b.slug}>
            <Link href={`/research-bulletin/${b.slug}`} className="block">
              <Card className="p-4 transition hover:border-rt-blue">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant="gold" className="font-mono text-xs">No. {num(b.number)}</Badge>
                  <span className="text-xs text-rt-muted">{b.category}</span>
                </div>
                <h2 className="mt-1 text-base font-semibold text-rt-text">{b.title}</h2>
                <p className="mt-1 line-clamp-2 text-sm text-rt-muted">{b.abstract}</p>
              </Card>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
