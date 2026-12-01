import { type NextRequest, NextResponse } from 'next/server';
import { unsubscribe } from '@researchtrics/core';

export const dynamic = 'force-dynamic';

/**
 * RFC 8058 one-click unsubscribe target. Mail clients POST here (no body) when a
 * recipient hits the native "unsubscribe" button; the token identifies the
 * subscriber. Always 200 so the client shows success; idempotent.
 */
export async function POST(req: NextRequest): Promise<NextResponse> {
  const token = req.nextUrl.searchParams.get('token') ?? '';
  await unsubscribe(token).catch(() => ({ ok: false }));
  return new NextResponse(null, { status: 200 });
}

// Some clients issue a GET to the same URL — honour it too.
export async function GET(req: NextRequest): Promise<NextResponse> {
  const token = req.nextUrl.searchParams.get('token') ?? '';
  await unsubscribe(token).catch(() => ({ ok: false }));
  return new NextResponse('You have been unsubscribed.', {
    status: 200,
    headers: { 'content-type': 'text/plain; charset=utf-8' },
  });
}
