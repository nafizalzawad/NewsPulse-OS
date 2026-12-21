export const DEFAULT_MIN_POST_INTERVAL_MINUTES = 35;
export const DEFAULT_RATE_LIMIT_BACKOFF_MS = 60_000;
export const MAX_RATE_LIMIT_BACKOFF_MS = 15 * 60_000;

export interface RedisPacerClient {
  get(key: string): Promise<string | null>;
  set(key: string, value: string, expiryMode: "EX", seconds: number): Promise<unknown>;
}

export interface PacingEvaluationResult {
  allowed: boolean;
  delayMs: number;
  lastPublishedAtMs: number | null;
  nextEligibleAtIso: string | null;
}

export class MetaRateLimitError extends Error {
  public readonly statusCode: number;
  public readonly retryAfterMs: number;

  constructor(message: string, retryAfterMs: number, statusCode = 429) {
    super(message);
    this.name = "MetaRateLimitError";
    this.statusCode = statusCode;
    this.retryAfterMs = retryAfterMs;
  }
}

/**
 * Deterministic Redis key scoped per `(brand_id, platform)` for anti-spam spacing.
 * Note: colon-free separator `-` aligns with repo Redis key conventions.
 */
export function makePublishPacerKey(brandId: string, platform: string): string {
  const cleanBrand = brandId.trim().replace(/[^a-zA-Z0-9_-]+/g, "-");
  const cleanPlatform = platform
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, "-");
  return `publish-pacer-${cleanBrand}-${cleanPlatform}`;
}

/**
 * Evaluate whether `(brand_id, platform)` may publish now under `minPostIntervalMinutes`.
 * Never drops posts — returns exact `delayMs` so BullMQ defers cleanly to `last + interval`.
 */
export async function evaluatePublishPacing(
  redis: RedisPacerClient,
  brandId: string,
  platform: string,
  minPostIntervalMinutes: number = DEFAULT_MIN_POST_INTERVAL_MINUTES,
  nowMs: number = Date.now(),
): Promise<PacingEvaluationResult> {
  const safeMinutes = Math.max(1, minPostIntervalMinutes);
  const intervalMs = safeMinutes * 60 * 1000;
  const raw = await redis.get(makePublishPacerKey(brandId, platform));
  const lastMs = raw !== null ? Number.parseInt(raw, 10) : NaN;

  if (!Number.isFinite(lastMs) || lastMs <= 0) {
    return {
      allowed: true,
      delayMs: 0,
      lastPublishedAtMs: null,
      nextEligibleAtIso: null,
    };
  }

  const elapsed = nowMs - lastMs;
  if (elapsed >= intervalMs) {
    return {
      allowed: true,
      delayMs: 0,
      lastPublishedAtMs: lastMs,
      nextEligibleAtIso: null,
    };
  }

  const delayMs = intervalMs - elapsed;
  return {
    allowed: false,
    delayMs,
    lastPublishedAtMs: lastMs,
    nextEligibleAtIso: new Date(nowMs + delayMs).toISOString(),
  };
}

/**
 * Record last successful publish timestamp for `(brand_id, platform)` in Redis.
 */
export async function recordPublishedTimestamp(
  redis: RedisPacerClient,
  brandId: string,
  platform: string,
  publishedAtMs: number = Date.now(),
  minPostIntervalMinutes: number = DEFAULT_MIN_POST_INTERVAL_MINUTES,
): Promise<void> {
  const ttlSeconds = Math.max(3600, Math.ceil(minPostIntervalMinutes * 60 * 2));
  await redis.set(makePublishPacerKey(brandId, platform), String(publishedAtMs), "EX", ttlSeconds);
}

interface UsageEntry {
  call_count?: number;
  total_time?: number;
  total_cputime?: number;
  estimated_time_to_regain_access?: number;
}

function getHeaderCaseInsensitive(headers: Headers | undefined, name: string): string | null {
  if (!headers) return null;
  return headers.get(name) ?? headers.get(name.toLowerCase());
}

function computeJitteredMs(baseMs: number, randomFn: () => number): number {
  const bounded = Math.min(MAX_RATE_LIMIT_BACKOFF_MS, Math.max(1000, baseMs));
  const jitter = Math.round(bounded * 0.2 * Math.max(0, Math.min(1, randomFn())));
  return Math.min(MAX_RATE_LIMIT_BACKOFF_MS, bounded + jitter);
}

/**
 * Parse Meta Graph API rate-limit headers (`Retry-After`, `X-Business-Use-Case-Usage`,
 * `X-App-Usage`) and return a safe jittered delay in milliseconds.
 */
export function parseMetaRateLimitDelayMs(
  headers: Headers | undefined,
  fallbackMs: number = DEFAULT_RATE_LIMIT_BACKOFF_MS,
  randomFn: () => number = Math.random,
): number {
  const retryAfterRaw = getHeaderCaseInsensitive(headers, "retry-after");
  if (retryAfterRaw && /^\d+$/.test(retryAfterRaw.trim())) {
    const seconds = Number.parseInt(retryAfterRaw.trim(), 10);
    return computeJitteredMs(seconds * 1000, randomFn);
  }

  const businessHeader = getHeaderCaseInsensitive(headers, "x-business-use-case-usage");
  if (businessHeader) {
    try {
      const parsed = JSON.parse(businessHeader) as Record<string, UsageEntry[]>;
      let maxMinutes = 0;
      let nearCap = false;
      for (const entries of Object.values(parsed)) {
        if (!Array.isArray(entries)) continue;
        for (const entry of entries) {
          if (
            typeof entry.estimated_time_to_regain_access === "number" &&
            entry.estimated_time_to_regain_access > maxMinutes
          ) {
            maxMinutes = entry.estimated_time_to_regain_access;
          }
          if (
            (entry.call_count ?? 0) >= 90 ||
            (entry.total_time ?? 0) >= 90 ||
            (entry.total_cputime ?? 0) >= 90
          ) {
            nearCap = true;
          }
        }
      }
      if (maxMinutes > 0) {
        return computeJitteredMs(maxMinutes * 60_000, randomFn);
      }
      if (nearCap) {
        return computeJitteredMs(fallbackMs, randomFn);
      }
    } catch {
      // Ignore malformed usage header and continue fallback checks.
    }
  }

  const appUsageHeader = getHeaderCaseInsensitive(headers, "x-app-usage");
  if (appUsageHeader) {
    try {
      const usage = JSON.parse(appUsageHeader) as UsageEntry;
      if (
        (usage.call_count ?? 0) >= 90 ||
        (usage.total_time ?? 0) >= 90 ||
        (usage.total_cputime ?? 0) >= 90
      ) {
        return computeJitteredMs(fallbackMs, randomFn);
      }
    } catch {
      // Ignore malformed header.
    }
  }

  return computeJitteredMs(fallbackMs, randomFn);
}

/**
 * Return recommended proactive throttle delay (ms) when Meta usage headers approach >= 90%.
 */
export function inspectProactiveRateLimitWarning(
  headers: Headers | undefined,
  randomFn: () => number = Math.random,
): number | null {
  const businessHeader = getHeaderCaseInsensitive(headers, "x-business-use-case-usage");
  const appUsageHeader = getHeaderCaseInsensitive(headers, "x-app-usage");
  if (!businessHeader && !appUsageHeader) return null;

  const isNearCap = (entry: UsageEntry | undefined): boolean =>
    (entry?.call_count ?? 0) >= 90 ||
    (entry?.total_time ?? 0) >= 90 ||
    (entry?.total_cputime ?? 0) >= 90;

  if (businessHeader) {
    try {
      const parsed = JSON.parse(businessHeader) as Record<string, UsageEntry[]>;
      for (const entries of Object.values(parsed)) {
        if (Array.isArray(entries) && entries.some(isNearCap)) {
          return parseMetaRateLimitDelayMs(headers, DEFAULT_RATE_LIMIT_BACKOFF_MS, randomFn);
        }
      }
    } catch {
      // Ignore malformed header.
    }
  }

  if (appUsageHeader) {
    try {
      const usage = JSON.parse(appUsageHeader) as UsageEntry;
      if (isNearCap(usage)) {
        return parseMetaRateLimitDelayMs(headers, DEFAULT_RATE_LIMIT_BACKOFF_MS, randomFn);
      }
    } catch {
      // Ignore malformed header.
    }
  }

  return null;
}
