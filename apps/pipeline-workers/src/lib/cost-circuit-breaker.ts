import type { Queue } from "bullmq";

export type PaidApiProvider = "llm_fast" | "llm_pro" | "embeddings" | "firecrawl";

export interface RedisSpendClient {
  incrbyfloat(key: string, increment: number): Promise<string | number>;
  expire(key: string, seconds: number): Promise<number>;
  get(key: string): Promise<string | null>;
  set(key: string, value: string, expiryMode: "EX", time: number): Promise<unknown>;
}

export interface DailyBudgetCapsUsd {
  llm_fast: number;
  llm_pro: number;
  embeddings: number;
  firecrawl: number;
}

export interface BudgetAlertPayload {
  severity: "WARNING" | "CRITICAL_CIRCUIT_TRIPPED";
  orgId: string;
  provider: PaidApiProvider;
  bstDate: string;
  currentSpendUsd: number;
  capUsd: number;
  ratio: number;
  message: string;
}

export interface CostCircuitBreakerOptions {
  redis: RedisSpendClient;
  capsByProvider?: Partial<DailyBudgetCapsUsd>;
  warnRatio?: number;
  ttlSeconds?: number;
  killSwitchEnabled?: boolean;
  onAlert?: (alert: BudgetAlertPayload) => Promise<void> | void;
  onPauseNonCriticalQueues?: (reason: string) => Promise<void> | void;
  nonCriticalQueues?: readonly Queue[];
}

export interface BudgetCheckResult {
  allowed: true;
  bstDate: string;
  provider: PaidApiProvider;
  currentSpendUsd: number;
  capUsd: number;
  ratio: number;
  warned: boolean;
}

export const BST_TIMEZONE = "Asia/Dhaka" as const;
export const SPEND_KEY_TTL_SECONDS = 48 * 60 * 60; // 48 hours
export const DEFAULT_WARN_RATIO = 0.8;

const DEFAULT_DAILY_CAPS_USD: DailyBudgetCapsUsd = {
  llm_fast: Number.parseFloat(process.env["DAILY_CAP_LLM_FAST_USD"] ?? "5.00"),
  llm_pro: Number.parseFloat(process.env["DAILY_CAP_LLM_PRO_USD"] ?? "10.00"),
  embeddings: Number.parseFloat(process.env["DAILY_CAP_EMBEDDINGS_USD"] ?? "2.00"),
  firecrawl: Number.parseFloat(process.env["DAILY_CAP_FIRECRAWL_USD"] ?? "5.00"),
};

const bstFormatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: BST_TIMEZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

export function getBstDateString(now: Date = new Date()): string {
  const parts = bstFormatter.formatToParts(now);
  const year = parts.find((p) => p.type === "year")?.value ?? "";
  const month = parts.find((p) => p.type === "month")?.value ?? "";
  const day = parts.find((p) => p.type === "day")?.value ?? "";
  return `${year}-${month}-${day}`;
}

export function buildSpendRedisKey(
  orgId: string,
  provider: PaidApiProvider,
  bstDate: string,
): string {
  return `budget:${orgId}:${provider}:${bstDate}`;
}

export class SpendCapExceededError extends Error {
  public readonly orgId: string;
  public readonly provider: PaidApiProvider;
  public readonly bstDate: string;
  public readonly currentSpendUsd: number;
  public readonly capUsd: number;

  constructor(params: {
    orgId: string;
    provider: PaidApiProvider;
    bstDate: string;
    currentSpendUsd: number;
    capUsd: number;
    reason?: string;
  }) {
    super(
      params.reason ??
        `[SpendCapExceededError] org=${params.orgId} provider=${params.provider} date=${params.bstDate} spend=$${params.currentSpendUsd.toFixed(4)} >= cap=$${params.capUsd.toFixed(4)}`,
    );
    this.name = "SpendCapExceededError";
    this.orgId = params.orgId;
    this.provider = params.provider;
    this.bstDate = params.bstDate;
    this.currentSpendUsd = params.currentSpendUsd;
    this.capUsd = params.capUsd;
  }
}

/**
 * Atomic Redis daily USD spend circuit breaker keyed by BST (`Asia/Dhaka`) date
 * with 48-hour TTL (`INCRBYFLOAT` + `EXPIRE`).
 * - Warns at `>= 80%`
 * - Trips breaker, pauses non-critical queues, and alerts Telegram at `>= 100%`
 * - Fails closed immediately when `KILL_SWITCH_ENABLED=true`
 */
export class CostCircuitBreaker {
  private readonly redis: RedisSpendClient;
  private readonly caps: DailyBudgetCapsUsd;
  private readonly warnRatio: number;
  private readonly ttlSeconds: number;
  private readonly killSwitchEnabled: boolean;
  private readonly onAlert: ((alert: BudgetAlertPayload) => Promise<void> | void) | undefined;
  private readonly onPauseNonCriticalQueues: ((reason: string) => Promise<void> | void) | undefined;
  private readonly nonCriticalQueues: readonly Queue[];

  constructor(options: CostCircuitBreakerOptions) {
    this.redis = options.redis;
    this.caps = {
      ...DEFAULT_DAILY_CAPS_USD,
      ...options.capsByProvider,
    };
    this.warnRatio = options.warnRatio ?? DEFAULT_WARN_RATIO;
    this.ttlSeconds = options.ttlSeconds ?? SPEND_KEY_TTL_SECONDS;
    this.killSwitchEnabled =
      options.killSwitchEnabled ?? process.env["KILL_SWITCH_ENABLED"] === "true";
    this.onAlert = options.onAlert;
    this.onPauseNonCriticalQueues = options.onPauseNonCriticalQueues;
    this.nonCriticalQueues = options.nonCriticalQueues ?? [];
  }

  public async recordSpend(
    orgId: string,
    provider: PaidApiProvider,
    costUsd: number,
    now: Date = new Date(),
  ): Promise<number> {
    if (!Number.isFinite(costUsd) || costUsd < 0) {
      throw new RangeError(`Invalid API costUsd: ${costUsd}`);
    }
    const bstDate = getBstDateString(now);
    const key = buildSpendRedisKey(orgId, provider, bstDate);
    const rawNewTotal = await this.redis.incrbyfloat(key, costUsd);
    await this.redis.expire(key, this.ttlSeconds);
    return typeof rawNewTotal === "number" ? rawNewTotal : Number.parseFloat(rawNewTotal);
  }

  public async getSpend(
    orgId: string,
    provider: PaidApiProvider,
    now: Date = new Date(),
  ): Promise<number> {
    const bstDate = getBstDateString(now);
    const key = buildSpendRedisKey(orgId, provider, bstDate);
    const raw = await this.redis.get(key);
    return raw ? Number.parseFloat(raw) : 0;
  }

  public async isTripped(
    orgId: string,
    provider: PaidApiProvider,
    now: Date = new Date(),
  ): Promise<boolean> {
    const bstDate = getBstDateString(now);
    const tripped = await this.redis.get(`circuit:tripped:${orgId}:${provider}:${bstDate}`);
    return tripped === "1";
  }

  private async pauseQueues(reason: string): Promise<void> {
    if (this.onPauseNonCriticalQueues) {
      await this.onPauseNonCriticalQueues(reason);
    }
    for (const queue of this.nonCriticalQueues) {
      await queue.pause();
    }
  }

  /**
   * Call BEFORE every paid LLM, embedding, or Firecrawl request.
   */
  public async assertWithinDailyBudget(
    orgId: string,
    provider: PaidApiProvider,
    estimatedCostUsd = 0,
    now: Date = new Date(),
  ): Promise<BudgetCheckResult> {
    const bstDate = getBstDateString(now);
    const capUsd = this.caps[provider];

    if (this.killSwitchEnabled) {
      const msg = `[KILL_SWITCH_ENABLED] Blocking ${provider} call for org=${orgId}`;
      await this.pauseQueues(msg);
      if (this.onAlert) {
        await this.onAlert({
          severity: "CRITICAL_CIRCUIT_TRIPPED",
          orgId,
          provider,
          bstDate,
          currentSpendUsd: 0,
          capUsd,
          ratio: 1,
          message: msg,
        });
      }
      throw new SpendCapExceededError({
        orgId,
        provider,
        bstDate,
        currentSpendUsd: 0,
        capUsd,
        reason: msg,
      });
    }

    const currentSpendUsd = await this.getSpend(orgId, provider, now);
    const projectedSpendUsd = currentSpendUsd + Math.max(0, estimatedCostUsd);
    const ratio = capUsd > 0 ? projectedSpendUsd / capUsd : 1;

    if (ratio >= 1) {
      const tripKey = `circuit:tripped:${orgId}:${provider}:${bstDate}`;
      const alreadyTripped = (await this.redis.get(tripKey)) === "1";
      await this.redis.set(tripKey, "1", "EX", this.ttlSeconds);

      const message = `Circuit breaker TRIPPED for org=${orgId} provider=${provider} on ${bstDate} BST ($${projectedSpendUsd.toFixed(4)} / $${capUsd.toFixed(2)})`;
      await this.pauseQueues(message);

      if (!alreadyTripped && this.onAlert) {
        await this.onAlert({
          severity: "CRITICAL_CIRCUIT_TRIPPED",
          orgId,
          provider,
          bstDate,
          currentSpendUsd: projectedSpendUsd,
          capUsd,
          ratio,
          message,
        });
      }

      throw new SpendCapExceededError({
        orgId,
        provider,
        bstDate,
        currentSpendUsd: projectedSpendUsd,
        capUsd,
      });
    }

    let warned = false;
    if (ratio >= this.warnRatio) {
      warned = true;
      const warnKey = `circuit:warned:${orgId}:${provider}:${bstDate}`;
      const alreadyWarned = (await this.redis.get(warnKey)) === "1";
      if (!alreadyWarned) {
        await this.redis.set(warnKey, "1", "EX", this.ttlSeconds);
        if (this.onAlert) {
          await this.onAlert({
            severity: "WARNING",
            orgId,
            provider,
            bstDate,
            currentSpendUsd: projectedSpendUsd,
            capUsd,
            ratio,
            message: `Daily budget warning (${Math.round(ratio * 100)}%) for org=${orgId} provider=${provider} on ${bstDate} BST ($${projectedSpendUsd.toFixed(4)} / $${capUsd.toFixed(2)})`,
          });
        }
      }
    }

    return {
      allowed: true,
      bstDate,
      provider,
      currentSpendUsd,
      capUsd,
      ratio,
      warned,
    };
  }
}
