import pino from "pino";
import { describe, expect, it } from "vitest";
import {
  ANALYTICS_SNAPSHOT_DELAYS_MS,
  ANTI_SPAM_BRAND_DELAY_MS,
  CostCircuitBreaker,
  EMERGENCY_SPONSOR_KILL_PRIORITY,
  LOG_REDACTION_PATHS,
  QUEUE_NAMES,
  QUEUE_SPECS,
  SPEND_KEY_TTL_SECONDS,
  SpendCapExceededError,
  buildSpendRedisKey,
  createJobLogger,
  createRootLogger,
  getBstDateString,
  makeJobId,
  routeFailedJobToDlq,
  type BudgetAlertPayload,
  type DeadLetterPayload,
  type RedisSpendClient,
} from "./index.js";

class FakeRedisSpendClient implements RedisSpendClient {
  public readonly store = new Map<string, string>();
  public readonly ttls = new Map<string, number>();

  public async incrbyfloat(key: string, increment: number): Promise<string> {
    const prev = Number.parseFloat(this.store.get(key) ?? "0");
    const next = prev + increment;
    const str = String(next);
    this.store.set(key, str);
    return str;
  }

  public async expire(key: string, seconds: number): Promise<number> {
    this.ttls.set(key, seconds);
    return 1;
  }

  public async get(key: string): Promise<string | null> {
    return this.store.get(key) ?? null;
  }

  public async set(key: string, value: string, expiryMode: "EX", time: number): Promise<string> {
    this.store.set(key, value);
    if (expiryMode === "EX") {
      this.ttls.set(key, time);
    }
    return "OK";
  }
}

describe("idempotency.makeJobId", () => {
  it("produces deterministic, BullMQ-safe SHA-256 jobIds without colons", () => {
    const a = makeJobId("render", ["draft-1", "ig_magazine_4_5_v2", "2.4.0", "hash-abc"]);
    const b = makeJobId("render", ["draft-1", "ig_magazine_4_5_v2", "2.4.0", "hash-abc"]);
    const c = makeJobId("publish", ["draft-1", "ig_magazine_4_5_v2", "2.4.0", "hash-abc"]);
    const d = makeJobId("render", ["draft-2", "ig_magazine_4_5_v2", "2.4.0", "hash-abc"]);

    expect(a).toBe(b);
    expect(a).not.toBe(c);
    expect(a).not.toBe(d);
    expect(a).not.toContain(":");
    expect(a.startsWith("render-")).toBe(true);
  });
});

describe("CostCircuitBreaker", () => {
  it("tracks BST-keyed spend atomically with 48h TTL, warns at 80%, and trips at 100%", async () => {
    const redis = new FakeRedisSpendClient();
    const alerts: BudgetAlertPayload[] = [];
    const pauseReasons: string[] = [];

    const breaker = new CostCircuitBreaker({
      redis,
      capsByProvider: { llm_pro: 10.0 },
      warnRatio: 0.8,
      onAlert: (alert) => {
        alerts.push(alert);
      },
      onPauseNonCriticalQueues: (reason) => {
        pauseReasons.push(reason);
      },
    });

    const beforeMidnightUtc = new Date("2026-12-20T17:59:59Z");
    const afterMidnightUtc = new Date("2026-12-20T18:00:00Z");
    expect(getBstDateString(beforeMidnightUtc)).toBe("2026-12-20");
    expect(getBstDateString(afterMidnightUtc)).toBe("2026-12-21");

    const now = new Date("2026-12-21T06:00:00Z");
    await breaker.recordSpend("org-1", "llm_pro", 8.2, now);

    const spendKey = buildSpendRedisKey("org-1", "llm_pro", "2026-12-21");
    expect(redis.ttls.get(spendKey)).toBe(SPEND_KEY_TTL_SECONDS);

    // 82% -> allowed, warning emitted once
    const warnCheck = await breaker.assertWithinDailyBudget("org-1", "llm_pro", 0, now);
    expect(warnCheck.allowed).toBe(true);
    expect(warnCheck.warned).toBe(true);
    expect(alerts).toHaveLength(1);
    expect(alerts[0]?.severity).toBe("WARNING");

    // Repeated check at 82% does not spam duplicate warnings
    await breaker.assertWithinDailyBudget("org-1", "llm_pro", 0, now);
    expect(alerts).toHaveLength(1);

    // Push past 100% -> trips circuit breaker, pauses non-critical queues, fires CRITICAL alert
    await breaker.recordSpend("org-1", "llm_pro", 2.0, now);
    await expect(breaker.assertWithinDailyBudget("org-1", "llm_pro", 0, now)).rejects.toThrow(
      SpendCapExceededError,
    );
    expect(await breaker.isTripped("org-1", "llm_pro", now)).toBe(true);
    expect(pauseReasons.length).toBeGreaterThanOrEqual(1);
    expect(alerts.at(-1)?.severity).toBe("CRITICAL_CIRCUIT_TRIPPED");
  });

  it("fails closed immediately when KILL_SWITCH_ENABLED is true", async () => {
    const redis = new FakeRedisSpendClient();
    const breaker = new CostCircuitBreaker({
      redis,
      killSwitchEnabled: true,
    });
    await expect(breaker.assertWithinDailyBudget("org-1", "llm_fast")).rejects.toThrow(
      /KILL_SWITCH_ENABLED/,
    );
  });
});

describe("Queue Registry & DLQ Routing", () => {
  it("defines all 9 queues with strict concurrency, 35-min anti-spam, and +2h/+24h/+48h delays", () => {
    expect(Object.keys(QUEUE_SPECS)).toHaveLength(9);
    expect(QUEUE_SPECS[QUEUE_NAMES.RESOLVE_VISUAL_AND_RENDER].concurrency).toBe(2);
    expect(QUEUE_SPECS[QUEUE_NAMES.CLUSTER_ARTICLES].concurrency).toBe(5);
    expect(QUEUE_SPECS[QUEUE_NAMES.GENERATE_EDITORIAL].concurrency).toBe(3);
    expect(QUEUE_SPECS[QUEUE_NAMES.GENERATE_EDITORIAL].limiter).toBeTruthy();
    expect(QUEUE_SPECS[QUEUE_NAMES.PUBLISH_SOCIAL].antiSpamDelayMs).toBe(ANTI_SPAM_BRAND_DELAY_MS);
    expect(ANTI_SPAM_BRAND_DELAY_MS).toBe(35 * 60 * 1000);
    expect(EMERGENCY_SPONSOR_KILL_PRIORITY).toBe(1);
    expect(ANALYTICS_SNAPSHOT_DELAYS_MS["2H"]).toBe(2 * 60 * 60 * 1000);
    expect(ANALYTICS_SNAPSHOT_DELAYS_MS["24H"]).toBe(24 * 60 * 60 * 1000);
    expect(ANALYTICS_SNAPSHOT_DELAYS_MS["48H"]).toBe(48 * 60 * 60 * 1000);
  });

  it("routes exhausted jobs to dead-letter with full payload, stack trace, and alert", async () => {
    const added: Array<{ name: string; data: DeadLetterPayload; jobId?: string }> = [];
    const alerted: DeadLetterPayload[] = [];
    const fakeDlq = {
      async add(name: string, data: DeadLetterPayload, opts?: { jobId?: string }) {
        added.push({ name, data, ...(opts?.jobId ? { jobId: opts.jobId } : {}) });
        return { id: opts?.jobId ?? "1" };
      },
    };

    // Non-exhausted retry -> NOT routed to DLQ yet
    const skipped = await routeFailedJobToDlq(fakeDlq, {
      queue: QUEUE_NAMES.CLUSTER_ARTICLES,
      jobId: "job-1",
      attemptsMade: 2,
      maxAttempts: 4,
      payload: { raw_article_id: "art-1" },
      error: new Error("temporary network timeout"),
    });
    expect(skipped).toBe(false);
    expect(added).toHaveLength(0);

    // Exhausted retry -> routed to DLQ + Telegram alert triggered
    const routed = await routeFailedJobToDlq(
      fakeDlq,
      {
        queue: QUEUE_NAMES.CLUSTER_ARTICLES,
        jobId: "job-1",
        attemptsMade: 4,
        maxAttempts: 4,
        payload: { raw_article_id: "art-1" },
        error: new Error("permanent embedding schema failure"),
        correlationId: "corr-99",
      },
      (payload) => {
        alerted.push(payload);
      },
    );
    expect(routed).toBe(true);
    expect(added).toHaveLength(1);
    expect(added[0]?.data.failed_queue).toBe("cluster-articles");
    expect(added[0]?.data.original_payload).toEqual({ raw_article_id: "art-1" });
    expect(added[0]?.data.stack_trace).toContain("permanent embedding schema failure");
    expect(alerted).toHaveLength(1);
  });
});

describe("Pino structured logger redaction", () => {
  it("redacts secrets/API keys automatically while keeping correlation fields", () => {
    const lines: string[] = [];
    const dest = {
      write(chunk: string) {
        lines.push(chunk);
        return true;
      },
    };
    const root = createRootLogger({ level: "info" });
    // Rebind using a child is not enough to swap Pino destination; verify via pino stream API.
    expect(root.bindings()).toMatchObject({ service: "@newspulse/pipeline-workers" });

    const testLog = createJobLogger(
      { correlation_id: "corr-1", org_id: "org-1", cluster_id: "cl-1", job_id: "job-1" },
      root,
    );
    expect(testLog.bindings()).toMatchObject({
      correlation_id: "corr-1",
      org_id: "org-1",
      cluster_id: "cl-1",
      job_id: "job-1",
    });

    const redacting = pino(
      {
        level: "info",
        redact: { paths: [...LOG_REDACTION_PATHS], censor: "[Redacted]" },
      },
      dest,
    );
    redacting.info(
      { apiKey: "redacted-test-key", token: "redacted-test-tok", ok: true },
      "redaction-check",
    );
    const serialized = lines.join("");
    expect(serialized).toContain("[Redacted]");
    expect(serialized).not.toContain("redacted-test-key");
    expect(serialized).not.toContain("redacted-test-tok");
    expect(serialized).toContain('"ok":true');
  });
});
