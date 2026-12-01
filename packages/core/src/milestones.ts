import { prisma, type PrismaClient } from '@researchtrics/db';
import { getEmailProvider, type EmailMessage } from './email';
import { isEmailSuppressed } from './email-events';
import { logger } from './logger';

/**
 * Milestone emails (§41) — the real-time "your work was read N times / you were
 * cited / N people viewed your profile" hooks, the ethical version of what makes
 * ResearchGate addictive: real events only, counts always free, one email per
 * milestone. Pre-existing totals are backfilled silently on a researcher's first
 * evaluation so nobody is spammed with historical milestones.
 */

interface MetricDef {
  metric: 'reads' | 'citations' | 'profile_views';
  thresholds: number[];
  /** Higher = emailed first when several are crossed the same run. */
  priority: number;
  label: (n: number) => { subject: string; headline: string; cta: string; ctaUrl: (base: string) => string };
}

const METRICS: MetricDef[] = [
  {
    metric: 'citations',
    priority: 3,
    thresholds: [1, 5, 10, 25, 50, 100, 250, 500, 1000],
    label: (n) => ({
      subject: n === 1 ? 'Your work was just cited on ResearchTrics' : `You've been cited ${n} times`,
      headline: n === 1 ? 'Your research was cited for the first time.' : `Your research has now been cited ${n} times.`,
      cta: 'See your citations',
      ctaUrl: (b) => `${b}/dashboard/analytics`,
    }),
  },
  {
    metric: 'reads',
    priority: 2,
    thresholds: [1, 10, 50, 100, 500, 1000, 5000, 10000],
    label: (n) => ({
      subject: n === 1 ? 'Someone just read your research' : `Your research has been read ${n} times`,
      headline: n === 1 ? 'Your work got its first read.' : `Your work has now been read ${n} times.`,
      cta: 'See your reach',
      ctaUrl: (b) => `${b}/dashboard/report`,
    }),
  },
  {
    metric: 'profile_views',
    priority: 1,
    thresholds: [1, 100, 500, 1000, 5000],
    label: (n) => ({
      subject: n === 1 ? 'Someone viewed your ResearchTrics profile' : `${n} people have viewed your profile`,
      headline: n === 1 ? 'Someone viewed your profile for the first time.' : `${n} people have now viewed your profile.`,
      cta: 'View your profile',
      ctaUrl: (b) => `${b}/dashboard/profile`,
    }),
  },
];

function esc(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

export function milestoneTemplate(name: string, metric: MetricDef, n: number, base: string): Omit<EmailMessage, 'to'> {
  const l = metric.label(n);
  const url = l.ctaUrl(base);
  const text =
    `Hi ${name},\n\n🎉 ${l.headline}\n\nThat's real engagement with your work — keep it growing.\n\n` +
    `${l.cta}: ${url}\n\n— ResearchTrics\nManage emails: ${base}/dashboard/profile`;
  const html =
    `<p>Hi ${esc(name)},</p><p style="font-size:16px">🎉 <strong>${esc(l.headline)}</strong></p>` +
    `<p>That's real engagement with your work — keep it growing.</p>` +
    `<p><a href="${url}">${esc(l.cta)} →</a></p>` +
    `<p style="font-size:12px;color:#888">— ResearchTrics · <a href="${base}/dashboard/profile">manage emails</a></p>`;
  return { subject: l.subject, text, html };
}

/** Lean lifetime totals for milestone evaluation. */
async function researcherTotals(
  researcherId: string,
  client: PrismaClient,
): Promise<{ reads: number; citations: number; profile_views: number }> {
  const pubs = await client.publication.findMany({
    where: { deletedAt: null, authors: { some: { researcherId } } },
    select: { id: true, citationCounts: { select: { count: true } } },
  });
  const pubIds = pubs.map((p) => p.id);
  const citations = pubs.reduce((s, p) => s + Math.max(0, ...p.citationCounts.map((c) => c.count), 0), 0);
  const [reads, profileViews] = await Promise.all([
    pubIds.length
      ? client.analyticsEvent.count({ where: { entityType: 'publication', entityId: { in: pubIds }, eventType: 'publication_view', isBot: false } })
      : Promise.resolve(0),
    client.analyticsEvent.count({ where: { entityType: 'researcher', entityId: researcherId, eventType: 'profile_view', isBot: false } }),
  ]);
  return { reads, citations, profile_views: profileViews };
}

/**
 * Send any newly-earned milestone emails. One email per researcher per run (the
 * highest-priority newly-crossed milestone); every crossed threshold is recorded
 * so it can't re-fire. First evaluation backfills silently.
 */
export async function sendMilestoneEmails(
  appUrl = process.env.NEXT_PUBLIC_APP_URL ?? 'https://www.researchtrics.com',
  client: PrismaClient = prisma,
): Promise<{ candidates: number; sent: number; backfilled: number }> {
  const base = appUrl.replace(/\/$/, '');
  const researchers = await client.researcher.findMany({
    where: { deletedAt: null, userId: { not: null }, emailMilestones: true, user: { is: { emailVerified: true } } },
    select: { id: true, displayName: true, user: { select: { email: true } } },
  });
  if (researchers.length === 0) return { candidates: 0, sent: 0, backfilled: 0 };

  let sent = 0;
  let backfilled = 0;
  for (const r of researchers) {
    const email = r.user?.email;
    if (!email) continue;

    const recordedRows = await client.researcherMilestone.findMany({ where: { researcherId: r.id }, select: { metric: true, threshold: true } });
    const recorded = new Set(recordedRows.map((x) => `${x.metric}:${x.threshold}`));
    const initialized = recorded.has('_init:0');

    const totals = await researcherTotals(r.id, client);

    // Every (metric, threshold) crossed but not yet recorded.
    const newly: Array<{ def: MetricDef; threshold: number }> = [];
    for (const def of METRICS) {
      for (const t of def.thresholds) {
        if (totals[def.metric] >= t && !recorded.has(`${def.metric}:${t}`)) newly.push({ def, threshold: t });
      }
    }
    if (newly.length === 0) {
      if (!initialized) await client.researcherMilestone.create({ data: { researcherId: r.id, metric: '_init', threshold: 0 } }).catch(() => {});
      continue;
    }

    // Record all newly-crossed thresholds (+ the init marker) so none re-fires.
    const toRecord: Array<{ researcherId: string; metric: string; threshold: number }> = newly.map((n) => ({
      researcherId: r.id,
      metric: n.def.metric as string,
      threshold: n.threshold,
    }));
    if (!initialized) toRecord.push({ researcherId: r.id, metric: '_init', threshold: 0 });
    await client.researcherMilestone.createMany({ data: toRecord, skipDuplicates: true }).catch(() => {});

    // First evaluation = backfill historical totals silently.
    if (!initialized) {
      backfilled += 1;
      continue;
    }
    if (await isEmailSuppressed(email, client)) continue;

    // Email only the single most impressive newly-crossed milestone.
    const best = newly.sort((a, b) => b.def.priority - a.def.priority || b.threshold - a.threshold)[0]!;
    try {
      await getEmailProvider().send({
        to: email,
        ...milestoneTemplate(r.displayName, best.def, best.threshold, base),
        headers: { 'List-Unsubscribe': `<${base}/dashboard/profile>` },
      });
      sent += 1;
    } catch (err) {
      logger.warn({ err, to: email, metric: best.def.metric, threshold: best.threshold }, 'Milestone email failed');
    }
  }

  logger.info({ candidates: researchers.length, sent, backfilled }, 'Milestone emails dispatched');
  return { candidates: researchers.length, sent, backfilled };
}
