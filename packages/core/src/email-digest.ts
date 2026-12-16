import { prisma, type PrismaClient } from '@researchtrics/db';
import { getEmailProvider, type EmailMessage } from './email';
import { isEmailSuppressed } from './email-events';
import { recommendedPublications, type RecommendedPublication } from './recommendations';
import { getResearcherAnalytics } from './analytics';
import { logger } from './logger';

/**
 * Weekly engagement digest (§41): a batched email of how a researcher's work was
 * engaged with — "read 12× incl. from Nigeria and Germany." Only sent to
 * registered, email-VERIFIED users (never to discovered/unclaimed profiles).
 *
 * It goes out WEEKLY to every opted-in researcher who has published work — not
 * only in weeks with activity. On a quiet week it still carries value: all-time
 * standing (most-read work, total citations, profile views) plus recommendations
 * and matched opportunities. Country-level only; no reader identities.
 */

export interface EngagementDigest {
  researcherId: string;
  displayName: string;
  slug: string;
  email: string;
  sinceDays: number;
  total: number;
  reads: number;
  downloads: number;
  recommends: number;
  citations: number;
  profileViews: number;
  countries: string[];
  topPublications: Array<{ title: string; slug: string; count: number }>;
  opportunities: Array<{ title: string; slug: string; type: string }>;
  recommendations: RecommendedPublication[];
  /** All-time standing, so quiet weeks still give the researcher something. */
  standing: {
    publications: number;
    citations: number;
    profileViews: number;
    topRead: Array<{ title: string; slug: string; views: number }>;
  };
}

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

/** Aggregate a researcher's recent notifications into a digest, or null if none. */
export async function buildEngagementDigest(
  researcherId: string,
  sinceDays = 7,
  client: PrismaClient = prisma,
): Promise<EngagementDigest | null> {
  const researcher = await client.researcher.findUnique({
    where: { id: researcherId },
    select: { displayName: true, slug: true, emailDigest: true, user: { select: { email: true, emailVerified: true } } },
  });
  if (!researcher?.user?.emailVerified) return null; // only verified, registered users
  if (!researcher.emailDigest) return null; // opted out of the activity digest

  const since = new Date(Date.now() - sinceDays * 86_400_000);
  const [notifs, profileViews, recommendations, analytics] = await Promise.all([
    client.notification.findMany({
      where: { recipientId: researcherId, createdAt: { gte: since } },
      include: {
        publication: { select: { title: true, slug: true } },
        opportunity: { select: { title: true, slug: true, type: true } },
      },
    }),
    // Profile visits live in analytics, not notifications — count real (non-bot)
    // views of this researcher's profile in the window.
    client.analyticsEvent.count({
      where: { entityType: 'researcher', entityId: researcherId, eventType: 'profile_view', isBot: false, occurredAt: { gte: since } },
    }),
    // "Recommended for you" — matched to the researcher's interests (may be empty).
    recommendedPublications(researcherId, 4, client),
    // All-time standing (10-year window ≈ all-time) for the quiet-week summary.
    getResearcherAnalytics(researcherId, 3650, client),
  ]);
  const standing = {
    publications: analytics.publicationCount,
    citations: analytics.citationTotal,
    profileViews: analytics.profileViews,
    topRead: analytics.topPublications.slice(0, 3),
  };
  // Send whenever there's activity this week OR the researcher has published work
  // to report on. Skip only the truly-empty case (a new user with no publications
  // and nothing happening) so we never email a blank summary.
  if (notifs.length === 0 && profileViews === 0 && standing.publications === 0) return null;

  const count = (t: string) => notifs.filter((n) => n.type === t).length;
  const countries = Array.from(
    new Set(notifs.map((n) => n.country).filter((c): c is string => !!c)),
  ).slice(0, 6);

  const pubMap = new Map<string, { title: string; slug: string; count: number }>();
  for (const n of notifs) {
    if (!n.publication) continue;
    const e = pubMap.get(n.publication.slug) ?? { title: n.publication.title, slug: n.publication.slug, count: 0 };
    e.count += 1;
    pubMap.set(n.publication.slug, e);
  }

  const oppMap = new Map<string, { title: string; slug: string; type: string }>();
  for (const n of notifs) {
    if (n.type !== 'opportunity_match' || !n.opportunity) continue;
    oppMap.set(n.opportunity.slug, {
      title: n.opportunity.title,
      slug: n.opportunity.slug,
      type: n.opportunity.type,
    });
  }

  return {
    researcherId,
    displayName: researcher.displayName,
    slug: researcher.slug,
    email: researcher.user.email,
    standing,
    sinceDays,
    total: notifs.length,
    reads: count('publication_read'),
    downloads: count('publication_download'),
    recommends: count('publication_recommend'),
    citations: count('citation'),
    profileViews,
    countries,
    topPublications: [...pubMap.values()].sort((a, b) => b.count - a.count).slice(0, 5),
    opportunities: [...oppMap.values()].slice(0, 5),
    recommendations,
  };
}

export function engagementDigestTemplate(d: EngagementDigest, appUrl: string): Omit<EmailMessage, 'to'> {
  const engagement = d.reads + d.downloads + d.recommends;
  const plural = (n: number, s: string) => `${n} ${s}${n === 1 ? '' : 's'}`;
  const parts: string[] = [];
  if (d.reads) parts.push(plural(d.reads, 'read'));
  if (d.downloads) parts.push(plural(d.downloads, 'download'));
  if (d.recommends) parts.push(plural(d.recommends, 'recommendation'));
  if (d.profileViews) parts.push(plural(d.profileViews, 'profile view'));
  if (d.citations) parts.push(plural(d.citations, 'new citation'));
  const summary = parts.join(', ') || `${engagement} interactions`;
  const where = d.countries.length ? ` including from ${d.countries.join(', ')}` : '';
  const activity = engagement + d.profileViews + d.citations;

  // Subject leads with whichever signal is strongest this week.
  const oppCount = d.opportunities.length;
  const subject =
    d.citations > 0
      ? `You were cited ${plural(d.citations, 'time')} this week`
      : engagement > 0
        ? `Your research reached ${plural(engagement, 'reader')} this week`
        : d.profileViews > 0
          ? `${plural(d.profileViews, 'researcher')} viewed your profile this week`
          : oppCount > 0
            ? `${oppCount} new ${oppCount === 1 ? 'opportunity' : 'opportunities'} match your work`
            : 'Your weekly research visibility summary';

  const oppLabel = (t: string) => t.replace(/_/g, ' ');
  const pubText = d.topPublications.map((p) => `• ${p.title} — ${p.count}`).join('\n');
  const oppText = d.opportunities.map((o) => `• ${o.title} (${oppLabel(o.type)})`).join('\n');
  const recLine = (r: { title: string; firstAuthor: string | null; year: number | null }) =>
    `${r.title}${r.firstAuthor ? ` — ${r.firstAuthor}` : ''}${r.year ? ` (${r.year})` : ''}`;
  const recText = d.recommendations.map((r) => `• ${recLine(r)}`).join('\n');

  const standingList = d.standing.topRead.length
    ? `Your most-read work:\n${d.standing.topRead
        .map((p) => `• ${p.title} — ${plural(p.views, 'read')}`)
        .join('\n')}\n\n`
    : '';
  const quietText =
    `No new reads, citations or profile views in the last ${d.sinceDays} days — here's where your work stands:\n` +
    `• ${plural(d.standing.publications, 'publication')}\n` +
    `• ${plural(d.standing.citations, 'citation')} total\n` +
    `• ${plural(d.standing.profileViews, 'profile view')} all time\n\n` +
    standingList +
    `Tip: share your profile to reach more readers — ${appUrl}/researchers/${d.slug}\n\n`;
  const engagementBlock =
    activity > 0
      ? `In the last ${d.sinceDays} days your work saw ${summary}${where}.\n\n${pubText ? `${pubText}\n\n` : ''}`
      : quietText;
  const oppBlock = d.opportunities.length
    ? `New opportunities matched to your interests:\n${oppText}\n\nBrowse all: ${appUrl}/opportunities\n\n`
    : '';
  const recBlock = d.recommendations.length
    ? `Recommended reading, matched to your interests:\n${recText}\n\nDiscover more: ${appUrl}/discover\n\n`
    : '';
  const text =
    `Hi ${d.displayName},\n\n` +
    engagementBlock +
    oppBlock +
    recBlock +
    `See details: ${appUrl}/notifications\n\n` +
    `— ResearchTrics\nManage emails: ${appUrl}/dashboard/profile`;

  const pubHtml = d.topPublications.map((p) => `<li>${escapeHtml(p.title)} — ${p.count}</li>`).join('');
  const oppHtml = d.opportunities
    .map((o) => `<li>${escapeHtml(o.title)} <span style="color:#888">(${escapeHtml(oppLabel(o.type))})</span></li>`)
    .join('');
  const standingHtmlList = d.standing.topRead.length
    ? `<p><strong>Your most-read work:</strong></p><ul>${d.standing.topRead
        .map((p) => `<li>${escapeHtml(p.title)} — ${plural(p.views, 'read')}</li>`)
        .join('')}</ul>`
    : '';
  const quietHtml =
    `<p>No new reads, citations or profile views in the last ${d.sinceDays} days — here's where your work stands:</p>` +
    `<ul><li>${plural(d.standing.publications, 'publication')}</li>` +
    `<li>${plural(d.standing.citations, 'citation')} total</li>` +
    `<li>${plural(d.standing.profileViews, 'profile view')} all time</li></ul>` +
    standingHtmlList +
    `<p><a href="${appUrl}/researchers/${escapeHtml(d.slug)}">Share your profile</a> to reach more readers.</p>`;
  const engagementHtml =
    activity > 0
      ? `<p>In the last ${d.sinceDays} days your work saw <strong>${escapeHtml(summary)}</strong>${escapeHtml(where)}.</p>` +
        (pubHtml ? `<ul>${pubHtml}</ul>` : '')
      : quietHtml;
  const oppHtmlBlock = d.opportunities.length
    ? `<p><strong>New opportunities</strong> matched to your interests:</p><ul>${oppHtml}</ul>` +
      `<p><a href="${appUrl}/opportunities">Browse all opportunities</a></p>`
    : '';
  const recHtml = d.recommendations
    .map(
      (r) =>
        `<li><a href="${appUrl}/publications/${escapeHtml(r.slug)}">${escapeHtml(r.title)}</a>` +
        `${r.firstAuthor ? ` <span style="color:#888">— ${escapeHtml(r.firstAuthor)}</span>` : ''}` +
        `${r.year ? ` <span style="color:#888">(${r.year})</span>` : ''}</li>`,
    )
    .join('');
  const recHtmlBlock = d.recommendations.length
    ? `<p><strong>Recommended reading</strong>, matched to your interests:</p><ul>${recHtml}</ul>` +
      `<p><a href="${appUrl}/discover">Discover more research</a></p>`
    : '';
  const html =
    `<p>Hi ${escapeHtml(d.displayName)},</p>` +
    engagementHtml +
    oppHtmlBlock +
    recHtmlBlock +
    `<p><a href="${appUrl}/notifications">See details</a></p>` +
    `<p style="font-size:12px;color:#888">— ResearchTrics · <a href="${appUrl}/dashboard/profile">manage emails</a></p>`;

  return { subject, text, html };
}

/** Build + send digests for every researcher with recent activity. */
export async function sendEngagementDigests(
  sinceDays = 7,
  appUrl = process.env.NEXT_PUBLIC_APP_URL ?? 'https://www.researchtrics.com',
  client: PrismaClient = prisma,
): Promise<{ candidates: number; sent: number }> {
  const since = new Date(Date.now() - sinceDays * 86_400_000);
  const [notifRecipients, viewedProfiles, publishedAudience] = await Promise.all([
    client.notification.findMany({ where: { createdAt: { gte: since } }, distinct: ['recipientId'], select: { recipientId: true } }),
    // Researchers whose profile was viewed this week also deserve a digest, even
    // with no notifications — their id is the analytics entityId.
    client.analyticsEvent.findMany({
      where: { entityType: 'researcher', eventType: 'profile_view', isBot: false, occurredAt: { gte: since } },
      distinct: ['entityId'],
      select: { entityId: true },
    }),
    // Every verified, opted-in researcher with published work gets the weekly
    // summary even on a quiet week — consistent cadence is what makes users feel
    // seen. buildEngagementDigest fills quiet weeks with their all-time standing.
    client.researcher.findMany({
      where: {
        deletedAt: null,
        emailDigest: true,
        user: { is: { emailVerified: true } },
        authorships: { some: { publication: { deletedAt: null } } },
      },
      select: { id: true },
    }),
  ]);
  const recipientIds = new Set<string>([
    ...notifRecipients.map((r) => r.recipientId),
    ...viewedProfiles.map((v) => v.entityId),
    ...publishedAudience.map((r) => r.id),
  ]);

  let sent = 0;
  for (const recipientId of recipientIds) {
    const digest = await buildEngagementDigest(recipientId, sinceDays, client);
    if (!digest) continue;
    if (await isEmailSuppressed(digest.email, client)) continue; // bounced/complained
    try {
      await getEmailProvider().send({
        to: digest.email,
        ...engagementDigestTemplate(digest, appUrl),
        // Researchers manage cadence in-app; expose it as List-Unsubscribe too.
        headers: { 'List-Unsubscribe': `<${appUrl.replace(/\/$/, '')}/dashboard/profile>` },
      });
      sent += 1;
    } catch (err) {
      logger.warn({ err, to: digest.email }, 'Engagement digest send failed');
    }
  }
  logger.info({ candidates: recipientIds.size, sent }, 'Engagement digests dispatched');
  return { candidates: recipientIds.size, sent };
}
