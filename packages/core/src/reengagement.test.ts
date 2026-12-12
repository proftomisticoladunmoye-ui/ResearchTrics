import { describe, it, expect } from 'vitest';
import { reengagementTemplate } from './reengagement';

describe('reengagementTemplate', () => {
  it('leads the subject with the strongest signal and summarizes activity', () => {
    const t = reengagementTemplate(
      { displayName: 'Dr Ada', reads: 12, citations: 2, profileViews: 5, recommendations: [] },
      'https://www.researchtrics.com',
    );
    expect(t.subject).toContain('cited'); // citations win the subject
    expect(t.text).toContain('12 reads, 2 new citations, 5 profile views');
    expect(t.text).toContain('/dashboard');
    expect(t.html).toContain('manage emails');
  });

  it('falls back to a discovery subject when only recommendations exist', () => {
    const t = reengagementTemplate(
      {
        displayName: 'Dr Ada',
        reads: 0,
        citations: 0,
        profileViews: 0,
        recommendations: [{ title: 'Visibility Metrics', slug: 'vm-1', firstAuthor: 'Dr Lee', year: 2025 }],
      },
      'https://x',
    );
    expect(t.subject).toContain('picked for you');
    expect(t.html).toContain('/publications/vm-1');
  });

  it('escapes HTML in recommended titles', () => {
    const t = reengagementTemplate(
      { displayName: 'Dr Ada', reads: 1, citations: 0, profileViews: 0, recommendations: [{ title: '<b>x</b>', slug: 's', firstAuthor: null, year: null }] },
      'https://x',
    );
    expect(t.html).toContain('&lt;b&gt;');
    expect(t.html).not.toContain('<b>x</b>');
  });
});
