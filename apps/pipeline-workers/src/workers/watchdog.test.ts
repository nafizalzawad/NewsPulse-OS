import { describe, expect, it, vi } from "vitest";
import {
  evaluateWatchdogAlerts,
  isDhakaDaytime,
  runWatchdogCheck,
  type WatchdogAlert,
  type WatchdogDedupStore,
  type WatchdogHealthSnapshot,
} from "./watchdog.js";

function makeInMemoryDedupStore(): WatchdogDedupStore {
  const active = new Map<string, number>();
  return {
    async claimAlertKey(key, ttlSeconds) {
      const now = Date.now();
      const exp = active.get(key);
      if (exp !== undefined && exp > now) {
        return false;
      }
      active.set(key, now + ttlSeconds * 1000);
      return true;
    },
  };
}

function makeHealthySnapshot(): WatchdogHealthSnapshot {
  return {
    renderHealthy: true,
    renderRssMb: 320,
    redisUsedMemoryBytes: 100_000_000,
    redisMaxMemoryBytes: 512_000_000,
    dlqCount: 0,
    previousDlqCount: 0,
    degradedSources: [],
    dailySpend: [{ provider: "llm", spentUsd: 2.0, capUsd: 10.0, circuitBreakerTripped: false }],
    expiringSocialAccounts: [],
    lastArticleIngestedAtIso: "2026-12-21T06:30:00.000Z", // 12:30 BST
  };
}

describe("Proactive Solo-Operator Telegram Watchdog", () => {
  it("evaluates Dhaka daytime hours accurately (07:00-23:00 BST)", () => {
    // 00:59 UTC = 06:59 BST (night)
    expect(isDhakaDaytime(Date.parse("2026-12-21T00:59:00.000Z"))).toBe(false);
    // 01:00 UTC = 07:00 BST (daytime)
    expect(isDhakaDaytime(Date.parse("2026-12-21T01:00:00.000Z"))).toBe(true);
    // 16:59 UTC = 22:59 BST (daytime)
    expect(isDhakaDaytime(Date.parse("2026-12-21T16:59:00.000Z"))).toBe(true);
    // 17:00 UTC = 23:00 BST (night)
    expect(isDhakaDaytime(Date.parse("2026-12-21T17:00:00.000Z"))).toBe(false);
  });

  it("detects all 6 production failure classes cleanly", () => {
    const nowMs = Date.parse("2026-12-21T09:00:00.000Z"); // 15:00 BST
    const snap: WatchdogHealthSnapshot = {
      renderHealthy: false,
      renderRssMb: 1380,
      renderError: "ECONNREFUSED",
      redisUsedMemoryBytes: 450_000_000,
      redisMaxMemoryBytes: 512_000_000,
      dlqCount: 3,
      previousDlqCount: 1,
      degradedSources: [{ id: "src-1", name: "Daily Star", consecutiveFailures: 4 }],
      dailySpend: [
        { provider: "llm", spentUsd: 8.5, capUsd: 10.0, circuitBreakerTripped: false },
        { provider: "firecrawl", spentUsd: 5.0, capUsd: 5.0, circuitBreakerTripped: true },
      ],
      expiringSocialAccounts: [
        {
          id: "acc-1",
          accountName: "Pulse FB",
          platform: "FACEBOOK",
          status: "NEEDS_REAUTH",
          daysUntilExpiry: 2,
        },
      ],
      lastArticleIngestedAtIso: "2026-12-21T06:00:00.000Z", // 180 min stale
    };

    const alerts = evaluateWatchdogAlerts(snap, nowMs);
    const categories = alerts.map((a) => a.category);
    expect(categories).toEqual(
      expect.arrayContaining([
        "RENDER_HEALTH",
        "RENDER_RSS",
        "REDIS_MEMORY",
        "DLQ_SPIKE",
        "SOURCE_DEGRADED",
        "SPEND_CAP",
        "OAUTH_EXPIRY",
        "INGEST_STALL",
      ]),
    );
  });

  it("deduplicates repeated Redis & source failures so exactly ONE Telegram alert fires per 30 min", async () => {
    const dedupStore = makeInMemoryDedupStore();
    const sent: WatchdogAlert[] = [];
    const sendTelegramAlert = vi.fn((alert: WatchdogAlert) => {
      sent.push(alert);
    });

    const failingSnap: WatchdogHealthSnapshot = {
      ...makeHealthySnapshot(),
      redisUsedMemoryBytes: 460_000_000,
      degradedSources: [{ id: "src-pa", name: "Prothom Alo", consecutiveFailures: 3 }],
    };

    const deps = {
      dedupStore,
      sendTelegramAlert,
      getSnapshot: async () => failingSnap,
      nowMsFn: () => Date.parse("2026-12-21T06:40:00.000Z"),
    };

    const first = await runWatchdogCheck(deps);
    const second = await runWatchdogCheck(deps);
    const third = await runWatchdogCheck(deps);

    expect(first.triggeredAlerts).toHaveLength(2); // REDIS_MEMORY + SOURCE_DEGRADED
    expect(second.triggeredAlerts).toHaveLength(0);
    expect(second.suppressedKeys).toHaveLength(2);
    expect(third.triggeredAlerts).toHaveLength(0);
    expect(sendTelegramAlert).toHaveBeenCalledTimes(2); // EXACTLY ONE per alert key
  });

  it("suppresses ingestion stall alerts during Dhaka overnight hours (23:00-07:00 BST)", () => {
    const overnightMs = Date.parse("2026-12-21T20:00:00.000Z"); // 02:00 BST
    const snap: WatchdogHealthSnapshot = {
      ...makeHealthySnapshot(),
      lastArticleIngestedAtIso: "2026-12-21T16:00:00.000Z", // 4h old
    };
    expect(evaluateWatchdogAlerts(snap, overnightMs)).toEqual([]);
  });
});
