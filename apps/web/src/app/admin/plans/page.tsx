import { prisma } from '@researchtrics/db';
import Link from 'next/link';
import { Badge } from '@researchtrics/ui';
import { AdminPlanForm } from '@/components/admin-plan-form';

export const dynamic = 'force-dynamic';

function fmt(d: Date | null): string {
  return d ? d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '—';
}

export default async function AdminPlansPage() {
  const premium = await prisma.researcher.findMany({
    where: { deletedAt: null, plan: 'premium' },
    orderBy: [{ planUntil: 'asc' }, { displayName: 'asc' }],
    take: 200,
    select: {
      id: true,
      displayName: true,
      slug: true,
      planUntil: true,
      user: { select: { email: true } },
    },
  });
  const now = Date.now();

  return (
    <div>
      <h1 className="text-2xl font-semibold text-rt-text">Plans</h1>
      <p className="mt-2 max-w-2xl text-sm text-rt-muted">
        Grant or revoke <strong>Premium</strong> manually. Collect payment by any means (donation
        link, transfer, invoice), then flip the plan here — the same function a future payment
        webhook will call. Leave <em>Months</em> blank for open-ended access.
      </p>

      <AdminPlanForm />

      <h2 className="mt-10 text-lg font-semibold text-rt-text">
        Current Premium ({premium.length})
      </h2>
      {premium.length === 0 ? (
        <p className="mt-3 text-sm text-rt-muted">No Premium researchers yet.</p>
      ) : (
        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-rt-border text-left text-rt-muted">
                <th className="py-2 pr-4 font-medium">Name</th>
                <th className="py-2 pr-4 font-medium">Email</th>
                <th className="py-2 pr-4 font-medium">Expires</th>
                <th className="py-2 pr-4 font-medium">Status</th>
              </tr>
            </thead>
            <tbody>
              {premium.map((r) => {
                const expired = r.planUntil != null && r.planUntil.getTime() < now;
                return (
                  <tr key={r.id} className="border-b border-rt-border">
                    <td className="py-2 pr-4">
                      <Link href={`/researchers/${r.slug}`} className="text-rt-blue hover:underline">
                        {r.displayName}
                      </Link>
                    </td>
                    <td className="py-2 pr-4 text-rt-muted">{r.user?.email ?? '—'}</td>
                    <td className="py-2 pr-4 text-rt-muted">{r.planUntil ? fmt(r.planUntil) : 'Open-ended'}</td>
                    <td className="py-2 pr-4">
                      {expired ? (
                        <Badge variant="outline">Expired → Free</Badge>
                      ) : (
                        <Badge variant="gold">Active</Badge>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
