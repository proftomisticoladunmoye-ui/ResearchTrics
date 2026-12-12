import { prisma, type PrismaClient } from '@researchtrics/db';
import { getEmailProvider, type EmailMessage } from './email';
import { isEmailSuppressed } from './email-events';
import { recommendedPublications, type RecommendedPublication } from './recommendations';
import { logger } from './logger';

/**
 * Win-back / re-engagement email (retention, §41). Reaches researchers who have
 * gone dormant (no authenticated activity for `dormantDays`) with a "here's what
 * happened while you were away" summary + recommended reading, to pull them back
 * in. Sent at most once per dormancy spell (reengagementEmailAt vs. last
 * activity), only to verified users who haven't opted out (emailNewsletter) and
 * aren't suppressed, and only when there's something worth saying.
 */

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

export interface ReengagementInput {
  displayName: string;
  /** Activity accrued since the researcher was last active. */
  reads: number;
  citations: number;
  profileViews: number;
  recommendations: RecommendedPublication[];
}

export function reengagementTemplate(d: ReengagementInput, appUrl: string): Omit<EmailMessage, 'to'> {
  const base = appUrl.replace(/\/$/, '');
  const plural = (n: number, s: string) => `${n} ${s}${n === 1 ? '' : 's'}`;

  const subject =
    d.citations > 0
      ? `You were cited ${plural(d.citations, 'time')} while you were away`
      : d.reads > 0
        ? `Your research reached ${plural(d.reads, 'new reader')} while you were away`
        : d.profileViews > 0
          ? `${plural(d.profileViews, 'researcher')} viewed your profile while you were away`
          : `New research picked for you on ResearchTrics`;

  const parts: string[] = [];
  if (d.reads) parts.push(plural(d.reads, 'read'));
  if (d.citations) parts.push(plural(d.citations, 'new citation'));
  if (d.profileViews) parts.push(plural(d.profileViews, 'profile view'));
  const summary = parts.join(', ');

  const recLine = (r: RecommendedPublication) =>
    `${r.title}${r.firstAuthor ? ` — ${r.firstAuthor}` : ''}${r.year ? ` (${r.year})` : ''}`;
  const recText = d.recommendations.map((r) => `• ${recLine(r)}`).join('\n');

  const text =
    `Hi ${d.displayName},\n\n` +
    `We've kept your research working while you were away.\n\n` +
    (summary ? `Since your last visit, your work saw ${summary}.\n\n` : '') +
    (d.recommendations.length ? `Recommended reading, matched to your interests:\n${recText}\n\n` : '') +
    `Pick up where you left off: ${base}/dashboard\n\n` +
    `— ResearchTrics\nManage emails: ${base}/dashboard/profile`;

  const recHtml = d.recommendations
    .map(
      (r) =>
        `<li><a href="${base}/publications/${escapeHtml(r.slug)}">${escapeHtml(r.title)}</a>` +
        `${r.firstAuthor ? ` <span style="color:#888">— ${escapeHtml(r.firstAuthor)}</span>` : ''}` +
        `${r.year ? ` <span style="color:#888">(${r.year})</span>` : ''}</li>`,
    )
    .join('');
  const html =
    `<p>Hi ${escapeHtml(d.displayName)},</p>` +
    `<p>We&rsquo;ve kept your research working while you were away.</p>` +
    (summary ? `<p>Since your last visit, your work saw <strong>${escapeHtml(summary)}</strong>.</p>` : '') +
    (d.recommendations.length
      ? `<p><strong>Recommended reading</strong>, matched to your interests:</p><ul>${recHtml}</ul>`
      : '') +
    `<p><a href="${base}/dashboard">Pick up where you left off</a></p>` +
    `<p style="font-size:12px;color:#888">— ResearchTrics · <a href="${base}/dashboard/profile">manage emails</a></p>`;

  return { subject, text, html };
}

/** Find dormant researchers and send each a win-back email. */
export async function sendReengagementEmails(
  opts: { dormantDays?: number; limit?: number; appUrl?: string } = {},
  client: PrismaClient = prisma,
): Promise<{ candidates: number; sent: number }> {
  const dormantDays = opts.dormantDays ?? 30;
  const limit = opts.limit ?? 200;
  const appUrl = opts.appUrl ?? process.env.NEXT_PUBLIC_APP_URL ?? 'https://www.researchtrics.com';
  const cutoff = new Date(Date.now() - dormantDays * 86_400_000);

  // Dormant = last activity (lastSeenAt, else account age) is before the cutoff.
  const candidates = await client.researcher.findMany({
    where: {
      deletedAt: null,
      emailNewsletter: true,
      user: { is: { emailVerified: true } },
      OR: [{ lastSeenAt: { lt: cutoff } }, { AND: [{ lastSeenAt: null }, { createdAt: { lt: cutoff } }] }],
    },
    select: {
      id: true,
      displayName: true,
      lastSeenAt: true,
      createdAt: true,
      reengagementEmailAt: true,
      user: { select: { email: true } },
    },
    orderBy: { lastSeenAt: 'asc' },
    take: limit * 3, // over-fetch; many are filtered (already emailed this spell / nothing to say)
  });

  let sent = 0;
  for (const r of candidates) {
    if (sent >= limit) break;
    const email = r.user?.email;
    if (!email) continue;
    const lastActivity = r.lastSeenAt ?? r.createdAt;
    // Already contacted during this dormancy spell? (They haven't returned since.)
    if (r.reengagementEmailAt && r.reengagementEmailAt >= lastActivity) continue;
    if (await isEmailSuppressed(email, client)) continue;

    const [reads, citations, profileViews, recommendations] = await Promise.all([
      client.notification.count({ where: { recipientId: r.id, type: 'publication_read', createdAt: { gt: lastActivity } } }),
      client.notification.count({ where: { recipientId: r.id, type: 'citation', createdAt: { gt: lastActivity } } }),
      client.analyticsEvent.count({
        where: { entityType: 'researcher', entityId: r.id, eventType: 'profile_view', isBot: false, occurredAt: { gt: lastActivity } },
      }),
      recommendedPublications(r.id, 3, client),
    ]);

    // Nothing worth saying → don't send an empty "we miss you" (try again later).
    if (reads === 0 && citations === 0 && profileViews === 0 && recommendations.length === 0) continue;

    try {
      await getEmailProvider().send({
        to: email,
        ...reengagementTemplate({ displayName: r.displayName, reads, citations, profileViews, recommendations }, appUrl),
        headers: { 'List-Unsubscribe': `<${appUrl.replace(/\/$/, '')}/dashboard/profile>` },
      });
      await client.researcher.update({ where: { id: r.id }, data: { reengagementEmailAt: new Date() } });
      sent += 1;
    } catch (err) {
      logger.warn({ err, to: email }, 'Re-engagement email send failed');
    }
  }
  logger.info({ candidates: candidates.length, sent }, 'Re-engagement emails dispatched');
  return { candidates: candidates.length, sent };
}
