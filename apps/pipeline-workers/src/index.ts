import path from "node:path";
import { fileURLToPath } from "node:url";
import { Worker, type ConnectionOptions } from "bullmq";
import { Redis } from "ioredis";
import { CostCircuitBreaker } from "./lib/cost-circuit-breaker.js";
import { createJobLogger, logger } from "./lib/logger.js";
import {
  QUEUE_NAMES,
  QUEUE_SPECS,
  closeQueueBundle,
  createQueueBundle,
  routeFailedJobToDlq,
  type QueueName,
} from "./queues/registry.js";

export * from "./lib/logger.js";
export * from "./lib/idempotency.js";
export * from "./lib/cost-circuit-breaker.js";
export * from "./lib/embeddings.js";
export * from "./lib/fact-extractor.js";
export * from "./lib/numeric-guard.js";
export * from "./lib/publish-pacer.js";
export * from "./lib/risk-gate.js";
export * from "./lib/visual-waterfall.js";
export * from "./prompts/editorial-rewriter.js";
export * from "./prompts/fact-auditor.js";
export * from "./publishers/types.js";
export * from "./publishers/meta-publisher.js";
export * from "./publishers/telegram-channel-publisher.js";
export * from "./publishers/linkedin-publisher.js";
export * from "./publishers/x-publisher.js";
export * from "./publishers/registry.js";
export * from "./security/token-vault.js";
export * from "./security/token-rotation-worker.js";
export * from "./queues/registry.js";
export * from "./telegram/operator-bot.js";
export * from "./workers/ingest-worker.js";
export * from "./workers/cluster-worker.js";
export * from "./workers/editorial-worker.js";
export * from "./workers/fact-audit-worker.js";
export * from "./workers/render-orchestrator-worker.js";
export * from "./workers/publish-worker.js";
export * from "./workers/analytics-worker.js";
export * from "./workers/watchdog.js";

export const PIPELINE_WORKERS_PACKAGE = "@newspulse/pipeline-workers" as const;

export interface PipelineRuntimeHandle {
  redis: Redis;
  queues: ReturnType<typeof createQueueBundle>;
  workers: Worker[];
  circuitBreaker: CostCircuitBreaker;
  shutdown: (signal: string) => Promise<void>;
}

/**
 * Create an `ioredis` client configured strictly for BullMQ (`maxRetriesPerRequest: null`).
 */
export function createRedisConnection(redisUrl?: string): Redis {
  const url = redisUrl ?? process.env["REDIS_URL"] ?? "redis://127.0.0.1:6379";
  return new Redis(url, {
    maxRetriesPerRequest: null,
    enableReadyCheck: true,
    lazyConnect: false,
  });
}

/**
 * Start the BullMQ worker runtime across all registered queues with graceful
 * `SIGINT`/`SIGTERM` draining so in-flight jobs finish before closing Redis.
 */
export async function startPipelineWorkers(redisUrl?: string): Promise<PipelineRuntimeHandle> {
  const redis = createRedisConnection(redisUrl);
  await redis.ping();

  const connection = redis as unknown as ConnectionOptions;
  const queues = createQueueBundle(connection);

  const nonCriticalQueues = Object.values(QUEUE_SPECS)
    .filter((spec) => spec.nonCritical)
    .map((spec) => queues[spec.name]);

  const circuitBreaker = new CostCircuitBreaker({
    redis,
    nonCriticalQueues,
    onAlert: (alert) => {
      logger.warn({ alert }, alert.message);
    },
  });

  const workers: Worker[] = [];
  const queueNames = Object.values(QUEUE_NAMES) as QueueName[];

  for (const queueName of queueNames) {
    const spec = QUEUE_SPECS[queueName];
    const worker = new Worker(
      queueName,
      async (job) => {
        const jobLog = createJobLogger({
          queue: queueName,
          ...(job.id !== undefined ? { job_id: String(job.id) } : {}),
        });
        jobLog.info({ stage: "noop-foundation-ready" }, "Worker skeleton processed job");
        return { ok: true, queue: queueName };
      },
      {
        connection,
        concurrency: spec.concurrency,
        ...(spec.limiter ? { limiter: spec.limiter } : {}),
      },
    );

    worker.on("failed", (job, err) => {
      if (!job || queueName === QUEUE_NAMES.DEAD_LETTER) return;
      const maxAttempts = job.opts.attempts ?? 1;
      void routeFailedJobToDlq(
        queues[QUEUE_NAMES.DEAD_LETTER],
        {
          queue: queueName,
          jobId: String(job.id ?? "unknown"),
          attemptsMade: job.attemptsMade,
          maxAttempts,
          payload: job.data,
          error: err,
        },
        (dlqPayload) => {
          logger.error({ dlq: dlqPayload }, "Job exhausted retries and routed to dead-letter");
        },
      );
    });

    workers.push(worker);
  }

  let shuttingDown = false;
  const shutdown = async (signal: string): Promise<void> => {
    if (shuttingDown) return;
    shuttingDown = true;
    logger.info({ signal }, "Graceful shutdown initiated; draining active BullMQ jobs");

    await Promise.all(workers.map((w) => w.close()));
    await closeQueueBundle(queues);
    await redis.quit();
    logger.info({ signal }, "Graceful shutdown complete");
  };

  logger.info(
    { queues: queueNames.length },
    "NewsPulse pipeline-workers connected to Redis and ready",
  );

  return { redis, queues, workers, circuitBreaker, shutdown };
}

const isDirectEntry =
  process.argv[1] !== undefined &&
  path.resolve(fileURLToPath(import.meta.url)) === path.resolve(process.argv[1]);

if (isDirectEntry) {
  startPipelineWorkers()
    .then((runtime) => {
      const handleSignal = (signal: string) => {
        runtime
          .shutdown(signal)
          .then(() => process.exit(0))
          .catch((err: unknown) => {
            logger.error({ err, signal }, "Error during graceful shutdown");
            process.exit(1);
          });
      };
      process.once("SIGTERM", () => handleSignal("SIGTERM"));
      process.once("SIGINT", () => handleSignal("SIGINT"));
    })
    .catch((err: unknown) => {
      logger.error({ err }, "Failed to start pipeline-workers");
      process.exit(1);
    });
}
