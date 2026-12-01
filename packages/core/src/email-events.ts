import { prisma, type PrismaClient, type EmailEventType } from '@researchtrics/db';
import { logger } from './logger';

/**
 * Email deliverability + tracking (§41). Ingests Resend webhook events, derives
 * open/click/bounce rates, and maintains a suppression list so a bounced or
 * complained address is never emailed again — the single most important thing
 * for inbox placement and for honouring opt-outs.
 */

/** Resend event names (e.g. "email.delivered") → our enum. */
const RESEND_EVENT_MAP: Record<string, EmailEventType> = {
  'email.delivered': 'delivered',
  'email.opened': 'opened',
  'email.clicked': 'clicked',
  'email.bounced': 'bounced',
  'email.complained': 'complained',
};

export function mapResendEvent(name: string): EmailEventType | null {
  return RESEND_EVENT_MAP[name] ?? null;
}

const SUPPRESSING: ReadonlySet<EmailEventType> = new Set<EmailEventType>(['bounced', 'complained']);

/** Record one email event; a bounce/complaint also suppresses the address. */
export async function recordEmailEvent(
  input: { email: string; type: EmailEventType; messageId?: string | null },
  client: PrismaClient = prisma,
): Promise<void> {
  const email = input.email.trim().toLowerCase();
  if (!email) return;
  await client.emailEvent.create({ data: { email, type: input.type, messageId: input.messageId ?? null } });
  if (SUPPRESSING.has(input.type)) {
    await client.emailSuppression
      .upsert({ where: { email }, create: { email, reason: input.type }, update: { reason: input.type } })
      .catch(() => {});
    logger.info({ email, reason: input.type }, 'Email address suppressed');
  }
}

/** True if this address must not be emailed (hard bounce or spam complaint). */
export async function isEmailSuppressed(email: string, client: PrismaClient = prisma): Promise<boolean> {
  const hit = await client.emailSuppression.findUnique({ where: { email: email.trim().toLowerCase() }, select: { email: true } });
  return hit !== null;
}

/** Of the given addresses, the set that is suppressed — for filtering bulk sends. */
export async function suppressedAmong(emails: string[], client: PrismaClient = prisma): Promise<Set<string>> {
  if (emails.length === 0) return new Set();
  const norm = emails.map((e) => e.trim().toLowerCase());
  const rows = await client.emailSuppression.findMany({ where: { email: { in: norm } }, select: { email: true } });
  return new Set(rows.map((r) => r.email));
}

/** Manually suppress (e.g. an admin unsubscribe or abuse report). */
export async function suppressEmail(email: string, reason = 'manual', client: PrismaClient = prisma): Promise<void> {
  const e = email.trim().toLowerCase();
  if (!e) return;
  await client.emailSuppression.upsert({ where: { email: e }, create: { email: e, reason }, update: { reason } });
}

export interface EmailEngagementStats {
  sinceDays: number;
  delivered: number;
  opened: number;
  clicked: number;
  bounced: number;
  complained: number;
  suppressed: number;
  openRate: number; // opened / delivered
  clickRate: number; // clicked / delivered
  bounceRate: number; // bounced / (delivered + bounced)
}

/** Aggregate email performance for the admin dashboard. */
export async function emailEngagementStats(sinceDays = 30, client: PrismaClient = prisma): Promise<EmailEngagementStats> {
  const since = new Date(Date.now() - sinceDays * 86_400_000);
  const [grouped, suppressed] = await Promise.all([
    client.emailEvent.groupBy({ by: ['type'], where: { createdAt: { gte: since } }, _count: { type: true } }),
    client.emailSuppression.count(),
  ]);
  const c = (t: EmailEventType) => grouped.find((g) => g.type === t)?._count.type ?? 0;
  const delivered = c('delivered');
  const opened = c('opened');
  const clicked = c('clicked');
  const bounced = c('bounced');
  const complained = c('complained');
  const rate = (a: number, b: number) => (b > 0 ? Math.round((a / b) * 1000) / 10 : 0);
  return {
    sinceDays,
    delivered,
    opened,
    clicked,
    bounced,
    complained,
    suppressed,
    openRate: rate(opened, delivered),
    clickRate: rate(clicked, delivered),
    bounceRate: rate(bounced, delivered + bounced),
  };
}
