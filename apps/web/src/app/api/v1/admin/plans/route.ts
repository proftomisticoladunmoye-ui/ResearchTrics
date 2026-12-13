import { type NextRequest } from 'next/server';
import { z } from 'zod';
import { prisma } from '@researchtrics/db';
import { isAdmin, setResearcherPlan, unauthorized, validationError } from '@researchtrics/core';
import { ok, fail } from '@/lib/api';
import { getCurrentUser } from '@/lib/current-user';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const schema = z.object({
  /** Email, profile slug, or RTX id of the researcher. */
  query: z.string().min(1).max(200),
  plan: z.enum(['free', 'premium']),
  /** For premium: months of access from now. Omit for open-ended premium. */
  months: z.number().int().min(1).max(60).optional(),
});

/**
 * Admin: grant or revoke a researcher's Premium plan. This is the manual lever
 * for selling Premium today — collect payment by any means, then flip the plan
 * here. A future payment webhook (e.g. bachs.io) calls the same
 * setResearcherPlan(), so this stays the single source of truth.
 */
export async function POST(req: NextRequest) {
  try {
    const user = await getCurrentUser();
    if (!user || !isAdmin(user.actor)) throw unauthorized();

    const parsed = schema.safeParse(await req.json().catch(() => ({})));
    if (!parsed.success) throw validationError('Invalid plan request');
    const { query, plan, months } = parsed.data;

    const q = query.trim();
    const researcher = await prisma.researcher.findFirst({
      where: {
        deletedAt: null,
        OR: [
          { slug: q },
          { researchtricsId: q },
          { user: { is: { email: { equals: q, mode: 'insensitive' } } } },
        ],
      },
      select: { id: true, displayName: true, slug: true },
    });
    if (!researcher) throw validationError('No researcher found for that email, slug, or RTX id');

    let planUntil: Date | null = null;
    if (plan === 'premium' && months) {
      planUntil = new Date();
      planUntil.setUTCMonth(planUntil.getUTCMonth() + months);
    }
    await setResearcherPlan(researcher.id, plan, planUntil);

    return ok({
      researcher: { displayName: researcher.displayName, slug: researcher.slug },
      plan,
      planUntil,
    });
  } catch (err) {
    return fail(err);
  }
}
