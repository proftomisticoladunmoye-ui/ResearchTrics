import { randomBytes, createHash } from 'node:crypto';
import { prisma, type PrismaClient } from '@researchtrics/db';
import { currentPeriod } from './plans';

/**
 * Programmatic API keys (§premium API). The raw key is returned ONCE at
 * creation; only its SHA-256 hash is stored, so a leaked database never exposes
 * usable keys. Access and monthly limits are governed by the owner's plan
 * (see entitlementsFor / apiMonthlyLimit).
 */

const KEY_PREFIX = 'rtk_live_';

/** SHA-256 hex of a raw key — what we store and look up by. */
export function hashApiKey(raw: string): string {
  return createHash('sha256').update(raw.trim()).digest('hex');
}

export interface GeneratedKey {
  raw: string;
  prefix: string;
  keyHash: string;
}

/** Generate a fresh random key (pure; no DB). */
export function generateApiKey(): GeneratedKey {
  const raw = `${KEY_PREFIX}${randomBytes(24).toString('base64url')}`;
  return { raw, prefix: raw.slice(0, 16), keyHash: hashApiKey(raw) };
}

export interface CreatedApiKey {
  id: string;
  name: string;
  prefix: string;
  /** The full key — shown to the user exactly once. */
  key: string;
}

export async function createApiKey(
  researcherId: string,
  name: string,
  client: PrismaClient = prisma,
): Promise<CreatedApiKey> {
  const { raw, prefix, keyHash } = generateApiKey();
  const rec = await client.apiKey.create({
    data: { researcherId, name: name.trim().slice(0, 80) || 'API key', prefix, keyHash },
    select: { id: true, name: true, prefix: true },
  });
  return { id: rec.id, name: rec.name, prefix: rec.prefix, key: raw };
}

export interface ApiKeyInfo {
  id: string;
  name: string;
  prefix: string;
  createdAt: Date;
  lastUsedAt: Date | null;
  revoked: boolean;
}

export async function listApiKeys(
  researcherId: string,
  client: PrismaClient = prisma,
): Promise<ApiKeyInfo[]> {
  const rows = await client.apiKey.findMany({
    where: { researcherId },
    orderBy: { createdAt: 'desc' },
    select: { id: true, name: true, prefix: true, createdAt: true, lastUsedAt: true, revokedAt: true },
  });
  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    prefix: r.prefix,
    createdAt: r.createdAt,
    lastUsedAt: r.lastUsedAt,
    revoked: r.revokedAt != null,
  }));
}

/** Revoke a key the researcher owns. Returns false if nothing was revoked. */
export async function revokeApiKey(
  researcherId: string,
  id: string,
  client: PrismaClient = prisma,
): Promise<boolean> {
  const res = await client.apiKey.updateMany({
    where: { id, researcherId, revokedAt: null },
    data: { revokedAt: new Date() },
  });
  return res.count > 0;
}

export interface VerifiedKey {
  apiKeyId: string;
  researcherId: string;
}

/** Look up a raw key; returns null if unknown, malformed, or revoked. */
export async function verifyApiKey(
  raw: string | null | undefined,
  client: PrismaClient = prisma,
): Promise<VerifiedKey | null> {
  if (!raw || !raw.startsWith(KEY_PREFIX)) return null;
  const rec = await client.apiKey.findUnique({
    where: { keyHash: hashApiKey(raw) },
    select: { id: true, researcherId: true, revokedAt: true },
  });
  if (!rec || rec.revokedAt) return null;
  return { apiKeyId: rec.id, researcherId: rec.researcherId };
}

export async function getApiKeyUsage(
  apiKeyId: string,
  period: string = currentPeriod(),
  client: PrismaClient = prisma,
): Promise<number> {
  const row = await client.apiKeyUsage.findUnique({
    where: { apiKeyId_period: { apiKeyId, period } },
    select: { count: true },
  });
  return row?.count ?? 0;
}

/** Record one call (upsert-increment) and return the new count for this period. */
export async function incrementApiKeyUsage(
  apiKeyId: string,
  client: PrismaClient = prisma,
): Promise<number> {
  const period = currentPeriod();
  const row = await client.apiKeyUsage.upsert({
    where: { apiKeyId_period: { apiKeyId, period } },
    update: { count: { increment: 1 } },
    create: { apiKeyId, period, count: 1 },
    select: { count: true },
  });
  return row.count;
}

/** Fire-and-forget: stamp last-used (throttled by the caller if needed). */
export async function touchApiKey(apiKeyId: string, client: PrismaClient = prisma): Promise<void> {
  await client.apiKey.update({ where: { id: apiKeyId }, data: { lastUsedAt: new Date() } });
}
