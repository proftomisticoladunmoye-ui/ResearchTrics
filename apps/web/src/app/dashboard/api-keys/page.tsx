import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getResearcherPlan, entitlementsFor } from '@researchtrics/core';
import { getCurrentUser } from '@/lib/current-user';
import { ApiKeysManager } from '@/components/api-keys-manager';

export const metadata: Metadata = {
  title: 'API keys',
  robots: { index: false, follow: false },
};

export const dynamic = 'force-dynamic';

export default async function ApiKeysPage() {
  const user = await getCurrentUser();
  if (!user) redirect('/login');
  if (!user.researcher) redirect('/dashboard');

  const { plan } = await getResearcherPlan(user.researcher.id);
  const limit = entitlementsFor(plan).apiMonthlyLimit;

  return (
    <div className="mx-auto max-w-3xl px-4 py-12">
      <h1 className="text-2xl font-semibold text-rt-text">API keys</h1>
      <p className="mt-2 text-sm text-rt-muted">
        Programmatic access to the ResearchTrics graph. Send your key as{' '}
        <code className="rounded bg-rt-blue-light px-1 py-0.5 text-xs">Authorization: Bearer &lt;key&gt;</code>{' '}
        (or <code className="rounded bg-rt-blue-light px-1 py-0.5 text-xs">x-api-key</code>). Your{' '}
        <strong className="text-rt-text">{plan === 'premium' ? 'Premium' : 'Free'}</strong> plan allows{' '}
        <strong className="text-rt-text">{limit.toLocaleString('en-GB')}</strong> calls / month per key.{' '}
        <Link href="/api" className="text-rt-blue hover:underline">See the API docs →</Link>
      </p>

      <div className="mt-8">
        <ApiKeysManager />
      </div>
    </div>
  );
}
