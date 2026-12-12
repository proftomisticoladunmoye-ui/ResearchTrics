import type { Metadata } from 'next';
import './globals.css';
import { SiteHeader } from '@/components/site-header';
import { SiteFooter } from '@/components/site-footer';
import { MobileTabBar } from '@/components/mobile-tab-bar';
import { SessionProvider } from '@/components/session-provider';
import { InstallPrompt } from '@/components/install-prompt';

const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? 'http://localhost:3000';

export const metadata: Metadata = {
  metadataBase: new URL(appUrl),
  title: {
    default: 'ResearchTrics — Make Research Visible',
    template: '%s · ResearchTrics',
  },
  description:
    'ResearchTrics is a global research visibility platform: researcher identity, scholarly outputs, discovery, collaboration, and the Research Visibility Metric (RVM).',
  applicationName: 'ResearchTrics',
  openGraph: {
    type: 'website',
    siteName: 'ResearchTrics',
    title: 'ResearchTrics — Make Research Visible',
    description: 'Make Research Visible. Discoverable. Connected. Measurable.',
    url: appUrl,
    images: [{ url: '/logo.png', width: 512, height: 512, alt: 'ResearchTrics' }],
  },
  twitter: {
    card: 'summary',
    title: 'ResearchTrics — Make Research Visible',
    description: 'Make Research Visible. Discoverable. Connected. Measurable.',
    images: ['/logo.png'],
  },
  robots: { index: true, follow: true },
};

// No cookie/session reads here — auth is resolved client-side via SessionProvider
// so this layout (and every public page under it) renders statically / ISR and
// is cacheable, instead of per-request SSR.
export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="font-sans antialiased pb-16 md:pb-0">
        <a
          href="#main"
          className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded focus:bg-rt-blue focus:px-3 focus:py-2 focus:text-rt-white"
        >
          Skip to content
        </a>
        <SessionProvider>
          <SiteHeader />
          <main id="main">{children}</main>
          <SiteFooter />
          <MobileTabBar />
          <InstallPrompt />
        </SessionProvider>
      </body>
    </html>
  );
}
