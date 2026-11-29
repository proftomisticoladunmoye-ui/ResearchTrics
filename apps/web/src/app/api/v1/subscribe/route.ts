import { type NextRequest } from 'next/server';
import { subscribe } from '@researchtrics/core';
import { ok, fail } from '@/lib/api';
import { enforceRateLimit, clientIp } from '@/lib/rate-limit';
import { getCurrentUser } from '@/lib/current-user';

export const dynamic = 'force-dynamic';

/**
 * Public: opt an email in to the weekly ResearchTrics update (retention engine,
 * §41). No account required; single opt-in with a one-click unsubscribe token.
 * Rate-limited per IP. Links the subscription to the signed-in researcher when
 * there is one, so we can personalise later.
 */
export async function POST(req: NextRequest) {
  try {
    await enforceRateLimit('subscribe', `ip:${clientIp(req)}`);
    const body = (await req.json().catch(() => ({}))) as { email?: string; source?: string };
    const viewer = await getCurrentUser().catch(() => null);
    const result = await subscribe({
      email: body.email ?? '',
      source: body.source ?? 'footer',
      researcherId: viewer?.researcher?.id ?? null,
    });
    // A privacy-preserving, uniform response: never reveal whether an address was
    // already subscribed (prevents enumeration), just confirm success.
    if (!result.ok) {
      return ok({ subscribed: false, message: 'Please enter a valid email address.' });
    }
    return ok({ subscribed: true, message: 'You’re in — check your inbox for a welcome email.' });
  } catch (err) {
    return fail(err);
  }
}
