import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { getCurrentUser } from '@/lib/current-user';
import { ShareKit } from '@/components/share-kit';

const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? 'http://localhost:3000';

export const metadata: Metadata = {
  title: 'Share your profile',
  robots: { index: false, follow: false },
};

export const dynamic = 'force-dynamic';

export default async function SharePage() {
  const user = await getCurrentUser();
  if (!user) redirect('/login');
  if (!user.researcher) redirect('/dashboard');

  const base = appUrl.replace(/\/$/, '');
  const profileUrl = `${base}/researchers/${user.researcher.slug}`;
  const badgeUrl = `${base}/api/v1/researchers/${user.researcher.slug}/badge.svg`;

  return (
    <div className="mx-auto max-w-2xl px-4 py-12">
      <h1 className="text-2xl font-semibold text-rt-text">Share your profile</h1>
      <p className="mt-2 text-sm text-rt-muted">
        The fastest way to climb in Google is inbound links. Every place your ResearchTrics profile is
        linked — your email signature, ORCID, university bio, personal site — tells search engines your
        profile matters. Use these ready-made snippets.
      </p>

      <div className="mt-8">
        <ShareKit profileUrl={profileUrl} badgeUrl={badgeUrl} displayName={user.researcher.displayName} />
      </div>
    </div>
  );
}
