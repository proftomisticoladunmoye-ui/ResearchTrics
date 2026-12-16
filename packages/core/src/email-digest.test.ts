import { describe, it, expect } from 'vitest';
import { engagementDigestTemplate, type EngagementDigest } from './email-digest';
import { ResendEmailProvider, emailProviderFromEnv, ConsoleEmailProvider } from './email';

const digest: EngagementDigest = {
  researcherId: 'r1',
  displayName: 'Dr Ada',
  slug: 'dr-ada',
  email: 'ada@example.org',
  sinceDays: 7,
  total: 13,
  reads: 10,
  downloads: 2,
  recommends: 1,
  citations: 0,
  profileViews: 0,
  countries: ['Germany', 'Nigeria'],
  topPublications: [{ title: 'On Engines', slug: 'on-engines-1', count: 9 }],
  opportunities: [],
  recommendations: [],
  standing: { publications: 3, citations: 12, profileViews: 40, topRead: [{ title: 'On Engines', slug: 'on-engines-1', views: 120 }] },
};

/** A week with no new activity — the digest must still carry all-time standing. */
const quietDigest: EngagementDigest = {
  ...digest,
  total: 0,
  reads: 0,
  downloads: 0,
  recommends: 1 - 1, // 0
  citations: 0,
  profileViews: 0,
  countries: [],
  topPublications: [],
  opportunities: [],
  recommendations: [],
};

describe('engagementDigestTemplate', () => {
  it('summarizes counts + countries with no personal data', () => {
    const t = engagementDigestTemplate(digest, 'https://www.researchtrics.com');
    expect(t.subject).toContain('13');
    expect(t.text).toContain('10 reads');
    expect(t.text).toContain('including from Germany, Nigeria');
    expect(t.text).toContain('On Engines — 9');
    expect(t.html).toContain('<strong>');
    expect(t.html).toContain('/notifications');
    // No IPs or reader identities anywhere.
    expect(t.text).not.toMatch(/\d+\.\d+\.\d+\.\d+/);
  });

  it('escapes HTML in publication titles', () => {
    const t = engagementDigestTemplate(
      { ...digest, topPublications: [{ title: '<script>x</script>', slug: 's', count: 1 }] },
      'https://x',
    );
    expect(t.html).toContain('&lt;script&gt;');
    expect(t.html).not.toContain('<script>x</script>');
  });

  it('includes matched opportunities with a humanized type label', () => {
    const t = engagementDigestTemplate(
      {
        ...digest,
        opportunities: [{ title: 'Marie Curie Fellowship', slug: 'mcf-1', type: 'call_for_papers' }],
      },
      'https://x',
    );
    expect(t.text).toContain('Marie Curie Fellowship (call for papers)');
    expect(t.text).toContain('/opportunities');
    expect(t.html).toContain('Marie Curie Fellowship');
    expect(t.html).toContain('call for papers');
  });

  it('includes recommended reading matched to interests', () => {
    const t = engagementDigestTemplate(
      {
        ...digest,
        recommendations: [{ title: 'Measuring Visibility', slug: 'measuring-visibility-1', firstAuthor: 'Dr Lee', year: 2025 }],
      },
      'https://x',
    );
    expect(t.text).toContain('Recommended reading');
    expect(t.text).toContain('Measuring Visibility — Dr Lee (2025)');
    expect(t.html).toContain('/publications/measuring-visibility-1');
    expect(t.html).toContain('/discover');
  });

  it('escapes HTML in recommended titles', () => {
    const t = engagementDigestTemplate(
      {
        ...digest,
        recommendations: [{ title: '<b>x</b>', slug: 's', firstAuthor: null, year: null }],
      },
      'https://x',
    );
    expect(t.html).toContain('&lt;b&gt;');
    expect(t.html).not.toContain('<b>x</b>');
  });

  it('leads the subject with opportunities when there is no reader engagement', () => {
    const t = engagementDigestTemplate(
      {
        ...digest,
        total: 2,
        reads: 0,
        downloads: 0,
        recommends: 0,
        topPublications: [],
        opportunities: [
          { title: 'Grant A', slug: 'a', type: 'grant' },
          { title: 'Conf B', slug: 'b', type: 'conference' },
        ],
      },
      'https://x',
    );
    expect(t.subject).toContain('2 new opportunities match');
    expect(t.subject).not.toContain('reader');
  });

  it('sends a quiet-week summary with all-time standing instead of nothing', () => {
    const t = engagementDigestTemplate(quietDigest, 'https://www.researchtrics.com');
    expect(t.subject).toBe('Your weekly research visibility summary');
    expect(t.text).toContain('where your work stands');
    expect(t.text).toContain('3 publications');
    expect(t.text).toContain('12 citations total');
    expect(t.text).toContain('Your most-read work');
    expect(t.text).toContain('On Engines — 120 reads');
    expect(t.text).toContain('/researchers/dr-ada'); // share-your-profile tip
    expect(t.html).toContain('Share your profile');
  });

  it('surfaces profile views and new citations', () => {
    const views = engagementDigestTemplate(
      { ...digest, reads: 0, downloads: 0, recommends: 1, profileViews: 7, topPublications: [] },
      'https://x',
    );
    expect(views.text).toContain('7 profile views');
    const cited = engagementDigestTemplate({ ...digest, citations: 3 }, 'https://x');
    expect(cited.subject).toContain('cited 3 times');
    expect(cited.text).toContain('3 new citations');
  });
});

describe('email provider selection', () => {
  it('defaults to console', () => {
    expect(emailProviderFromEnv({} as NodeJS.ProcessEnv)).toBeInstanceOf(ConsoleEmailProvider);
  });
  it('uses Resend when configured', () => {
    const p = emailProviderFromEnv({ EMAIL_PROVIDER: 'resend', EMAIL_API_KEY: 'k' } as NodeJS.ProcessEnv);
    expect(p).toBeInstanceOf(ResendEmailProvider);
  });
  it('Resend posts to the emails endpoint with a bearer token', async () => {
    let url = '';
    let auth = '';
    const fakeFetch = (async (u: string, init?: RequestInit) => {
      url = u;
      auth = String((init?.headers as Record<string, string>).authorization);
      return { ok: true };
    }) as unknown as typeof fetch;
    await new ResendEmailProvider({ apiKey: 'secret', from: 'a@b.c', fetchImpl: fakeFetch }).send({
      to: 'x@y.z',
      subject: 's',
      html: '<p>h</p>',
      text: 't',
    });
    expect(url).toContain('/emails');
    expect(auth).toBe('Bearer secret');
  });
});
