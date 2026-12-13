import { type NextRequest } from 'next/server';
import {
  canManageInstitution,
  getInstitutionOverview,
  listInstitutionMembers,
  institutionReportCsv,
  unauthorized,
} from '@researchtrics/core';
import { fail } from '@/lib/api';
import { getCurrentUser } from '@/lib/current-user';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? 'https://www.researchtrics.com';

/**
 * Tenant-guarded CSV export of an institution's researchers + aggregate summary
 * — a paid B2B deliverable for research offices (reporting, rankings, grant
 * offices). Only an admin of THIS institution may download it.
 */
export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const user = await getCurrentUser();
    if (!user || !canManageInstitution(user.actor, id)) throw unauthorized();

    const [overview, members] = await Promise.all([
      getInstitutionOverview(id),
      listInstitutionMembers(id),
    ]);
    const csv = institutionReportCsv({ overview, members, appUrl });
    const filename = `researchtrics-${overview.institution.slug}-${new Date().toISOString().slice(0, 10)}.csv`;

    return new Response(csv, {
      status: 200,
      headers: {
        'content-type': 'text/csv; charset=utf-8',
        'content-disposition': `attachment; filename="${filename}"`,
        'cache-control': 'no-store',
      },
    });
  } catch (err) {
    return fail(err);
  }
}
