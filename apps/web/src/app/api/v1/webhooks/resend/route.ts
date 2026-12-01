import { createHmac, timingSafeEqual } from 'node:crypto';
import { type NextRequest, NextResponse } from 'next/server';
import { mapResendEvent, recordEmailEvent } from '@researchtrics/core';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/**
 * Resend webhook → email tracking (§41). Verifies the Svix signature so only
 * Resend can post events, then records delivered/opened/clicked/bounced/
 * complained (a bounce/complaint also suppresses the address in core). Set
 * RESEND_WEBHOOK_SECRET to the signing secret from the Resend dashboard.
 */
function verifySvix(secret: string, id: string, timestamp: string, body: string, header: string): boolean {
  try {
    const key = Buffer.from(secret.replace(/^whsec_/, ''), 'base64');
    const expected = createHmac('sha256', key).update(`${id}.${timestamp}.${body}`).digest('base64');
    const exp = Buffer.from(expected);
    // Header is space-separated "v1,<sig>" entries — match any.
    return header.split(' ').some((part) => {
      const sig = part.includes(',') ? part.split(',')[1] : part;
      const got = Buffer.from(sig ?? '');
      return got.length === exp.length && timingSafeEqual(got, exp);
    });
  } catch {
    return false;
  }
}

export async function POST(req: NextRequest): Promise<NextResponse> {
  const secret = process.env.RESEND_WEBHOOK_SECRET;
  const body = await req.text();

  // When a secret is configured, require a valid signature. (If unset, we accept
  // nothing — fail closed — so events can't be spoofed.)
  const id = req.headers.get('svix-id') ?? '';
  const ts = req.headers.get('svix-timestamp') ?? '';
  const sig = req.headers.get('svix-signature') ?? '';
  if (!secret || !verifySvix(secret, id, ts, body, sig)) {
    return new NextResponse('Unauthorized', { status: 401 });
  }

  let payload: { type?: string; data?: { email_id?: string; to?: string | string[] } };
  try {
    payload = JSON.parse(body);
  } catch {
    return new NextResponse('Bad request', { status: 400 });
  }

  const type = payload.type ? mapResendEvent(payload.type) : null;
  const to = Array.isArray(payload.data?.to) ? payload.data?.to[0] : payload.data?.to;
  if (type && to) {
    await recordEmailEvent({ email: to, type, messageId: payload.data?.email_id ?? null }).catch(() => {});
  }
  // Always 200 for a verified request so Resend doesn't retry a handled event.
  return new NextResponse(null, { status: 200 });
}
