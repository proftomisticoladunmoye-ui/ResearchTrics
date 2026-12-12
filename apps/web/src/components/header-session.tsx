'use client';

import Link from 'next/link';
import { Button, Badge } from '@researchtrics/ui';
import { LogoutButton } from './logout-button';
import { AddNewMenu } from './add-new-menu';
import { AccountMenu } from './account-menu';
import { useSession } from './session-provider';

/**
 * Auth-dependent right side of the header, rendered client-side from the session
 * context. Keeping this off the server is what lets the layout (and every public
 * page) stay statically cacheable. Signed-out — the crawler/visitor case — is
 * the default and shows instantly.
 */
export function HeaderSession() {
  const { session, loading } = useSession();

  // Reserve space while the session resolves, so the header doesn't jump.
  if (loading) return <div aria-hidden className="h-9 w-24" />;

  if (!session.signedIn) {
    return (
      <>
        <Button asChild variant="ghost" size="sm">
          <Link href="/login">Sign in</Link>
        </Button>
        <Button asChild size="sm">
          <Link href="/register">Create profile</Link>
        </Button>
      </>
    );
  }

  const r = session.researcher;
  if (!r) {
    return (
      <>
        <Link href="/dashboard" className="text-sm font-medium text-rt-blue hover:underline">
          Dashboard
        </Link>
        <LogoutButton />
      </>
    );
  }

  const unread = session.unreadCount;
  return (
    <>
      <AddNewMenu />
      <Link
        href="/notifications"
        aria-label={`Notifications${unread > 0 ? ` (${unread} unread)` : ''}`}
        className="relative hidden text-rt-muted hover:text-rt-blue sm:inline-flex"
      >
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9" />
          <path d="M13.7 21a2 2 0 0 1-3.4 0" />
        </svg>
        {unread > 0 ? (
          <span className="absolute -right-2 -top-2">
            <Badge variant="error">{unread > 9 ? '9+' : unread}</Badge>
          </span>
        ) : null}
      </Link>
      <AccountMenu
        displayName={r.displayName}
        slug={r.slug}
        researchtricsId={r.researchtricsId}
        photoUrl={r.photoUrl}
        email={session.email ?? ''}
      />
    </>
  );
}
