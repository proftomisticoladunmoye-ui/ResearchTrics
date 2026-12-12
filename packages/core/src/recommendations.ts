import { prisma, type PrismaClient } from '@researchtrics/db';

export interface RecommendedPublication {
  title: string;
  slug: string;
  firstAuthor: string | null;
  year: number | null;
}

/**
 * "Recommended for you" — recent publications matched to a researcher's stated
 * interests, excluding their own work. Interest labels are free text, so we
 * match each against publication titles/abstracts (case-insensitive). Returns an
 * empty list when the researcher has no interests or nothing relevant is found,
 * so callers (e.g. the weekly digest) can simply omit the section.
 */
export async function recommendedPublications(
  researcherId: string,
  limit = 4,
  client: PrismaClient = prisma,
): Promise<RecommendedPublication[]> {
  const interests = await client.researchInterest.findMany({
    where: { researcherId },
    select: { label: true },
    take: 8,
  });
  const terms = interests
    .map((i) => i.label.trim())
    .filter((t) => t.length >= 3)
    .slice(0, 6);
  if (terms.length === 0) return [];

  const sinceYear = new Date().getUTCFullYear() - 6; // keep it recent + bound the scan

  const pubs = await client.publication.findMany({
    where: {
      deletedAt: null,
      // Not authored by this researcher.
      NOT: { authors: { some: { researcherId } } },
      // Focus on recent work (or undated records).
      OR: [{ publishedYear: { gte: sinceYear } }, { publishedYear: null }],
      // Match any interest term in the title or abstract.
      AND: {
        OR: terms.flatMap((t) => [
          { title: { contains: t, mode: 'insensitive' as const } },
          { abstract: { contains: t, mode: 'insensitive' as const } },
        ]),
      },
    },
    orderBy: [{ publishedYear: 'desc' }, { createdAt: 'desc' }],
    take: limit,
    select: {
      title: true,
      slug: true,
      publishedYear: true,
      authors: {
        orderBy: { authorOrder: 'asc' },
        take: 1,
        select: { rawName: true },
      },
    },
  });

  return pubs.map((p) => ({
    title: p.title,
    slug: p.slug,
    firstAuthor: p.authors[0]?.rawName ?? null,
    year: p.publishedYear,
  }));
}
