import type { Metadata } from 'next';
import Link from 'next/link';
import { unsubscribe } from '@researchtrics/core';
import { ContentPage } from '@/components/content-page';

export const metadata: Metadata = {
  title: 'Unsubscribe',
  robots: { index: false, follow: false },
};

export const dynamic = 'force-dynamic';

/**
 * One-click unsubscribe landing. The token comes from the footer of every
 * newsletter; processing it on load keeps it a single click (CAN-SPAM friendly).
 * Idempotent and unguessable, so a prefetch simply confirms the same result.
 */
export default async function UnsubscribePage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string }>;
}) {
  const { token } = await searchParams;
  const result = token ? await unsubscribe(token) : { ok: false as boolean, email: undefined as string | undefined };

  return (
    <ContentPage title={result.ok ? 'You’ve been unsubscribed' : 'Unsubscribe'}>
      {result.ok ? (
        <>
          <p>
            {result.email ? <strong>{result.email}</strong> : 'This address'} will no longer receive
            ResearchTrics emails. We&rsquo;re sorry to see you go.
          </p>
          <p>
            Changed your mind? You can re-subscribe any time from the footer, or{' '}
            <Link href="/register">create a free profile</Link> to manage your email preferences.
          </p>
        </>
      ) : (
        <p>
          We couldn&rsquo;t process that unsubscribe link — it may be invalid or already used. If you keep
          receiving emails you don&rsquo;t want, please <Link href="/contact">contact us</Link> and
          we&rsquo;ll remove you right away.
        </p>
      )}
    </ContentPage>
  );
}
