import { prisma, type PrismaClient } from '@researchtrics/db';
import { getEmailProvider, type EmailMessage } from './email';
import { isEmailSuppressed } from './email-events';
import { getOnboardingChecklist } from './profile';
import { logger } from './logger';

/**
 * Onboarding drip (§41): the behaviour-aware "how to use ResearchTrics" series
 * for newly-registered researchers. Each stage is sent once, only after its day
 * threshold, and only while that step is still incomplete — so it educates
 * without nagging. One stage is handled per researcher per run; completed stages
 * are recorded (no email) so the sequence advances. Verified addresses only;
 * suppressed addresses are skipped; every mail carries a List-Unsubscribe header.
 */

const DAY = 86_400_000;

interface DripStage {
  step: string;
  afterDays: number;
  /** True when this stage's goal is NOT yet done (checklist keys). */
  incomplete: (done: Record<string, boolean>) => boolean;
  template: (name: string, base: string) => Omit<EmailMessage, 'to'>;
}

function esc(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

function layout(name: string, base: string, body: { lead: string; items: string[]; ctaUrl: string; ctaLabel: string }): Omit<EmailMessage, 'to'> & { subject: string } {
  const text =
    `Hi ${name},\n\n${body.lead}\n\n` +
    body.items.map((i) => `• ${i}`).join('\n') +
    `\n\n${body.ctaLabel}: ${body.ctaUrl}\n\n` +
    `— ResearchTrics\nManage emails: ${base}/dashboard/profile`;
  const html =
    `<p>Hi ${esc(name)},</p><p>${esc(body.lead)}</p>` +
    `<ul>${body.items.map((i) => `<li>${esc(i)}</li>`).join('')}</ul>` +
    `<p><a href="${body.ctaUrl}">${esc(body.ctaLabel)} →</a></p>` +
    `<p style="font-size:12px;color:#888">— ResearchTrics · <a href="${base}/dashboard/profile">manage emails</a></p>`;
  return { subject: '', text, html };
}

const STAGES: DripStage[] = [
  {
    step: 'profile',
    afterDays: 1,
    incomplete: (d) => !d.profile || !d.orcid,
    template: (name, base) => ({
      ...layout(name, base, {
        lead: 'Welcome aboard. The researchers who get found complete two things first — it takes 3 minutes:',
        items: [
          'Add a short bio, photo and research interests to your profile.',
          'Connect your ORCID iD so your identity is verified and linked across the scholarly web.',
        ],
        ctaUrl: `${base}/dashboard/profile`,
        ctaLabel: 'Complete your profile',
      }),
      subject: 'Get found: finish your ResearchTrics profile (3 min)',
    }),
  },
  {
    step: 'publications',
    afterDays: 3,
    incomplete: (d) => !d.publications,
    template: (name, base) => ({
      ...layout(name, base, {
        lead: 'Your profile is live — now add your work so the world (and Google Scholar) can find it:',
        items: [
          'Import publications instantly by DOI, or upload them.',
          'Each gets a clean, crawlable page with proper scholarly metadata.',
          'Co-authors already on ResearchTrics are credited automatically.',
        ],
        ctaUrl: `${base}/dashboard/publications`,
        ctaLabel: 'Add your publications',
      }),
      subject: 'Make your publications discoverable on ResearchTrics',
    }),
  },
  {
    step: 'outputs',
    afterDays: 7,
    incomplete: (d) => !d.outputs,
    template: (name, base) => ({
      ...layout(name, base, {
        lead: 'Research is more than papers. Add your other outputs so your full body of work is visible:',
        items: [
          'Projects, datasets, instruments and software all get their own discoverable pages.',
          'See your reach grow in your visibility dashboard.',
        ],
        ctaUrl: `${base}/dashboard/outputs`,
        ctaLabel: 'Add your other outputs',
      }),
      subject: 'Show your full research footprint on ResearchTrics',
    }),
  },
];

/**
 * Send due onboarding emails. For each eligible researcher, handle the single
 * earliest stage that is past its threshold and not yet handled: send it if the
 * goal is still incomplete, otherwise just record it so the sequence advances.
 */
export async function sendOnboardingDrip(
  appUrl = process.env.NEXT_PUBLIC_APP_URL ?? 'https://www.researchtrics.com',
  client: PrismaClient = prisma,
): Promise<{ candidates: number; sent: number; skipped: number }> {
  const base = appUrl.replace(/\/$/, '');
  const now = Date.now();
  const maxDays = Math.max(...STAGES.map((s) => s.afterDays));

  // Registered (has a user), email-verified researchers old enough for stage 1
  // but still within the onboarding window (don't drip people who joined long
  // before the feature existed).
  const researchers = await client.researcher.findMany({
    where: {
      deletedAt: null,
      userId: { not: null },
      emailOnboarding: true,
      createdAt: { lte: new Date(now - STAGES[0]!.afterDays * DAY), gte: new Date(now - (maxDays + 21) * DAY) },
      user: { is: { emailVerified: true } },
    },
    select: { id: true, displayName: true, createdAt: true, user: { select: { email: true } } },
  });
  if (researchers.length === 0) return { candidates: 0, sent: 0, skipped: 0 };

  const ids = researchers.map((r) => r.id);
  const handled = await client.onboardingEmail.findMany({ where: { researcherId: { in: ids } }, select: { researcherId: true, step: true } });
  const handledSet = new Set(handled.map((h) => `${h.researcherId}:${h.step}`));

  let sent = 0;
  let skipped = 0;
  for (const r of researchers) {
    const email = r.user?.email;
    if (!email) continue;
    const ageDays = (now - r.createdAt.getTime()) / DAY;
    const nextStage = STAGES.find((s) => ageDays >= s.afterDays && !handledSet.has(`${r.id}:${s.step}`));
    if (!nextStage) continue;

    const checklist = await getOnboardingChecklist(r.id, client);
    const done = Object.fromEntries(checklist.map((c) => [c.key, c.done]));

    // Record the stage as handled regardless, so we never reconsider it.
    const record = client.onboardingEmail.create({ data: { researcherId: r.id, step: nextStage.step } }).catch(() => {});

    if (!nextStage.incomplete(done) || (await isEmailSuppressed(email, client))) {
      await record;
      skipped += 1;
      continue;
    }
    try {
      const tpl = nextStage.template(r.displayName, base);
      await getEmailProvider().send({
        to: email,
        ...tpl,
        headers: { 'List-Unsubscribe': `<${base}/dashboard/profile>` },
      });
      sent += 1;
    } catch (err) {
      logger.warn({ err, to: email, step: nextStage.step }, 'Onboarding drip send failed');
    }
    await record;
  }

  logger.info({ candidates: researchers.length, sent, skipped }, 'Onboarding drip dispatched');
  return { candidates: researchers.length, sent, skipped };
}
