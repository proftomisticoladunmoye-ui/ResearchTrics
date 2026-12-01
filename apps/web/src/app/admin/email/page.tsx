import { emailEngagementStats } from '@researchtrics/core';
import { Card } from '@researchtrics/ui';

export const dynamic = 'force-dynamic';

function Metric({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <Card className="p-4">
      <p className="text-xs font-medium uppercase tracking-wide text-rt-muted">{label}</p>
      <p className="mt-1 text-2xl font-semibold text-rt-text">{value}</p>
      {hint ? <p className="mt-0.5 text-xs text-rt-muted">{hint}</p> : null}
    </Card>
  );
}

export default async function AdminEmailPage() {
  const s = await emailEngagementStats(30);

  return (
    <div>
      <h1 className="text-2xl font-semibold text-rt-text">Email performance</h1>
      <p className="mt-1 max-w-2xl text-sm text-rt-muted">
        Last {s.sinceDays} days, from Resend webhook events (§41). Keep bounce and complaint rates low;
        bounced/complained addresses are auto-suppressed and never emailed again.
      </p>

      <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Metric label="Open rate" value={`${s.openRate}%`} hint={`${s.opened} opens`} />
        <Metric label="Click rate" value={`${s.clickRate}%`} hint={`${s.clicked} clicks`} />
        <Metric label="Bounce rate" value={`${s.bounceRate}%`} hint={`${s.bounced} bounced`} />
        <Metric label="Complaints" value={String(s.complained)} hint="spam reports" />
        <Metric label="Delivered" value={String(s.delivered)} />
        <Metric label="Suppressed" value={String(s.suppressed)} hint="all-time, won't be emailed" />
      </div>

      {s.delivered === 0 ? (
        <Card className="mt-6 p-5 text-sm text-rt-muted">
          No email events recorded yet. To start tracking, add a <strong>Resend webhook</strong> pointing
          to <code>/api/v1/webhooks/resend</code> and set <code>RESEND_WEBHOOK_SECRET</code> on the web
          service (subscribe it to the delivered, opened, clicked, bounced and complained events).
        </Card>
      ) : null}

      {s.bounceRate > 2 || s.complained > 0 ? (
        <Card className="mt-4 border-rt-warning p-4 text-sm text-rt-text">
          ⚠️ {s.bounceRate > 2 ? `Bounce rate is ${s.bounceRate}% (aim < 2%). ` : ''}
          {s.complained > 0 ? `${s.complained} spam complaint${s.complained === 1 ? '' : 's'} — keep below 0.3% of sends. ` : ''}
          High rates hurt inbox placement for everyone.
        </Card>
      ) : null}
    </div>
  );
}
