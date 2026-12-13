import { type NextRequest } from 'next/server';
import {
  verifyApiKey,
  getResearcherPlan,
  entitlementsFor,
  getApiKeyUsage,
  incrementApiKeyUsage,
  touchApiKey,
  unauthorized,
  rateLimited,
} from '@researchtrics/core';

function extractKey(req: NextRequest): string | null {
  const auth = req.headers.get('authorization');
  if (auth && auth.toLowerCase().startsWith('bearer ')) return auth.slice(7).trim();
  return req.headers.get('x-api-key');
}

/**
 * Authenticate and meter an API-key request for the public API. Throws
 * `unauthorized` for a bad/missing/revoked key and `rateLimited` (429) once the
 * owner's monthly limit is reached. On success it records one call and returns
 * the owning researcher + key id.
 */
export async function requireApiKey(
  req: NextRequest,
): Promise<{ researcherId: string; apiKeyId: string }> {
  const verified = await verifyApiKey(extractKey(req));
  if (!verified) throw unauthorized('Invalid or missing API key');

  const { plan } = await getResearcherPlan(verified.researcherId);
  const limit = entitlementsFor(plan).apiMonthlyLimit;
  const used = await getApiKeyUsage(verified.apiKeyId);
  if (used >= limit) {
    throw rateLimited('Monthly API limit reached — upgrade your plan for a higher limit');
  }

  await incrementApiKeyUsage(verified.apiKeyId);
  void touchApiKey(verified.apiKeyId).catch(() => {});
  return verified;
}
