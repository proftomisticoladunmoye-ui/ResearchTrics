import { describe, it, expect } from 'vitest';
import { hashApiKey, generateApiKey } from './api-keys';

describe('api-keys', () => {
  it('hashApiKey is a stable sha256 hex and trims input', () => {
    const h = hashApiKey('rtk_live_abc');
    expect(h).toMatch(/^[0-9a-f]{64}$/);
    expect(hashApiKey('  rtk_live_abc  ')).toBe(h);
  });

  it('generateApiKey yields a prefixed key whose stored hash matches', () => {
    const k = generateApiKey();
    expect(k.raw.startsWith('rtk_live_')).toBe(true);
    expect(k.prefix).toBe(k.raw.slice(0, 16));
    expect(k.keyHash).toBe(hashApiKey(k.raw));
    expect(k.prefix).not.toBe(k.raw); // prefix is a safe display fragment, not the secret
  });

  it('generates unique keys', () => {
    expect(generateApiKey().raw).not.toBe(generateApiKey().raw);
  });
});
