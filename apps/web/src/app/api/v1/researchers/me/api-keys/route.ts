import { type NextRequest } from 'next/server';
import { z } from 'zod';
import { listApiKeys, createApiKey, unauthorized, validationError } from '@researchtrics/core';
import { ok, fail } from '@/lib/api';
import { getCurrentUser } from '@/lib/current-user';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const createSchema = z.object({ name: z.string().max(80).optional() });

/** List the current researcher's API keys (never returns the secret). */
export async function GET() {
  try {
    const user = await getCurrentUser();
    if (!user?.researcher) throw unauthorized();
    return ok(await listApiKeys(user.researcher.id));
  } catch (err) {
    return fail(err);
  }
}

/** Create a key — the raw secret is returned ONCE in the response. */
export async function POST(req: NextRequest) {
  try {
    const user = await getCurrentUser();
    if (!user?.researcher) throw unauthorized();
    const parsed = createSchema.safeParse(await req.json().catch(() => ({})));
    if (!parsed.success) throw validationError('Invalid request');
    const created = await createApiKey(user.researcher.id, parsed.data.name ?? 'API key');
    return ok(created, { status: 201 });
  } catch (err) {
    return fail(err);
  }
}
