import { Worker, Queue, type Job } from 'bullmq';
import IORedis from 'ioredis';
import pino from 'pino';
import { syncOjsSource } from '@researchtrics/integration-ojs';
import {
  runDiscovery,
  runDiscoveryWithWorks,
  createDiscoveryProvider,
  expireOpportunities,
  ingestOpportunities,
  notifyOpportunityMatches,
  createOpportunityProvider,
  precomputeProfileSummaries,
  refreshCitationCounts,
  sendEngagementDigests,
  sendWeeklyNewsletter,
  sendOnboardingDrip,
  sendMilestoneEmails,
  sendReengagementEmails,
  emailProviderFromEnv,
  setEmailProvider,
  type DiscoveryProviderName,
  type DiscoveryQuery,
  type OpportunitySourceName,
} from '@researchtrics/core';

// Wire the real email transport (Resend when configured, else console).
setEmailProvider(emailProviderFromEnv());

/** Parse a DISCOVERY_SEED string like "country:UG" / "ror:https://…" / "topic:malaria". */
function parseSeed(seed: string): DiscoveryQuery {
  const i = seed.indexOf(':');
  const key = (i === -1 ? seed : seed.slice(0, i)).trim().toLowerCase();
  const value = (i === -1 ? '' : seed.slice(i + 1)).trim();
  const limit = Number(process.env.DISCOVERY_LIMIT ?? 25);
  const q: DiscoveryQuery = { limit } as DiscoveryQuery;
  if (key === 'country') (q as Record<string, unknown>).country = value;
  else if (key === 'ror') (q as Record<string, unknown>).rorId = value;
  else if (key === 'orcid') (q as Record<string, unknown>).orcid = value;
  else if (key === 'topic') (q as Record<string, unknown>).topic = value;
  else if (key === 'institution') (q as Record<string, unknown>).institution = value;
  return q;
}
import { QUEUES, defaultJobOptions } from './queues';

const logger = pino({
  level: process.env.LOG_LEVEL ?? (process.env.NODE_ENV === 'production' ? 'info' : 'debug'),
});

const redisUrl = process.env.REDIS_URL ?? 'redis://localhost:6379';

// BullMQ workers require maxRetriesPerRequest: null on the connection.
const connection = new IORedis(redisUrl, { maxRetriesPerRequest: null });

/**
 * Phase 1 worker: proves the queue infrastructure end-to-end with a health
 * queue. Integration/RVM/AI processors are registered in later phases.
 */
const healthQueue = new Queue(QUEUES.systemHealth, { connection, defaultJobOptions });

const healthWorker = new Worker(
  QUEUES.systemHealth,
  async (job: Job) => {
    logger.info({ jobId: job.id, name: job.name }, 'Processing health job');
    return { ok: true, at: new Date().toISOString() };
  },
  { connection, concurrency: 2 },
);

healthWorker.on('ready', () => logger.info('Worker ready; listening for jobs'));
healthWorker.on('failed', (job, err) =>
  logger.error({ jobId: job?.id, err }, 'Job failed'),
);
healthWorker.on('error', (err) => logger.error({ err }, 'Worker error'));

/** OJS sync processor (Spec §12, §73). Runs a full idempotent harvest. */
const ojsWorker = new Worker(
  QUEUES.ojsSync,
  async (job: Job<{ ojsSourceId: string }>) => {
    logger.info({ jobId: job.id, ojsSourceId: job.data.ojsSourceId }, 'Starting OJS sync');
    const result = await syncOjsSource(job.data.ojsSourceId, { kind: 'scheduled' });
    logger.info({ jobId: job.id, ...result }, 'OJS sync finished');
    return result;
  },
  { connection, concurrency: 1 },
);
ojsWorker.on('failed', (job, err) => logger.error({ jobId: job?.id, err }, 'OJS sync failed'));

/**
 * Researcher discovery processor (Discovery Engine §23, §52). Large discovery
 * campaigns run here — never inside a web request. Live providers join the
 * polite pool via env-configured mailto; the offline fixture provider needs no
 * config.
 */
const discoveryWorker = new Worker(
  QUEUES.discoveryRun,
  async (job: Job<{ provider: DiscoveryProviderName; query: DiscoveryQuery; actorId?: string | null }>) => {
    const { provider, query, actorId } = job.data;
    logger.info({ jobId: job.id, provider, query }, 'Starting discovery run');
    const instance = createDiscoveryProvider(provider, {
      openalex: { baseUrl: process.env.OPENALEX_BASE_URL, mailto: process.env.OPENALEX_MAILTO, apiKey: process.env.OPENALEX_API_KEY },
      crossref: { baseUrl: process.env.CROSSREF_BASE_URL, mailto: process.env.CROSSREF_MAILTO },
    });
    const summary = await runDiscovery({ provider: instance, query, actorId: actorId ?? null });
    logger.info({ jobId: job.id, ...summary, candidates: summary.candidates.length }, 'Discovery run finished');
    return summary;
  },
  { connection, concurrency: 1 },
);
discoveryWorker.on('failed', (job, err) => logger.error({ jobId: job?.id, err }, 'Discovery run failed'));

// Opportunity lifecycle: auto-close listings past their deadline (Spec §85).
const opportunityQueue = new Queue(QUEUES.opportunityExpire, { connection, defaultJobOptions });
const opportunityWorker = new Worker(
  QUEUES.opportunityExpire,
  async (job: Job) => {
    const result = await expireOpportunities();
    logger.info({ jobId: job.id, ...result }, 'Opportunity expiry sweep complete');
    return result;
  },
  { connection, concurrency: 1 },
);
opportunityWorker.on('failed', (job, err) =>
  logger.error({ jobId: job?.id, err }, 'Opportunity expiry failed'),
);

// Opportunity ingestion from legitimate sources (Spec §20). Gated: a real
// source only runs when OPPORTUNITY_INGEST_SOURCES lists it (terms reviewed).
const ingestQueue = new Queue(QUEUES.opportunityIngest, { connection, defaultJobOptions });
const ingestWorker = new Worker(
  QUEUES.opportunityIngest,
  async (job: Job<{ source: OpportunitySourceName; keyword?: string; rows?: number }>) => {
    const { source, keyword, rows } = job.data;
    const provider = createOpportunityProvider(source, {
      grantsGov: { baseUrl: process.env.GRANTS_GOV_BASE_URL },
      euFunding: { baseUrl: process.env.EU_FUNDING_BASE_URL },
      wikicfp: { category: process.env.WIKICFP_CATEGORY },
    });
    const result = await ingestOpportunities(provider, { keyword, rows });
    logger.info({ jobId: job.id, ...result }, 'Opportunity ingestion complete');
    return result;
  },
  { connection, concurrency: 1 },
);
ingestWorker.on('failed', (job, err) =>
  logger.error({ jobId: job?.id, err }, 'Opportunity ingestion failed'),
);

// Federation-first population: discover researchers from OpenAlex for a
// configured seed, then enrich each with their works. Gated on DISCOVERY_SEED.
const discoveryIngestQueue = new Queue(QUEUES.discoveryIngest, { connection, defaultJobOptions });
const discoveryIngestWorker = new Worker(
  QUEUES.discoveryIngest,
  async (job: Job<{ seed: string }>) => {
    const query = parseSeed(job.data.seed);
    const provider = createDiscoveryProvider('openalex', {
      openalex: { mailto: process.env.OPENALEX_MAILTO },
    });
    const summary = await runDiscoveryWithWorks(
      { provider, query, actorId: null },
      { worksPerResearcher: Number(process.env.DISCOVERY_WORKS ?? 25), mailto: process.env.OPENALEX_MAILTO },
    );
    logger.info(
      { jobId: job.id, discovered: summary.discovered, created: summary.created, enriched: summary.researchersEnriched, works: summary.worksCreated },
      'Discovery ingestion complete',
    );
    return summary;
  },
  { connection, concurrency: 1 },
);
discoveryIngestWorker.on('failed', (job, err) =>
  logger.error({ jobId: job?.id, err }, 'Discovery ingestion failed'),
);

// Weekly engagement email digests (§41). Gated on EMAIL_DIGESTS_ENABLED; needs a
// real email transport (EMAIL_PROVIDER=resend) to actually deliver.
const emailDigestQueue = new Queue(QUEUES.emailDigest, { connection, defaultJobOptions });
const emailDigestWorker = new Worker(
  QUEUES.emailDigest,
  async (job: Job) => {
    const result = await sendEngagementDigests(Number(process.env.EMAIL_DIGEST_DAYS ?? 7));
    logger.info({ jobId: job.id, ...result }, 'Engagement digests sent');
    return result;
  },
  { connection, concurrency: 1 },
);
emailDigestWorker.on('failed', (job, err) =>
  logger.error({ jobId: job?.id, err }, 'Engagement digest job failed'),
);

// Weekly subscriber newsletter (retention engine, §41): "Research Visibility
// Weekly" to every opted-in subscriber — the platform's most-read research.
// Gated on NEWSLETTER_ENABLED; needs a real email transport to deliver.
const newsletterQueue = new Queue(QUEUES.newsletter, { connection, defaultJobOptions });
const newsletterWorker = new Worker(
  QUEUES.newsletter,
  async (job: Job) => {
    const result = await sendWeeklyNewsletter();
    logger.info({ jobId: job.id, ...result }, 'Weekly newsletter sent');
    return result;
  },
  { connection, concurrency: 1 },
);
newsletterWorker.on('failed', (job, err) =>
  logger.error({ jobId: job?.id, err }, 'Weekly newsletter job failed'),
);

// Onboarding drip (retention engine, §41): the "how to use ResearchTrics"
// sequence for newly-registered researchers. Daily; gated on
// ONBOARDING_DRIP_ENABLED; needs a real email transport.
const onboardingQueue = new Queue(QUEUES.onboardingDrip, { connection, defaultJobOptions });
const onboardingWorker = new Worker(
  QUEUES.onboardingDrip,
  async (job: Job) => {
    const result = await sendOnboardingDrip();
    logger.info({ jobId: job.id, ...result }, 'Onboarding drip sent');
    return result;
  },
  { connection, concurrency: 1 },
);
onboardingWorker.on('failed', (job, err) =>
  logger.error({ jobId: job?.id, err }, 'Onboarding drip job failed'),
);

// Milestone emails (retention engine, §41): real-time "your work was read N
// times / cited / profile viewed" hooks. Daily; gated on MILESTONE_EMAILS_ENABLED.
const milestonesQueue = new Queue(QUEUES.milestones, { connection, defaultJobOptions });
const milestonesWorker = new Worker(
  QUEUES.milestones,
  async (job: Job) => {
    const result = await sendMilestoneEmails();
    logger.info({ jobId: job.id, ...result }, 'Milestone emails sent');
    return result;
  },
  { connection, concurrency: 1 },
);
milestonesWorker.on('failed', (job, err) =>
  logger.error({ jobId: job?.id, err }, 'Milestone emails job failed'),
);

// Re-engagement / win-back emails (retention engine, §41): reach researchers who
// have gone dormant with a "what you missed + recommended reading" summary.
// Daily; gated on REENGAGEMENT_EMAILS_ENABLED. Sent at most once per dormancy
// spell, only when there's something worth saying.
const reengagementQueue = new Queue(QUEUES.reengagement, { connection, defaultJobOptions });
const reengagementWorker = new Worker(
  QUEUES.reengagement,
  async (job: Job) => {
    const result = await sendReengagementEmails({
      dormantDays: Number(process.env.REENGAGEMENT_DORMANT_DAYS ?? 30),
      limit: Number(process.env.REENGAGEMENT_BATCH ?? 200),
    });
    logger.info({ jobId: job.id, ...result }, 'Re-engagement emails sent');
    return result;
  },
  { connection, concurrency: 1 },
);
reengagementWorker.on('failed', (job, err) =>
  logger.error({ jobId: job?.id, err }, 'Re-engagement emails job failed'),
);

// Opportunity matching notifications (§41): match registered researchers to newly
// ingested opportunities and notify them (bell + folded into the weekly digest).
// Always on — it is grounded in the researcher's own interests and idempotent.
const opportunityMatchQueue = new Queue(QUEUES.opportunityMatch, { connection, defaultJobOptions });
const opportunityMatchWorker = new Worker(
  QUEUES.opportunityMatch,
  async (job: Job) => {
    const result = await notifyOpportunityMatches({
      perResearcher: Number(process.env.OPPORTUNITY_MATCH_PER_RESEARCHER ?? 5),
    });
    logger.info({ jobId: job.id, ...result }, 'Opportunity match notifications complete');
    return result;
  },
  { connection, concurrency: 1 },
);
opportunityMatchWorker.on('failed', (job, err) =>
  logger.error({ jobId: job?.id, err }, 'Opportunity matching failed'),
);

// Background AI profile summaries (§29, §48). Precomputes grounded overviews so
// profile pages never call an LLM on request, and any external-provider cost
// (e.g. OpenRouter) is paid once per refresh. Gated on AI_SUMMARIES_ENABLED so
// it only runs when the operator opts in and has an AI provider configured.
const aiSummariesQueue = new Queue(QUEUES.aiSummaries, { connection, defaultJobOptions });
const aiSummariesWorker = new Worker(
  QUEUES.aiSummaries,
  async (job: Job) => {
    const result = await precomputeProfileSummaries({
      limit: Number(process.env.AI_SUMMARIES_BATCH ?? 50),
      staleAfterDays: Number(process.env.AI_SUMMARIES_STALE_DAYS ?? 30),
    });
    logger.info({ jobId: job.id, ...result }, 'AI profile summaries refreshed');
    return result;
  },
  { connection, concurrency: 1 },
);
aiSummariesWorker.on('failed', (job, err) =>
  logger.error({ jobId: job?.id, err }, 'AI profile summaries job failed'),
);

// Citation-count refresh (§33). Re-pulls current cited_by_count from OpenAlex
// for known works whose stored count is missing/stale, so on-platform citation
// totals track the live scholarly graph instead of freezing at import time.
const citationQueue = new Queue(QUEUES.citationUpdate, { connection, defaultJobOptions });
const citationWorker = new Worker(
  QUEUES.citationUpdate,
  async (job: Job) => {
    const result = await refreshCitationCounts({
      limit: Number(process.env.CITATION_REFRESH_BATCH ?? 200),
      staleAfterDays: Number(process.env.CITATION_REFRESH_STALE_DAYS ?? 7),
      mailto: process.env.OPENALEX_MAILTO,
    });
    logger.info({ jobId: job.id, ...result }, 'Citation counts refreshed');
    return result;
  },
  { connection, concurrency: 1 },
);
citationWorker.on('failed', (job, err) =>
  logger.error({ jobId: job?.id, err }, 'Citation refresh job failed'),
);

async function bootstrap(): Promise<void> {
  logger.info({ redisUrl: redisUrl.replace(/:[^:@/]*@/, ':****@') }, 'Starting ResearchTrics worker');
  // Enqueue a self-check so the pipeline is exercised on boot.
  await healthQueue.add('boot-check', { source: 'bootstrap' }).catch((err) => {
    logger.warn({ err }, 'Could not enqueue boot-check (is Redis up?)');
  });
  // Sweep expired opportunities now, then hourly (idempotent, deduped by jobId).
  await opportunityQueue.add('sweep', {}).catch(() => {});
  await opportunityQueue
    .add('sweep', {}, { repeat: { every: 60 * 60 * 1000 }, jobId: 'opportunity-expire-hourly' })
    .catch((err) => logger.warn({ err }, 'Could not schedule opportunity expiry'));

  // Schedule ingestion only for sources explicitly enabled (terms reviewed),
  // e.g. OPPORTUNITY_INGEST_SOURCES="grants_gov". Runs daily per source.
  const enabled = (process.env.OPPORTUNITY_INGEST_SOURCES ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean) as OpportunitySourceName[];
  for (const source of enabled) {
    // Run once now (repeatable jobs don't fire immediately), then daily.
    await ingestQueue
      .add('ingest', { source, rows: 100 })
      .catch((err) => logger.warn({ err, source }, 'Could not enqueue initial ingestion'));
    await ingestQueue
      .add(
        'ingest',
        { source, rows: 100 },
        { repeat: { every: 24 * 60 * 60 * 1000 }, jobId: `opportunity-ingest-${source}` },
      )
      .catch((err) => logger.warn({ err, source }, 'Could not schedule opportunity ingestion'));
    logger.info({ source }, 'Opportunity ingestion scheduled (immediate + daily)');
  }

  // Federation-first discovery: DISCOVERY_SEED is a comma-separated list so the
  // graph fills GLOBALLY (multiple countries / institutions / topics), each seed
  // run now + daily. Jobs process serially (concurrency 1), so many seeds are safe.
  const seeds = (process.env.DISCOVERY_SEED ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  for (const [i, seed] of seeds.entries()) {
    await discoveryIngestQueue.add('discover', { seed }).catch(() => {});
    await discoveryIngestQueue
      .add('discover', { seed }, { repeat: { every: 24 * 60 * 60 * 1000 }, jobId: `discovery-ingest-${i}` })
      .catch((err) => logger.warn({ err, seed }, 'Could not schedule discovery ingestion'));
  }
  if (seeds.length) logger.info({ seeds }, 'Global discovery ingestion scheduled (immediate + daily)');

  // Weekly engagement digests, when enabled.
  if (process.env.EMAIL_DIGESTS_ENABLED === 'true') {
    await emailDigestQueue
      .add('digest', {}, { repeat: { every: 7 * 24 * 60 * 60 * 1000 }, jobId: 'email-digest-weekly' })
      .catch((err) => logger.warn({ err }, 'Could not schedule email digests'));
    logger.info('Weekly engagement digests scheduled');
  }

  // Weekly subscriber newsletter, when enabled (needs a real email transport).
  if (process.env.NEWSLETTER_ENABLED === 'true') {
    await newsletterQueue
      .add('newsletter', {}, { repeat: { every: 7 * 24 * 60 * 60 * 1000 }, jobId: 'newsletter-weekly' })
      .catch((err) => logger.warn({ err }, 'Could not schedule newsletter'));
    logger.info('Weekly subscriber newsletter scheduled');
  }

  // Onboarding drip, when enabled — runs daily; the module itself only emails a
  // stage when it's due AND still incomplete.
  if (process.env.ONBOARDING_DRIP_ENABLED === 'true') {
    await onboardingQueue.add('drip', {}).catch(() => {});
    await onboardingQueue
      .add('drip', {}, { repeat: { every: 24 * 60 * 60 * 1000 }, jobId: 'onboarding-drip-daily' })
      .catch((err) => logger.warn({ err }, 'Could not schedule onboarding drip'));
    logger.info('Onboarding drip scheduled (immediate + daily)');
  }

  // Milestone emails, when enabled — daily; the first run per researcher
  // backfills historical totals silently, then only genuine new crossings email.
  if (process.env.MILESTONE_EMAILS_ENABLED === 'true') {
    await milestonesQueue.add('milestones', {}).catch(() => {});
    await milestonesQueue
      .add('milestones', {}, { repeat: { every: 24 * 60 * 60 * 1000 }, jobId: 'milestones-daily' })
      .catch((err) => logger.warn({ err }, 'Could not schedule milestone emails'));
    logger.info('Milestone emails scheduled (immediate + daily)');
  }

  // Re-engagement / win-back emails, when enabled — daily; the module only emails
  // a dormant researcher once per spell and only when there's activity or a
  // recommendation to show.
  if (process.env.REENGAGEMENT_EMAILS_ENABLED === 'true') {
    await reengagementQueue.add('reengage', {}).catch(() => {});
    await reengagementQueue
      .add('reengage', {}, { repeat: { every: 24 * 60 * 60 * 1000 }, jobId: 'reengagement-daily' })
      .catch((err) => logger.warn({ err }, 'Could not schedule re-engagement emails'));
    logger.info('Re-engagement emails scheduled (immediate + daily)');
  }

  // Opportunity match notifications: run once now (repeatable jobs don't fire
  // immediately), then daily so new listings reach matched researchers promptly.
  await opportunityMatchQueue.add('match', {}).catch(() => {});
  await opportunityMatchQueue
    .add('match', {}, { repeat: { every: 24 * 60 * 60 * 1000 }, jobId: 'opportunity-match-daily' })
    .catch((err) => logger.warn({ err }, 'Could not schedule opportunity matching'));
  logger.info('Opportunity match notifications scheduled (immediate + daily)');

  // Background AI profile summaries, when enabled (needs an AI provider set).
  if (process.env.AI_SUMMARIES_ENABLED === 'true') {
    await aiSummariesQueue.add('refresh', {}).catch(() => {});
    await aiSummariesQueue
      .add('refresh', {}, { repeat: { every: 24 * 60 * 60 * 1000 }, jobId: 'ai-summaries-daily' })
      .catch((err) => logger.warn({ err }, 'Could not schedule AI summaries'));
    logger.info('AI profile summaries scheduled (immediate + daily)');
  }

  // Citation-count refresh: run once now, then daily. Enabled by default since it
  // only calls the free OpenAlex API; set CITATION_REFRESH_ENABLED=false to skip.
  if (process.env.CITATION_REFRESH_ENABLED !== 'false') {
    await citationQueue.add('refresh', {}).catch(() => {});
    await citationQueue
      .add('refresh', {}, { repeat: { every: 24 * 60 * 60 * 1000 }, jobId: 'citation-refresh-daily' })
      .catch((err) => logger.warn({ err }, 'Could not schedule citation refresh'));
    logger.info('Citation-count refresh scheduled (immediate + daily)');
  }
}

async function shutdown(signal: string): Promise<void> {
  logger.info({ signal }, 'Shutting down worker');
  await healthWorker.close();
  await ojsWorker.close();
  await discoveryWorker.close();
  await opportunityWorker.close();
  await ingestWorker.close();
  await discoveryIngestWorker.close();
  await emailDigestWorker.close();
  await newsletterWorker.close();
  await onboardingWorker.close();
  await milestonesWorker.close();
  await reengagementWorker.close();
  await opportunityMatchWorker.close();
  await aiSummariesWorker.close();
  await citationWorker.close();
  await healthQueue.close();
  await opportunityQueue.close();
  await ingestQueue.close();
  await discoveryIngestQueue.close();
  await emailDigestQueue.close();
  await newsletterQueue.close();
  await onboardingQueue.close();
  await milestonesQueue.close();
  await reengagementQueue.close();
  await opportunityMatchQueue.close();
  await aiSummariesQueue.close();
  await citationQueue.close();
  await connection.quit();
  process.exit(0);
}

process.on('SIGTERM', () => void shutdown('SIGTERM'));
process.on('SIGINT', () => void shutdown('SIGINT'));

void bootstrap();
