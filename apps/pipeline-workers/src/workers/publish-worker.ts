import { makeJobId } from "../lib/idempotency.js";
import {
  DEFAULT_MIN_POST_INTERVAL_MINUTES,
  evaluatePublishPacing,
  recordPublishedTimestamp,
  type RedisPacerClient,
} from "../lib/publish-pacer.js";
import {
  publishFacebookPhoto,
  publishInstagramCarousel,
  publishInstagramSingle,
  publishThreadsPost,
  type MetaPublishResult,
  type MetaPublisherOptions,
} from "../publishers/meta-publisher.js";
import {
  ANALYTICS_SNAPSHOT_DELAYS_MS,
  type HarvestAnalyticsPayload,
  type PublishSocialPayload,
} from "../queues/registry.js";

export interface PublishJobRecord {
  id: string;
  org_id: string;
  generated_post_id: string;
  brand_id: string;
  platform: string;
  idempotency_key: string;
  status: "QUEUED" | "PUBLISHED" | "FAILED";
  external_post_id?: string | null;
  live_post_url?: string | null;
}

export interface PublishContentContext {
  minPostIntervalMinutes: number;
  externalAccountId: string;
  accessToken: string;
  caption: string;
  imageUrl: string;
  carouselImageUrls?: readonly string[];
}

export interface PublishSocialRepository {
  getJobByIdempotencyKey(idempotencyKey: string, orgId: string): Promise<PublishJobRecord | null>;
  getPublishContext(job: PublishJobRecord): Promise<PublishContentContext>;
  markJobPublished(params: {
    publishJobId: string;
    orgId: string;
    externalPostId: string;
    livePostUrl: string;
    publishedAtIso: string;
  }): Promise<void>;
  updateAdDeliveryLedgerUrls(params: {
    orgId: string;
    generatedPostId: string;
    platform: string;
    publishJobId: string;
    livePostUrl: string;
    publishedAtIso: string;
  }): Promise<void>;
}

export interface AnalyticsQueueProducer {
  add(
    name: string,
    data: HarvestAnalyticsPayload,
    opts: { jobId: string; delay: number },
  ): Promise<unknown>;
}

export interface PublishWorkerDeps {
  repo: PublishSocialRepository;
  redis: RedisPacerClient;
  analyticsQueue: AnalyticsQueueProducer;
  metaOptions?: MetaPublisherOptions;
  nowMsFn?: () => number;
  onDeferJob?: (delayMs: number, nextEligibleAtIso: string) => Promise<void> | void;
}

export type PublishSocialOutcome =
  | {
      status: "SKIPPED_ALREADY_PUBLISHED";
      publishJobId: string;
      livePostUrl: string | null;
    }
  | {
      status: "DEFERRED";
      publishJobId: string;
      delayMs: number;
      nextEligibleAtIso: string;
    }
  | {
      status: "PUBLISHED";
      publishJobId: string;
      externalPostId: string;
      livePostUrl: string;
      analyticsJobsScheduled: number;
      rateLimitHintMs: number | null;
    };

function resolvePlatformChannel(platform: string): "FACEBOOK" | "INSTAGRAM" | "THREADS" {
  const low = platform.toLowerCase();
  if (low.includes("fb") || low.includes("facebook")) return "FACEBOOK";
  if (low.includes("thread")) return "THREADS";
  return "INSTAGRAM";
}

/**
 * Execute a `publish-social` BullMQ job safely:
 * 1. Idempotency check (`publish_jobs.idempotency_key`) prevents duplicate publishes on crash retry.
 * 2. Anti-spam pacing (`brand.min_post_interval_minutes`, default 35 min) defers cleanly without dropping.
 * 3. Dispatches to Meta Graph publisher (FB Photo, IG Single, IG Carousel, or Threads).
 * 4. Persists `publish_jobs` PUBLISHED state, updates matching `ad_delivery_ledger.live_post_url`,
 *    and schedules delayed `harvest-analytics` jobs at `+2h`, `+24h`, and `+48h`.
 */
export async function processPublishSocialJob(
  payload: PublishSocialPayload,
  deps: PublishWorkerDeps,
): Promise<PublishSocialOutcome> {
  const job = await deps.repo.getJobByIdempotencyKey(payload.idempotency_key, payload.org_id);
  if (!job) {
    throw new Error(`publish_job not found for idempotency_key=${payload.idempotency_key}`);
  }

  // Idempotency guard: never call Meta twice if already published before a worker restart.
  if (job.status === "PUBLISHED") {
    return {
      status: "SKIPPED_ALREADY_PUBLISHED",
      publishJobId: job.id,
      livePostUrl: job.live_post_url ?? null,
    };
  }

  const ctx = await deps.repo.getPublishContext(job);
  const minInterval = ctx.minPostIntervalMinutes || DEFAULT_MIN_POST_INTERVAL_MINUTES;
  const nowMs = (deps.nowMsFn ?? Date.now)();

  const pacing = await evaluatePublishPacing(
    deps.redis,
    job.brand_id,
    job.platform,
    minInterval,
    nowMs,
  );
  if (!pacing.allowed && pacing.nextEligibleAtIso) {
    await deps.onDeferJob?.(pacing.delayMs, pacing.nextEligibleAtIso);
    return {
      status: "DEFERRED",
      publishJobId: job.id,
      delayMs: pacing.delayMs,
      nextEligibleAtIso: pacing.nextEligibleAtIso,
    };
  }

  const channel = resolvePlatformChannel(job.platform);
  let publishResult: MetaPublishResult;

  if (channel === "FACEBOOK") {
    publishResult = await publishFacebookPhoto(
      {
        pageId: ctx.externalAccountId,
        accessToken: ctx.accessToken,
        imageUrl: ctx.imageUrl,
        caption: ctx.caption,
      },
      deps.metaOptions,
    );
  } else if (channel === "THREADS") {
    publishResult = await publishThreadsPost(
      {
        threadsUserId: ctx.externalAccountId,
        accessToken: ctx.accessToken,
        text: ctx.caption,
        imageUrl: ctx.imageUrl,
      },
      deps.metaOptions,
    );
  } else if (ctx.carouselImageUrls && ctx.carouselImageUrls.length >= 4) {
    publishResult = await publishInstagramCarousel(
      {
        igUserId: ctx.externalAccountId,
        accessToken: ctx.accessToken,
        imageUrls: ctx.carouselImageUrls,
        caption: ctx.caption,
      },
      deps.metaOptions,
    );
  } else {
    publishResult = await publishInstagramSingle(
      {
        igUserId: ctx.externalAccountId,
        accessToken: ctx.accessToken,
        imageUrl: ctx.imageUrl,
        caption: ctx.caption,
      },
      deps.metaOptions,
    );
  }

  const publishedAtMs = (deps.nowMsFn ?? Date.now)();
  const publishedAtIso = new Date(publishedAtMs).toISOString();

  await recordPublishedTimestamp(
    deps.redis,
    job.brand_id,
    job.platform,
    publishedAtMs,
    minInterval,
  );
  await deps.repo.markJobPublished({
    publishJobId: job.id,
    orgId: job.org_id,
    externalPostId: publishResult.externalPostId,
    livePostUrl: publishResult.livePostUrl,
    publishedAtIso,
  });
  await deps.repo.updateAdDeliveryLedgerUrls({
    orgId: job.org_id,
    generatedPostId: job.generated_post_id,
    platform: job.platform,
    publishJobId: job.id,
    livePostUrl: publishResult.livePostUrl,
    publishedAtIso,
  });

  const windows: ReadonlyArray<"2H" | "24H" | "48H"> = ["2H", "24H", "48H"];
  for (const snapshotWindow of windows) {
    const jobId = makeJobId("analytics", [job.id, snapshotWindow]);
    await deps.analyticsQueue.add(
      `snapshot-${snapshotWindow}`,
      {
        org_id: job.org_id,
        publish_job_id: job.id,
        snapshot_window: snapshotWindow,
        correlation_id: payload.correlation_id,
      },
      {
        jobId,
        delay: ANALYTICS_SNAPSHOT_DELAYS_MS[snapshotWindow],
      },
    );
  }

  return {
    status: "PUBLISHED",
    publishJobId: job.id,
    externalPostId: publishResult.externalPostId,
    livePostUrl: publishResult.livePostUrl,
    analyticsJobsScheduled: windows.length,
    rateLimitHintMs: publishResult.rateLimitHintMs,
  };
}
