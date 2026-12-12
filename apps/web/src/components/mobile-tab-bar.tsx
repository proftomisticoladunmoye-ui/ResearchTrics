'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';
import { useSession } from './session-provider';

/**
 * Bottom tab bar for mobile only (hidden from `md` up — tablet/laptop use the
 * header nav). Fixed to the viewport bottom, like a native app.
 */
const TABS: Array<{ href: string; label: string; icon: ReactNode; match: (p: string) => boolean }> = [
  {
    href: '/publications',
    label: 'Home',
    match: (p) => p === '/' || p.startsWith('/publications'),
    icon: (
      <path d="M3 10.5 12 3l9 7.5M5 9.5V21h5v-6h4v6h5V9.5" />
    ),
  },
  {
    href: '/discover',
    label: 'Discover',
    match: (p) => p.startsWith('/discover') || p.startsWith('/researchers'),
    icon: (
      <>
        <circle cx="11" cy="11" r="7" />
        <path d="m20 20-3.5-3.5" />
      </>
    ),
  },
  {
    href: '/opportunities',
    label: 'Opportunities',
    match: (p) => p.startsWith('/opportunities'),
    icon: (
      <>
        <rect x="3" y="7" width="18" height="13" rx="2" />
        <path d="M8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
      </>
    ),
  },
  {
    href: '/notifications',
    label: 'Alerts',
    match: (p) => p.startsWith('/notifications'),
    icon: (
      <>
        <path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9" />
        <path d="M13.7 21a2 2 0 0 1-3.4 0" />
      </>
    ),
  },
  {
    href: '/dashboard',
    label: 'Profile',
    match: (p) => p.startsWith('/dashboard'),
    icon: (
      <>
        <circle cx="12" cy="8" r="4" />
        <path d="M4 21c0-4 4-6 8-6s8 2 8 6" />
      </>
    ),
  },
];

export function MobileTabBar() {
  const pathname = usePathname() ?? '/';
  const { session } = useSession();
  const unreadCount = session.unreadCount;
  return (
    <nav
      aria-label="Primary mobile"
      className="fixed inset-x-0 bottom-0 z-40 border-t border-rt-border bg-rt-white/95 backdrop-blur md:hidden"
    >
      <ul className="mx-auto flex max-w-lg items-stretch justify-around">
        {TABS.map((t) => {
          const active = t.match(pathname);
          const badge = t.href === '/notifications' && unreadCount > 0 ? unreadCount : 0;
          return (
            <li key={t.href} className="flex-1">
              <Link
                href={t.href}
                aria-current={active ? 'page' : undefined}
                aria-label={badge > 0 ? `${t.label} (${badge} unread)` : t.label}
                className={`flex flex-col items-center gap-1 py-2 text-[11px] ${
                  active ? 'text-rt-blue' : 'text-rt-muted'
                }`}
              >
                <span className="relative">
                  <svg
                    width="22"
                    height="22"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.8"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden
                  >
                    {t.icon}
                  </svg>
                  {badge > 0 ? (
                    <span
                      className="absolute -right-2.5 -top-1.5 min-w-[16px] rounded-full bg-rt-error px-1 text-center text-[10px] font-semibold leading-4 text-rt-white"
                      aria-hidden
                    >
                      {badge > 9 ? '9+' : badge}
                    </span>
                  ) : null}
                </span>
                {t.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
