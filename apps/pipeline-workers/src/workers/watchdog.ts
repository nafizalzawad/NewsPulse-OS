import { captureErrorEvent } from "@newspulse/shared-contracts";
import type { Logger } from "pino";
import { logger as defaultLogger } from "../lib/logger.js";

export const WATCHDOG_INTERVAL_MS = 5 * 60 * 1000;
export const WATCHDOG_ALERT_DEDUP_TTL_SECONDS = 30 * 60; // 30 minutes anti-flap
export const RENDER_RSS_ALERT_THRESHOLD_MB = 1200;
export const REDIS_MEMORY_ALERT_RATIO = 0.8;
export const TOKEN_EXPIRY_ALERT_DAYS = 10;
export const INGEST_STALL_THRESHOLD_MINUTES = 90;

export interface WatchdogDedupStore {
  /** Atomically claim alert key with TTL. Returns `true` if newly set (send alert), `false` if suppressed. */
  claimAlertKey(key: string, ttlSeconds: number): Promise<boolean>;
}

export interface WatchdogHealthSnapshot {
  renderHealthy: boolean;
  renderRssMb: number;
  renderError?: string;
  redisUsedMemoryBytes: number;
  redisMaxMemoryBytes: number;
  dlqCount: number;
  previousDlqCount: number;
  degradedSources: ReadonlyArray<{ id: string; name: string; consecutiveFailures: number }>;
  dailySpend: ReadonlyArray<{
    provider: "llm" | "firecrawl";
    spentUsd: number;
    capUsd: number;
    circuitBreakerTripped: boolean;
  }>;
  expiringSocialAccounts: ReadonlyArray<{
    id: string;
    accountName: string;
    platform: string;
    status: string;
    daysUntilExpiry: number | null;
  }>;
  lastArticleIngestedAtIso: string | null;
}

export interface WatchdogAlert {
  dedupKey: string;
  severity: "WARNING" | "CRITICAL";
  category:
    | "RENDER_HEALTH"
    | "RENDER_RSS"
    | "REDIS_MEMORY"
    | "DLQ_SPIKE"
    | "SOURCE_DEGRADED"
    | "SPEND_CAP"
    | "OAUTH_EXPIRY"
    | "INGEST_STALL";
  message: string;
}

export interface WatchdogRunResult {
  checkedAtIso: string;
  isDhakaDaytime: boolean;
  triggeredAlerts: WatchdogAlert[];
  suppressedKeys: string[];
}

export interface WatchdogDeps {
  dedupStore: WatchdogDedupStore;
  sendTelegramAlert: (alert: WatchdogAlert) => Promise<void> | void;
  getSnapshot: () => Promise<WatchdogHealthSnapshot>;
  nowMsFn?: () => number;
  dedupTtlSeconds?: number;
  log?: Logger;
}

/**
 * Evaluate whether a UTC timestamp falls within Dhaka daytime hours (`07:00–23:00 Asia/Dhaka`).
 */
export function isDhakaDaytime(utcMs: number): boolean {
  const formatter = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Dhaka",
    hour: "2-digit",
    hour12: false,
  });
  const hourStr = formatter.format(new Date(utcMs));
  const hour = Number.parseInt(hourStr, 10) % 24;
  return hour >= 7 && hour < 23;
}

/**
 * Evaluate all 6 proactive Watchdog health checks purely (zero I/O).
 */
export function evaluateWatchdogAlerts(
  snapshot: WatchdogHealthSnapshot,
  nowMs: number,
): WatchdogAlert[] {
  const alerts: WatchdogAlert[] = [];

  // 1a. render-service /health down
  if (!snapshot.renderHealthy) {
    alerts.push({
      dedupKey: "watchdog:render:health-down",
      severity: "CRITICAL",
      category: "RENDER_HEALTH",
      message: `🚨 render-service /health is DOWN${snapshot.renderError ? ` (${snapshot.renderError})` : ""}`,
    });
  }

  // 1b. Chromium RSS > 1.2 GB
  if (snapshot.renderRssMb > RENDER_RSS_ALERT_THRESHOLD_MB) {
    alerts.push({
      dedupKey: "watchdog:render:rss-high",
      severity: "WARNING",
      category: "RENDER_RSS",
      message: `⚠️ render-service Chromium RSS is ${Math.round(snapshot.renderRssMb)} MB (> ${RENDER_RSS_ALERT_THRESHOLD_MB} MB threshold)`,
    });
  }

  // 2a. Redis memory > 80% of maxmemory
  if (
    snapshot.redisMaxMemoryBytes > 0 &&
    snapshot.redisUsedMemoryBytes / snapshot.redisMaxMemoryBytes > REDIS_MEMORY_ALERT_RATIO
  ) {
    const pct = Math.round((snapshot.redisUsedMemoryBytes / snapshot.redisMaxMemoryBytes) * 100);
    alerts.push({
      dedupKey: "watchdog:redis:memory-high",
      severity: "CRITICAL",
      category: "REDIS_MEMORY",
      message: `🚨 Redis memory usage at ${pct}% of maxmemory (> 80% limit)`,
    });
  }

  // 2b. BullMQ dead-letter queue gained new items
  if (snapshot.dlqCount > snapshot.previousDlqCount) {
    const delta = snapshot.dlqCount - snapshot.previousDlqCount;
    alerts.push({
      dedupKey: "watchdog:bullmq:dlq-spike",
      severity: "CRITICAL",
      category: "DLQ_SPIKE",
      message: `🚨 BullMQ dead-letter queue gained +${delta} new job(s) (total: ${snapshot.dlqCount})`,
    });
  }

  // 3. Active news_sources hitting >= 3 consecutive failures
  for (const src of snapshot.degradedSources) {
    if (src.consecutiveFailures >= 3) {
      alerts.push({
        dedupKey: `watchdog:source:${src.id}`,
        severity: "WARNING",
        category: "SOURCE_DEGRADED",
        message: `⚠️ Source degraded: ${src.name} (${src.consecutiveFailures} consecutive fetch failures)`,
      });
    }
  }

  // 4. Daily LLM / Firecrawl spend crossing 80% (warning) or 100% (circuit breaker)
  for (const spend of snapshot.dailySpend) {
    if (spend.capUsd <= 0) continue;
    const ratio = spend.spentUsd / spend.capUsd;
    if (spend.circuitBreakerTripped || ratio >= 1) {
      alerts.push({
        dedupKey: `watchdog:spend:${spend.provider}:100`,
        severity: "CRITICAL",
        category: "SPEND_CAP",
        message: `🚨 ${spend.provider.toUpperCase()} daily spend hit $${spend.spentUsd.toFixed(2)} / $${spend.capUsd.toFixed(2)} (CIRCUIT BREAKER TRIPPED)`,
      });
    } else if (ratio >= 0.8) {
      alerts.push({
        dedupKey: `watchdog:spend:${spend.provider}:80`,
        severity: "WARNING",
        category: "SPEND_CAP",
        message: `⚠️ ${spend.provider.toUpperCase()} daily spend at ${Math.round(ratio * 100)}% ($${spend.spentUsd.toFixed(2)} / $${spend.capUsd.toFixed(2)})`,
      });
    }
  }

  // 5. Social OAuth token expiring within < 10 days or NEEDS_REAUTH
  for (const acc of snapshot.expiringSocialAccounts) {
    if (
      acc.status === "NEEDS_REAUTH" ||
      (acc.daysUntilExpiry !== null && acc.daysUntilExpiry < TOKEN_EXPIRY_ALERT_DAYS)
    ) {
      const detail =
        acc.status === "NEEDS_REAUTH"
          ? "status=NEEDS_REAUTH"
          : `expires in ${acc.daysUntilExpiry}d`;
      alerts.push({
        dedupKey: `watchdog:oauth:${acc.id}:${acc.status}`,
        severity: acc.status === "NEEDS_REAUTH" ? "CRITICAL" : "WARNING",
        category: "OAUTH_EXPIRY",
        message: `🔐 OAuth alert for ${acc.platform} (${acc.accountName}): ${detail}. Re-auth at /app/system.`,
      });
    }
  }

  // 6. Zero new articles ingested across ALL sources for > 90 min during 07:00–23:00 BST
  if (isDhakaDaytime(nowMs)) {
    if (!snapshot.lastArticleIngestedAtIso) {
      alerts.push({
        dedupKey: "watchdog:ingest:stall",
        severity: "CRITICAL",
        category: "INGEST_STALL",
        message:
          "🚨 Ingestion stall: zero articles recorded during Dhaka daytime (07:00–23:00 BST)",
      });
    } else {
      const elapsedMinutes = (nowMs - Date.parse(snapshot.lastArticleIngestedAtIso)) / 60_000;
      if (elapsedMinutes > INGEST_STALL_THRESHOLD_MINUTES) {
        alerts.push({
          dedupKey: "watchdog:ingest:stall",
          severity: "CRITICAL",
          category: "INGEST_STALL",
          message: `🚨 Ingestion stall: no new articles across all sources for ${Math.round(elapsedMinutes)} min (BST daytime)`,
        });
      }
    }
  }

  return alerts;
}

/**
 * Execute one Watchdog cycle with 30-minute Redis anti-flap deduplication.
 */
export async function runWatchdogCheck(deps: WatchdogDeps): Promise<WatchdogRunResult> {
  const nowMs = (deps.nowMsFn ?? Date.now)();
  const dedupTtlSeconds = deps.dedupTtlSeconds ?? WATCHDOG_ALERT_DEDUP_TTL_SECONDS;
  const log = deps.log ?? defaultLogger;
  const triggeredAlerts: WatchdogAlert[] = [];
  const suppressedKeys: string[] = [];

  try {
    const snapshot = await deps.getSnapshot();
    const candidates = evaluateWatchdogAlerts(snapshot, nowMs);

    for (const alert of candidates) {
      const shouldSend = await deps.dedupStore.claimAlertKey(alert.dedupKey, dedupTtlSeconds);
      if (shouldSend) {
        await deps.sendTelegramAlert(alert);
        triggeredAlerts.push(alert);
      } else {
        suppressedKeys.push(alert.dedupKey);
      }
    }

    log.info(
      {
        event: "watchdog_cycle_complete",
        candidates: candidates.length,
        sent: triggeredAlerts.length,
        suppressed: suppressedKeys.length,
      },
      "Completed 5-minute pipeline watchdog sweep",
    );
  } catch (err: unknown) {
    await captureErrorEvent({
      service: "@newspulse/pipeline-workers",
      severity: "ERROR",
      error: err,
      tags: { worker: "watchdog" },
    });
    throw err;
  }

  return {
    checkedAtIso: new Date(nowMs).toISOString(),
    isDhakaDaytime: isDhakaDaytime(nowMs),
    triggeredAlerts,
    suppressedKeys,
  };
}
