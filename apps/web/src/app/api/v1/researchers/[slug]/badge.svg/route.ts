import { type NextRequest, NextResponse } from 'next/server';
import { prisma } from '@researchtrics/db';

export const runtime = 'nodejs';
export const revalidate = 86400; // the badge art is static; cache it for a day

/**
 * Embeddable SVG badge for a researcher profile. Users wrap it in a link to
 * their profile and paste it on personal sites, blogs, and university pages —
 * each one a real backlink that builds ResearchTrics' domain authority (the SEO
 * lever that actually moves Google ranking over time). Served for public
 * profiles only.
 */
export async function GET(_req: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const r = await prisma.researcher.findFirst({
    where: { slug, deletedAt: null, profileVisibility: 'public' },
    select: { id: true },
  });
  if (!r) return new NextResponse('Not found', { status: 404 });

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="260" height="44" role="img" aria-label="View my research profile on ResearchTrics">
  <rect width="260" height="44" rx="8" fill="#0b3a82"/>
  <circle cx="26" cy="22" r="9" fill="#c9a227"/>
  <text x="46" y="19" fill="#ffffff" font-family="Segoe UI, Helvetica, Arial, sans-serif" font-size="13" font-weight="700">ResearchTrics</text>
  <text x="46" y="34" fill="#cfe0ff" font-family="Segoe UI, Helvetica, Arial, sans-serif" font-size="11">View my research profile</text>
</svg>`;

  return new NextResponse(svg, {
    headers: {
      'content-type': 'image/svg+xml; charset=utf-8',
      'cache-control': 'public, max-age=86400, s-maxage=86400',
    },
  });
}
