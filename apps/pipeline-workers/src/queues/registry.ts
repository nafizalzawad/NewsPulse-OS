import { Queue, type JobsOptions, type ConnectionOptions } from "bullmq";
import { ANTI_SPAM_BRAND_DELAY_MS, makeJobId } from "../lib/idempotency.js";

export const QUEUE_NAMES = {
  INGEST_SOURCES: "ingest-sources",
  CLUSTER_ARTICLES: "cluster-articles",
  GENERATE_EDITORIAL: "generate-editorial",
  FACT_AUDIT_AND_RISK: "fact-audit-and-risk",
  RESOLVE_VISUAL_AND_RENDER: "resolve-visual-and-render",
  AD_HOT_RERENDER: "ad-hot-rerender",
  PUBLISH_SOCIAL: "publish-social",
  HARVEST_ANALYTICS: "harvest-analytics",
  DEAD_LETTER: "dead-letter",
} as const;

export type QueueName = (typeof QUEUE_NAMES)[keyof typeof QUEUE_NAMES];

export const EMERGENCY_SPONSOR_KILL_PRIORITY = 1;
export const NORMAL_HOT_RERENDER_PRIORITY = 5;

export const ANALYTICS_SNAPSHOT_DELAYS_MS = {
  "2H": 2 * 60 * 60 * 1000,
  "24H": 24 * 60 * 60 * 1000,
  "48H": 48 * 60 * 60 * 1000,
} as const;

export interface IngestSourcesPayload {
  org_id: string;
  source_id: string;
  priority: "HIGH" | "NORMAL";
  correlation_id: string;
}

export interface ClusterArticlesPayload {
  org_id: string;
  raw_article_id: string;
  correlation_id: string;
}

export interface GenerateEditorialPayload {
  org_id: string;
  cluster_id: string;
  brand_id: string;
  correlation_id: string;
}

export interface FactAuditAndRiskPayload {
  org_id: string;
  cluster_id: string;
  generated_post_id: string;
  correlation_id: string;
}

export interface ResolveVisualAndRenderPayload {
  org_id: string;
  cluster_id: string;
  generated_post_id: string;
  brand_id: string;
  correlation_id: string;
}

export interface AdHotRerenderPayload {
  org_id: string;
  draft_id: string;
  event_type: string;
  advertiser_id?: string;
  flight_id?: string;
  correlation_id: string;
}

export interface PublishSocialPayload {
  org_id: string;
  generated_post_id: string;
  brand_id: string;
  platform: string;
  idempotency_key: string;
  correlation_id: string;
}

export interface HarvestAnalyticsPayload {
  org_id: string;
  publish_job_id: string;
  snapshot_window: "2H" | "24H" | "48H";
  correlation_id: string;
}

export interface DeadLetterPayload {
  failed_queue: QueueName;
  failed_job_id: string;
  attempts_made: number;
  max_attempts: number;
  error_message: string;
  stack_trace: string;
  original_payload: unknown;
  failed_at_utc: string;
  correlation_id?: string;
}

export interface QueuePayloadMap {
  [QUEUE_NAMES.INGEST_SOURCES]: IngestSourcesPayload;
  [QUEUE_NAMES.CLUSTER_ARTICLES]: ClusterArticlesPayload;
  [QUEUE_NAMES.GENERATE_EDITORIAL]: GenerateEditorialPayload;
  [QUEUE_NAMES.FACT_AUDIT_AND_RISK]: FactAuditAndRiskPayload;
  [QUEUE_NAMES.RESOLVE_VISUAL_AND_RENDER]: ResolveVisualAndRenderPayload;
  [QUEUE_NAMES.AD_HOT_RERENDER]: AdHotRerenderPayload;
  [QUEUE_NAMES.PUBLISH_SOCIAL]: PublishSocialPayload;
  [QUEUE_NAMES.HARVEST_ANALYTICS]: HarvestAnalyticsPayload;
  [QUEUE_NAMES.DEAD_LETTER]: DeadLetterPayload;
}

export interface QueueSpec {
  name: QueueName;
  concurrency: number;
  defaultJobOptions: JobsOptions;
  limiter?: { max: number; duration: number };
  cronPattern?: string;
  antiSpamDelayMs?: number;
  nonCritical?: boolean;
}

export const QUEUE_SPECS: Readonly<Record<QueueName, QueueSpec>> = {
  [QUEUE_NAMES.INGEST_SOURCES]: {
    name: QUEUE_NAMES.INGEST_SOURCES,
    concurrency: 2,
    cronPattern: "*/10 * * * *",
    nonCritical: true,
    defaultJobOptions: {
      attempts: 3,
      backoff: { type: "exponential", delay: 10_000 },
      removeOnComplete: { count: 200 },
      removeOnFail: { count: 500 },
    },
  },
  [QUEUE_NAMES.CLUSTER_ARTICLES]: {
    name: QUEUE_NAMES.CLUSTER_ARTICLES,
    concurrency: 5,
    nonCritical: true,
    defaultJobOptions: {
      attempts: 4,
      backoff: { type: "exponential", delay: 5_000 },
      removeOnComplete: { count: 500 },
      removeOnFail: { count: 500 },
    },
  },
  [QUEUE_NAMES.GENERATE_EDITORIAL]: {
    name: QUEUE_NAMES.GENERATE_EDITORIAL,
    concurrency: 3,
    limiter: { max: 30, duration: 60_000 },
    nonCritical: true,
    defaultJobOptions: {
      attempts: 3,
      backoff: { type: "exponential", delay: 15_000 },
      removeOnComplete: { count: 500 },
      removeOnFail: { count: 500 },
    },
  },
  [QUEUE_NAMES.FACT_AUDIT_AND_RISK]: {
    name: QUEUE_NAMES.FACT_AUDIT_AND_RISK,
    concurrency: 3,
    nonCritical: true,
    defaultJobOptions: {
      attempts: 3,
      backoff: { type: "exponential", delay: 8_000 },
      removeOnComplete: { count: 500 },
      removeOnFail: { count: 500 },
    },
  },
  [QUEUE_NAMES.RESOLVE_VISUAL_AND_RENDER]: {
    name: QUEUE_NAMES.RESOLVE_VISUAL_AND_RENDER,
    // Strictly aligned with ChromiumBrowserPool semaphore (MAX_CONCURRENT_RENDERS = 2).
    concurrency: 2,
    nonCritical: false,
    defaultJobOptions: {
      attempts: 3,
      backoff: { type: "exponential", delay: 10_000 },
      removeOnComplete: { count: 500 },
      removeOnFail: { count: 500 },
    },
  },
  [QUEUE_NAMES.AD_HOT_RERENDER]: {
    name: QUEUE_NAMES.AD_HOT_RERENDER,
    concurrency: 2,
    nonCritical: false,
    defaultJobOptions: {
      priority: NORMAL_HOT_RERENDER_PRIORITY,
      attempts: 3,
      backoff: { type: "exponential", delay: 3_000 },
      removeOnComplete: { count: 500 },
      removeOnFail: { count: 500 },
    },
  },
  [QUEUE_NAMES.PUBLISH_SOCIAL]: {
    name: QUEUE_NAMES.PUBLISH_SOCIAL,
    concurrency: 2,
    antiSpamDelayMs: ANTI_SPAM_BRAND_DELAY_MS,
    nonCritical: false,
    defaultJobOptions: {
      attempts: 4,
      backoff: { type: "exponential", delay: 30_000 },
      removeOnComplete: { count: 1000 },
      removeOnFail: { count: 1000 },
    },
  },
  [QUEUE_NAMES.HARVEST_ANALYTICS]: {
    name: QUEUE_NAMES.HARVEST_ANALYTICS,
    concurrency: 2,
    nonCritical: true,
    defaultJobOptions: {
      attempts: 3,
      backoff: { type: "exponential", delay: 60_000 },
      removeOnComplete: { count: 1000 },
      removeOnFail: { count: 500 },
    },
  },
  [QUEUE_NAMES.DEAD_LETTER]: {
    name: QUEUE_NAMES.DEAD_LETTER,
    concurrency: 1,
    nonCritical: false,
    defaultJobOptions: {
      attempts: 1,
      removeOnComplete: { count: 5000 },
      removeOnFail: false,
    },
  },
};

export type QueueBundle = {
  [K in QueueName]: Queue<QueuePayloadMap[K]>;
};

export function createQueueBundle(connection: ConnectionOptions): QueueBundle {
  return {
    [QUEUE_NAMES.INGEST_SOURCES]: new Queue(QUEUE_NAMES.INGEST_SOURCES, {
      connection,
      defaultJobOptions: QUEUE_SPECS[QUEUE_NAMES.INGEST_SOURCES].defaultJobOptions,
    }),
    [QUEUE_NAMES.CLUSTER_ARTICLES]: new Queue(QUEUE_NAMES.CLUSTER_ARTICLES, {
      connection,
      defaultJobOptions: QUEUE_SPECS[QUEUE_NAMES.CLUSTER_ARTICLES].defaultJobOptions,
    }),
    [QUEUE_NAMES.GENERATE_EDITORIAL]: new Queue(QUEUE_NAMES.GENERATE_EDITORIAL, {
      connection,
      defaultJobOptions: QUEUE_SPECS[QUEUE_NAMES.GENERATE_EDITORIAL].defaultJobOptions,
    }),
    [QUEUE_NAMES.FACT_AUDIT_AND_RISK]: new Queue(QUEUE_NAMES.FACT_AUDIT_AND_RISK, {
      connection,
      defaultJobOptions: QUEUE_SPECS[QUEUE_NAMES.FACT_AUDIT_AND_RISK].defaultJobOptions,
    }),
    [QUEUE_NAMES.RESOLVE_VISUAL_AND_RENDER]: new Queue(QUEUE_NAMES.RESOLVE_VISUAL_AND_RENDER, {
      connection,
      defaultJobOptions: QUEUE_SPECS[QUEUE_NAMES.RESOLVE_VISUAL_AND_RENDER].defaultJobOptions,
    }),
    [QUEUE_NAMES.AD_HOT_RERENDER]: new Queue(QUEUE_NAMES.AD_HOT_RERENDER, {
      connection,
      defaultJobOptions: QUEUE_SPECS[QUEUE_NAMES.AD_HOT_RERENDER].defaultJobOptions,
    }),
    [QUEUE_NAMES.PUBLISH_SOCIAL]: new Queue(QUEUE_NAMES.PUBLISH_SOCIAL, {
      connection,
      defaultJobOptions: QUEUE_SPECS[QUEUE_NAMES.PUBLISH_SOCIAL].defaultJobOptions,
    }),
    [QUEUE_NAMES.HARVEST_ANALYTICS]: new Queue(QUEUE_NAMES.HARVEST_ANALYTICS, {
      connection,
      defaultJobOptions: QUEUE_SPECS[QUEUE_NAMES.HARVEST_ANALYTICS].defaultJobOptions,
    }),
    [QUEUE_NAMES.DEAD_LETTER]: new Queue(QUEUE_NAMES.DEAD_LETTER, {
      connection,
      defaultJobOptions: QUEUE_SPECS[QUEUE_NAMES.DEAD_LETTER].defaultJobOptions,
    }),
  };
}

export interface DlqTargetQueue {
  add(name: string, data: DeadLetterPayload, opts?: JobsOptions): Promise<unknown>;
}

export interface FailedJobSnapshot {
  queue: QueueName;
  jobId: string;
  attemptsMade: number;
  maxAttempts: number;
  payload: unknown;
  error: Error;
  correlationId?: string;
}

/**
 * Route exhausted BullMQ jobs (attemptsMade >= maxAttempts) to `dead-letter`
 * with full payload, stack trace, and optional Telegram operator alert callback.
 */
export async function routeFailedJobToDlq(
  dlqQueue: DlqTargetQueue,
  snapshot: FailedJobSnapshot,
  onTelegramAlert?: (payload: DeadLetterPayload) => Promise<void> | void,
): Promise<boolean> {
  if (snapshot.attemptsMade < snapshot.maxAttempts) {
    return false;
  }

  const dlqPayload: DeadLetterPayload = {
    failed_queue: snapshot.queue,
    failed_job_id: snapshot.jobId,
    attempts_made: snapshot.attemptsMade,
    max_attempts: snapshot.maxAttempts,
    error_message: snapshot.error.message,
    stack_trace: snapshot.error.stack ?? "",
    original_payload: snapshot.payload,
    failed_at_utc: new Date().toISOString(),
    ...(snapshot.correlationId !== undefined ? { correlation_id: snapshot.correlationId } : {}),
  };

  const dlqJobId = makeJobId("dlq", [snapshot.queue, snapshot.jobId, snapshot.attemptsMade]);
  await dlqQueue.add("exhausted-job", dlqPayload, { jobId: dlqJobId });

  if (onTelegramAlert) {
    await onTelegramAlert(dlqPayload);
  }
  return true;
}

/**
 * Schedule delayed analytics snapshots at `+2h`, `+24h`, and `+48h` post-publish.
 */
export async function scheduleAnalyticsSnapshots(
  analyticsQueue: Queue<HarvestAnalyticsPayload>,
  params: { orgId: string; publishJobId: string; correlationId: string },
): Promise<void> {
  const windows: ReadonlyArray<"2H" | "24H" | "48H"> = ["2H", "24H", "48H"];
  for (const snapshotWindow of windows) {
    const jobId = makeJobId("analytics", [params.publishJobId, snapshotWindow]);
    await analyticsQueue.add(
      `snapshot-${snapshotWindow}`,
      {
        org_id: params.orgId,
        publish_job_id: params.publishJobId,
        snapshot_window: snapshotWindow,
        correlation_id: params.correlationId,
      },
      {
        jobId,
        delay: ANALYTICS_SNAPSHOT_DELAYS_MS[snapshotWindow],
      },
    );
  }
}

export async function closeQueueBundle(bundle: QueueBundle): Promise<void> {
  await Promise.all(Object.values(bundle).map((queue) => queue.close()));
}
