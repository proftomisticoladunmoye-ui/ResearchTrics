'use client';

import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';

/**
 * Client-side session context. Fetches the current session once from
 * /api/v1/researchers/me so the header and mobile bar can show auth state
 * WITHOUT the layout reading cookies on the server — which is what let every
 * public page become statically/ISR cacheable instead of per-request SSR.
 */
export interface SessionResearcher {
  displayName: string;
  slug: string;
  researchtricsId: string;
  photoUrl: string | null;
}
export interface Session {
  signedIn: boolean;
  email?: string;
  unreadCount: number;
  researcher: SessionResearcher | null;
}

const EMPTY: Session = { signedIn: false, unreadCount: 0, researcher: null };

interface Ctx {
  session: Session;
  loading: boolean;
}
const SessionContext = createContext<Ctx>({ session: EMPTY, loading: true });

export function useSession(): Ctx {
  return useContext(SessionContext);
}

export function SessionProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session>(EMPTY);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    fetch('/api/v1/researchers/me', { credentials: 'include' })
      .then((r) => (r.ok ? r.json() : null))
      .then((body) => {
        if (!active) return;
        const d = body?.data as Session | undefined;
        if (d) setSession({ signedIn: !!d.signedIn, email: d.email, unreadCount: d.unreadCount ?? 0, researcher: d.researcher ?? null });
      })
      .catch(() => {})
      .finally(() => active && setLoading(false));
    return () => {
      active = false;
    };
  }, []);

  return <SessionContext.Provider value={{ session, loading }}>{children}</SessionContext.Provider>;
}
