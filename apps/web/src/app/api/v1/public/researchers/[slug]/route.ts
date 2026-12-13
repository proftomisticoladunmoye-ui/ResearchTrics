import { type NextRequest } from 'next/server';
import { getResearcherBySlug, notFound } from '@researchtrics/core';
import { ok, fail } from '@/lib/api';
import { requireApiKey } from '@/lib/api-auth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Public, API-key-metered researcher lookup (same public profile data as
 * /researchers/[slug]).
 *   GET /api/v1/public/researchers/jane-doe
 *   Authorization: Bearer rtk_live_…
 */
export async function GET(req: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  try {
    await requireApiKey(req);
    const { slug } = await params;
    const researcher = await getResearcherBySlug(slug);
    if (!researcher) throw notFound('Researcher not found');
    return ok(researcher);
  } catch (err) {
    return fail(err);
  }
}
