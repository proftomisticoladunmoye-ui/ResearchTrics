import { describe, it, expect } from 'vitest';
import { newsletterTemplate, newsletterSponsorFromEnv, type NewsletterHighlight } from './subscriber';

const highlights: NewsletterHighlight[] = [
  { title: 'On Engines', url: 'https://www.researchtrics.com/research-bulletin/on-engines-1', meta: '9 reads' },
];

describe('newsletterSponsorFromEnv', () => {
  it('returns a sponsor when title, body and an http(s) URL are set', () => {
    const s = newsletterSponsorFromEnv({
      NEWSLETTER_SPONSOR_TITLE: 'Acme Editing',
      NEWSLETTER_SPONSOR_BODY: 'Fast, affordable manuscript editing.',
      NEWSLETTER_SPONSOR_URL: 'https://acme.example/editing',
    });
    expect(s).toEqual({
      title: 'Acme Editing',
      body: 'Fast, affordable manuscript editing.',
      url: 'https://acme.example/editing',
      cta: 'Learn more',
    });
  });

  it('is null when any required field is missing', () => {
    expect(newsletterSponsorFromEnv({})).toBeNull();
    expect(
      newsletterSponsorFromEnv({ NEWSLETTER_SPONSOR_TITLE: 'X', NEWSLETTER_SPONSOR_BODY: 'Y' }),
    ).toBeNull();
  });

  it('rejects a non-http(s) URL (no javascript:/data: links)', () => {
    expect(
      newsletterSponsorFromEnv({
        NEWSLETTER_SPONSOR_TITLE: 'X',
        NEWSLETTER_SPONSOR_BODY: 'Y',
        NEWSLETTER_SPONSOR_URL: 'javascript:alert(1)',
      }),
    ).toBeNull();
  });
});

describe('newsletterTemplate sponsor slot', () => {
  it('omits the sponsor block when no sponsor is given', () => {
    const t = newsletterTemplate(highlights, 'https://www.researchtrics.com', 'https://u/1');
    expect(t.html).not.toContain('Sponsored');
    expect(t.text).not.toContain('Sponsored');
  });

  it('renders a clearly-labelled, escaped sponsor block when given one', () => {
    const t = newsletterTemplate(highlights, 'https://www.researchtrics.com', 'https://u/1', {
      title: 'Acme & Co',
      body: 'Editing <for> researchers',
      url: 'https://acme.example/editing',
      cta: 'Get 10% off',
    });
    expect(t.html).toContain('Sponsored');
    expect(t.html).toContain('Acme &amp; Co');
    expect(t.html).toContain('Editing &lt;for&gt; researchers');
    expect(t.html).toContain('https://acme.example/editing');
    expect(t.html).toContain('Get 10% off');
    expect(t.text).toContain('Sponsored');
    expect(t.text).toContain('Acme & Co');
  });
});
