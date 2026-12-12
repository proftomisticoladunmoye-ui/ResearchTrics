import { randomBytes } from 'node:crypto';
import { prisma, type PrismaClient } from '@researchtrics/db';
import { getEmailProvider, type EmailMessage } from './email';
import { isEmailSuppressed, suppressedAmong } from './email-events';
import { logger } from './logger';
import { mostViewedBulletins } from './bulletin';

/**
 * RFC 8058 one-click unsubscribe headers. Gmail/Yahoo bulk-sender rules require
 * these on marketing mail; the URL accepts a POST at /api/v1/unsubscribe.
 */
function listUnsubHeaders(appUrl: string, token: string): Record<string, string> {
  const api = `${appUrl.replace(/\/$/, '')}/api/v1/unsubscribe?token=${encodeURIComponent(token)}`;
  return { 'List-Unsubscribe': `<${api}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' };
}

/**
 * Retention engine — email subscribers (§41). Visitors and users opt in to a
 * weekly "research visibility" update. Single opt-in; every email carries a
 * one-click unsubscribe token. We never add scraped or discovered addresses —
 * only addresses a person submitted themselves.
 */

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Lowercase + trim; returns null if it isn't a plausible address. */
export function normalizeSubscriberEmail(raw: string): string | null {
  const email = (raw ?? '').trim().toLowerCase();
  if (email.length < 5 || email.length > 254 || !EMAIL_RE.test(email)) return null;
  return email;
}

export interface SubscribeResult {
  ok: boolean;
  status: 'subscribed' | 'already_active' | 'resubscribed' | 'invalid';
}

/**
 * Opt an email in. Idempotent: a repeat of an active address is a no-op; a
 * previously-unsubscribed address is reactivated. Sends the welcome email once
 * (on first subscribe or resubscribe), fire-and-forget so the caller isn't
 * blocked by the transport.
 */
export async function subscribe(
  input: { email: string; source?: string | null; researcherId?: string | null },
  appUrl = process.env.NEXT_PUBLIC_APP_URL ?? 'https://www.researchtrics.com',
  client: PrismaClient = prisma,
): Promise<SubscribeResult> {
  const email = normalizeSubscriberEmail(input.email);
  if (!email) return { ok: false, status: 'invalid' };

  const existing = await client.subscriber.findUnique({ where: { email } });
  if (existing && existing.status === 'active') {
    return { ok: true, status: 'already_active' };
  }

  let welcomeToken: string | null = null;
  if (existing) {
    await client.subscriber.update({
      where: { email },
      data: {
        status: 'active',
        ...(input.source ? { source: input.source } : {}),
        ...(input.researcherId ? { researcherId: input.researcherId } : {}),
      },
    });
    welcomeToken = existing.unsubscribeToken;
  } else {
    const created = await client.subscriber.create({
      data: {
        email,
        source: input.source ?? null,
        researcherId: input.researcherId ?? null,
        unsubscribeToken: randomBytes(24).toString('base64url'),
      },
    });
    welcomeToken = created.unsubscribeToken;
  }

  // Welcome email, best-effort — a transport failure must not fail the opt-in.
  void sendWelcome(email, welcomeToken, appUrl, client).catch((err) =>
    logger.warn({ err, email }, 'Subscriber welcome email failed'),
  );

  return { ok: true, status: existing ? 'resubscribed' : 'subscribed' };
}

/** Mark the holder of this unsubscribe token as unsubscribed. Idempotent. */
export async function unsubscribe(token: string, client: PrismaClient = prisma): Promise<{ ok: boolean; email?: string }> {
  if (!token || token.length < 10) return { ok: false };
  const sub = await client.subscriber.findUnique({ where: { unsubscribeToken: token } });
  if (!sub) return { ok: false };
  if (sub.status !== 'unsubscribed') {
    await client.subscriber.update({ where: { id: sub.id }, data: { status: 'unsubscribed' } });
  }
  return { ok: true, email: sub.email };
}

function unsubscribeUrl(appUrl: string, token: string): string {
  return `${appUrl.replace(/\/$/, '')}/unsubscribe?token=${encodeURIComponent(token)}`;
}

// --- Templates -------------------------------------------------------------

export function welcomeTemplate(appUrl: string, unsubUrl: string): Omit<EmailMessage, 'to'> {
  const base = appUrl.replace(/\/$/, '');
  const subject = 'Welcome to ResearchTrics — make your research visible';
  const text =
    `Welcome to ResearchTrics.\n\n` +
    `We help researchers become discoverable, connected, and measurable. Here's how to get value right away:\n\n` +
    `• Create your profile and connect your ORCID: ${base}/register\n` +
    `• Import your publications so the world (and Google Scholar) can find them: ${base}/dashboard/publications\n` +
    `• Explore the Research Bulletin — citable, DOI-registered scholarly articles: ${base}/research-bulletin\n\n` +
    `Each week we'll send you what's most read, new citations, and who's viewing profiles.\n\n` +
    `— ResearchTrics\nUnsubscribe anytime: ${unsubUrl}`;
  const html =
    `<p>Welcome to <strong>ResearchTrics</strong>.</p>` +
    `<p>We help researchers become discoverable, connected, and measurable. Here's how to get value right away:</p>` +
    `<ul>` +
    `<li><a href="${base}/register">Create your profile</a> and connect your ORCID.</li>` +
    `<li><a href="${base}/dashboard/publications">Import your publications</a> so the world — and Google Scholar — can find them.</li>` +
    `<li>Explore the <a href="${base}/research-bulletin">Research Bulletin</a> — citable, DOI-registered scholarly articles.</li>` +
    `</ul>` +
    `<p>Each week we'll send you what's most read, new citations, and who's viewing profiles.</p>` +
    `<p style="font-size:12px;color:#888">— ResearchTrics · <a href="${unsubUrl}">unsubscribe</a></p>`;
  return { subject, text, html };
}

async function sendWelcome(email: string, token: string, appUrl: string, client: PrismaClient): Promise<void> {
  if (await isEmailSuppressed(email, client)) return; // bounced/complained — never email
  await getEmailProvider().send({
    to: email,
    ...welcomeTemplate(appUrl, unsubscribeUrl(appUrl, token)),
    headers: listUnsubHeaders(appUrl, token),
  });
  await client.subscriber.update({ where: { email }, data: { welcomedAt: new Date() } }).catch(() => {});
}

export interface NewsletterHighlight {
  title: string;
  url: string;
  meta?: string;
}

/** A clearly-labelled sponsor slot for the weekly newsletter. */
export interface NewsletterSponsor {
  title: string;
  body: string;
  url: string;
  cta?: string;
}

/**
 * Build the optional newsletter sponsor from env vars, so a sold slot can be
 * filled (and cleared) without a code deploy. Returns null unless a title, body
 * and an http(s) URL are all present — a non-http(s) URL is rejected so the slot
 * can never emit a `javascript:`/`data:` link.
 */
export function newsletterSponsorFromEnv(
  env: Record<string, string | undefined> = process.env,
): NewsletterSponsor | null {
  const title = env.NEWSLETTER_SPONSOR_TITLE?.trim();
  const body = env.NEWSLETTER_SPONSOR_BODY?.trim();
  const url = env.NEWSLETTER_SPONSOR_URL?.trim();
  if (!title || !body || !url || !/^https?:\/\//i.test(url)) return null;
  const cta = env.NEWSLETTER_SPONSOR_CTA?.trim() || 'Learn more';
  return { title, body, url, cta };
}

export function newsletterTemplate(
  highlights: NewsletterHighlight[],
  appUrl: string,
  unsubUrl: string,
  sponsor?: NewsletterSponsor | null,
): Omit<EmailMessage, 'to'> {
  const base = appUrl.replace(/\/$/, '');
  const subject = 'Research Visibility Weekly — the most-read research on ResearchTrics';
  const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
  const listText = highlights.map((h) => `• ${h.title}${h.meta ? ` (${h.meta})` : ''}\n  ${h.url}`).join('\n');
  const listHtml = highlights
    .map((h) => `<li><a href="${h.url}">${esc(h.title)}</a>${h.meta ? ` <span style="color:#888">— ${esc(h.meta)}</span>` : ''}</li>`)
    .join('');
  const cta = sponsor?.cta ?? 'Learn more';
  const sponsorText = sponsor
    ? `\n—— Sponsored ——\n${sponsor.title}\n${sponsor.body}\n${cta}: ${sponsor.url}\n————\n`
    : '';
  const sponsorHtml = sponsor
    ? `<div style="border:1px solid #eee;border-radius:8px;padding:12px 16px;margin:16px 0;background:#fafafa">` +
      `<p style="margin:0 0 4px;font-size:11px;letter-spacing:.05em;text-transform:uppercase;color:#aaa">Sponsored</p>` +
      `<p style="margin:0 0 4px"><strong>${esc(sponsor.title)}</strong></p>` +
      `<p style="margin:0 0 8px;font-size:14px;color:#444">${esc(sponsor.body)}</p>` +
      `<a href="${esc(sponsor.url)}">${esc(cta)} →</a>` +
      `</div>`
    : '';
  const text =
    `This week on ResearchTrics — the most-read research:\n\n${listText}\n${sponsorText}\n` +
    `Make your own work visible: ${base}/register\n\n` +
    `— ResearchTrics\nUnsubscribe: ${unsubUrl}`;
  const html =
    `<p><strong>This week on ResearchTrics</strong> — the most-read research:</p>` +
    `<ul>${listHtml}</ul>` +
    sponsorHtml +
    `<p><a href="${base}/register">Make your own work visible →</a></p>` +
    `<p style="font-size:12px;color:#888">— ResearchTrics · <a href="${unsubUrl}">unsubscribe</a></p>`;
  return { subject, text, html };
}

/**
 * Send the weekly newsletter to EVERY user — footer subscribers AND all
 * registered, email-verified researchers who haven't opted out — deduped by
 * address. Content is the platform's genuinely most-read Bulletins (real
 * metrics, never fabricated). Subscribers get a one-click (token) unsubscribe;
 * researchers manage it in their profile. No-op when there's nothing to feature.
 */
export async function sendWeeklyNewsletter(
  appUrl = process.env.NEXT_PUBLIC_APP_URL ?? 'https://www.researchtrics.com',
  client: PrismaClient = prisma,
): Promise<{ recipients: number; sent: number; highlights: number }> {
  const base = appUrl.replace(/\/$/, '');
  const bulletins = await mostViewedBulletins(6, client);
  const highlights: NewsletterHighlight[] = bulletins.map((b) => ({
    title: b.title,
    url: `${base}/research-bulletin/${b.slug}`,
    meta: b.viewCount > 0 ? `${b.viewCount} reads` : undefined,
  }));
  if (highlights.length === 0) {
    logger.info('Weekly newsletter skipped — no featured content yet');
    return { recipients: 0, sent: 0, highlights: 0 };
  }
  const sponsor = newsletterSponsorFromEnv();

  const [subs, researchers] = await Promise.all([
    client.subscriber.findMany({ where: { status: 'active' }, select: { email: true, unsubscribeToken: true } }),
    client.researcher.findMany({
      where: { deletedAt: null, userId: { not: null }, emailNewsletter: true, user: { is: { emailVerified: true } } },
      select: { user: { select: { email: true } } },
    }),
  ]);

  // Dedupe by lower-cased address. A subscriber entry (token = one-click unsub)
  // takes precedence over a researcher entry (profile-managed unsub).
  type Target = { email: string; token: string | null };
  const targets = new Map<string, Target>();
  for (const r of researchers) {
    const e = r.user?.email;
    if (e && !targets.has(e.toLowerCase())) targets.set(e.toLowerCase(), { email: e, token: null });
  }
  for (const s of subs) targets.set(s.email.toLowerCase(), { email: s.email, token: s.unsubscribeToken });

  const suppressed = await suppressedAmong([...targets.values()].map((t) => t.email), client);
  let sent = 0;
  for (const t of targets.values()) {
    if (suppressed.has(t.email.toLowerCase())) continue;
    const unsub = t.token ? unsubscribeUrl(appUrl, t.token) : `${base}/dashboard/profile`;
    const headers = t.token
      ? listUnsubHeaders(appUrl, t.token)
      : { 'List-Unsubscribe': `<${base}/dashboard/profile>` };
    try {
      await getEmailProvider().send({ to: t.email, ...newsletterTemplate(highlights, appUrl, unsub, sponsor), headers });
      sent += 1;
    } catch (err) {
      logger.warn({ err, to: t.email }, 'Newsletter send failed');
    }
  }
  await client.subscriber.updateMany({ where: { status: 'active' }, data: { lastSentAt: new Date() } });
  logger.info({ recipients: targets.size, sent, highlights: highlights.length }, 'Weekly newsletter dispatched');
  return { recipients: targets.size, sent, highlights: highlights.length };
}
