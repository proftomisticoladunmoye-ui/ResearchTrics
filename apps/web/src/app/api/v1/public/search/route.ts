import { type NextRequest } from 'next/server';
import { PostgresSearchIndex, parseSearchParams } from '@researchtrics/search';
import { ok, fail } from '@/lib/api';
import { requireApiKey } from '@/lib/api-auth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const index = new PostgresSearchIndex();

/**
 * Public, API-key-metered search over the ResearchTrics graph (researchers,
 * publications, institutions, journals, …). Same engine as /discover.
 *   GET /api/v1/public/search?q=climate&type=researcher
 *   Authorization: Bearer rtk_live_…   (or x-api-key: rtk_live_…)
 */
export async function GET(req: NextRequest) {
  try {
    await requireApiKey(req);
    const query = parseSearchParams(new URL(req.url).searchParams);
    const result = await index.search(query);
    return ok(result);
  } catch (err) {
    return fail(err);
  }
}
