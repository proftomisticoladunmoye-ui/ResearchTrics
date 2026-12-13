import { type NextRequest } from 'next/server';
import { revokeApiKey, unauthorized, notFound } from '@researchtrics/core';
import { ok, fail } from '@/lib/api';
import { getCurrentUser } from '@/lib/current-user';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Revoke one of the current researcher's API keys. */
export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await getCurrentUser();
    if (!user?.researcher) throw unauthorized();
    const { id } = await params;
    const revoked = await revokeApiKey(user.researcher.id, id);
    if (!revoked) throw notFound('API key not found');
    return ok({ revoked: true });
  } catch (err) {
    return fail(err);
  }
}
