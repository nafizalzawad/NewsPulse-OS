import { randomBytes } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { encryptToken } from "../security/token-vault.js";
import {
  computeEngagementRate,
  processHarvestAnalyticsJob,
  type AnalyticsPublishTarget,
  type AnalyticsRepository,
  type AnalyticsSnapshotRecord,
  type LedgerTelemetryUpdate,
} from "./analytics-worker.js";

function makeKey(): string {
  return randomBytes(32).toString("base64");
}

function jsonRes(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

/**
 * Mirrors Migration 0003 `enforce_ad_delivery_ledger_immutability()` trigger allowlist
 * so tests fail immediately if any immutable commercial column is ever touched.
 */
const ALLOWED_LEDGER_PATCH_KEYS = new Set(["reach_24h", "impressions_48h", "engagement_48h"]);

describe("Automated Post-Analytics Harvester (+2h, +24h, +48h)", () => {
  it("computes engagement_rate accurately and guards divide-by-zero + NUMERIC(6,4) cap", () => {
    expect(
      computeEngagementRate({ reach: 1000, likes: 40, comments: 10, shares: 15, saves: 35 }),
    ).toBe(0.1);
    expect(computeEngagementRate({ reach: 0, likes: 10, comments: 2, shares: 1, saves: 0 })).toBe(
      0,
    );
    expect(computeEngagementRate({ reach: 1, likes: 500, comments: 0, shares: 0, saves: 0 })).toBe(
      99.9999,
    );
  });

  it("harvests Instagram +2h, +24h (views fallback), and +48h snapshots and syncs telemetry-only ledger fields", async () => {
    const masterKey = makeKey();
    const target: AnalyticsPublishTarget = {
      publish_job_id: "pub-ig-1",
      org_id: "org-a",
      brand_id: "brand-1",
      generated_post_id: "post-1",
      platform: "INSTAGRAM",
      external_post_id: "ig-media-555",
      external_account_id: "ig-user-1",
      token_envelope: encryptToken("ig_decrypted_token_never_logged", { masterKey }),
    };

    const savedSnapshots: AnalyticsSnapshotRecord[] = [];
    const ledgerRow: Record<string, unknown> = {
      id: "ledger-1",
      flight_id: "flight-bkash-1",
      creative_kit_id: "kit-1",
      rendered_asset_r2_url: "https://r2.newspulse.dev/card.jpg",
      verified_hash: "sha256:immutable123456",
      reach_24h: null,
      impressions_48h: null,
      engagement_48h: null,
    };

    const repo: AnalyticsRepository = {
      getPublishTarget: async () => target,
      upsertPostAnalytics: async (rec) => {
        savedSnapshots.push(rec);
      },
      updateLedgerTelemetry: async ({ patch }) => {
        for (const key of Object.keys(patch)) {
          if (!ALLOWED_LEDGER_PATCH_KEYS.has(key)) {
            throw new Error(`IMMUTABILITY VIOLATION: attempted to update ${key}`);
          }
        }
        Object.assign(ledgerRow, patch);
      },
    };

    const makeIgFetch = (
      stats: {
        reach: number;
        impressions: number;
        likes: number;
        comments: number;
        shares: number;
        saved: number;
      },
      useViewsFallback = false,
    ) =>
      vi.fn(async (url: string | URL | Request) => {
        const u = String(url);
        if (useViewsFallback && u.includes("metric=reach,impressions,")) {
          return jsonRes(
            {
              error: {
                code: 100,
                message: "Metric impressions is invalid or deprecated; use views",
              },
            },
            400,
          );
        }
        return jsonRes({
          data: [
            { name: "reach", values: [{ value: stats.reach }] },
            {
              name: useViewsFallback ? "views" : "impressions",
              values: [{ value: stats.impressions }],
            },
            { name: "likes", values: [{ value: stats.likes }] },
            { name: "comments", values: [{ value: stats.comments }] },
            { name: "shares", values: [{ value: stats.shares }] },
            { name: "saved", values: [{ value: stats.saved }] },
          ],
        });
      });

    // +2h snapshot: saved in post_analytics, does NOT update ad_delivery_ledger yet.
    const r2h = await processHarvestAnalyticsJob(
      { org_id: "org-a", publish_job_id: "pub-ig-1", snapshot_window: "2H", correlation_id: "c1" },
      {
        repo,
        vaultConfig: { masterKey },
        fetchFn: makeIgFetch({
          reach: 800,
          impressions: 1000,
          likes: 50,
          comments: 5,
          shares: 10,
          saved: 15,
        }),
        nowMsFn: () => Date.parse("2026-12-21T02:00:00Z"),
      },
    );
    expect(r2h.ledgerUpdated).toBe(false);
    expect(r2h.engagementRate).toBe(0.1);
    expect(ledgerRow["reach_24h"]).toBeNull();

    // +24h snapshot with Meta `views` fallback -> updates ONLY `reach_24h`.
    const r24h = await processHarvestAnalyticsJob(
      { org_id: "org-a", publish_job_id: "pub-ig-1", snapshot_window: "24H", correlation_id: "c2" },
      {
        repo,
        vaultConfig: { masterKey },
        fetchFn: makeIgFetch(
          { reach: 5000, impressions: 7200, likes: 300, comments: 40, shares: 60, saved: 100 },
          true,
        ),
        nowMsFn: () => Date.parse("2026-12-22T00:00:00Z"),
      },
    );
    expect(r24h.ledgerPatch).toEqual({ reach_24h: 5000 });
    expect(ledgerRow["reach_24h"]).toBe(5000);
    expect(ledgerRow["impressions_48h"]).toBeNull();

    // +48h snapshot -> updates ONLY `impressions_48h` and `engagement_48h`.
    const r48h = await processHarvestAnalyticsJob(
      { org_id: "org-a", publish_job_id: "pub-ig-1", snapshot_window: "48H", correlation_id: "c3" },
      {
        repo,
        vaultConfig: { masterKey },
        fetchFn: makeIgFetch({
          reach: 8200,
          impressions: 12400,
          likes: 510,
          comments: 65,
          shares: 120,
          saved: 205,
        }),
        nowMsFn: () => Date.parse("2026-12-23T00:00:00Z"),
      },
    );
    expect(r48h.ledgerPatch).toEqual({ impressions_48h: 12400, engagement_48h: 900 });
    expect(ledgerRow["reach_24h"]).toBe(5000);
    expect(ledgerRow["impressions_48h"]).toBe(12400);
    expect(ledgerRow["engagement_48h"]).toBe(900);
    // Commercial fields remain completely untouched.
    expect(ledgerRow["flight_id"]).toBe("flight-bkash-1");
    expect(ledgerRow["verified_hash"]).toBe("sha256:immutable123456");
    expect(savedSnapshots).toHaveLength(3);
  });

  it("harvests Facebook Page & LinkedIn org share statistics cleanly", async () => {
    const masterKey = makeKey();
    const capturedPatches: LedgerTelemetryUpdate[] = [];
    const saved: AnalyticsSnapshotRecord[] = [];

    const fbTarget: AnalyticsPublishTarget = {
      publish_job_id: "pub-fb-1",
      org_id: "org-a",
      brand_id: "brand-1",
      generated_post_id: "post-2",
      platform: "FACEBOOK",
      external_post_id: "1001_2002",
      external_account_id: "1001",
      token_envelope: encryptToken("fb_secret_tok", { masterKey }),
    };

    const fbFetch = vi.fn(async (url: string | URL | Request) => {
      const u = String(url);
      if (u.includes("/insights?")) {
        return jsonRes({
          data: [
            { name: "post_impressions_unique", values: [{ value: 4200 }] },
            { name: "post_impressions", values: [{ value: 6100 }] },
            {
              name: "post_reactions_by_type_total",
              values: [{ value: { LIKE: 180, LOVE: 20 } }],
            },
          ],
        });
      }
      return jsonRes({ shares: { count: 35 }, comments: { summary: { total_count: 15 } } });
    });

    const fbRepo: AnalyticsRepository = {
      getPublishTarget: async () => fbTarget,
      upsertPostAnalytics: async (rec) => {
        saved.push(rec);
      },
      updateLedgerTelemetry: async ({ patch }) => {
        capturedPatches.push(patch);
      },
    };

    const fbRes = await processHarvestAnalyticsJob(
      {
        org_id: "org-a",
        publish_job_id: "pub-fb-1",
        snapshot_window: "48H",
        correlation_id: "cfb",
      },
      { repo: fbRepo, vaultConfig: { masterKey }, fetchFn: fbFetch },
    );
    expect(fbRes.metrics).toMatchObject({
      reach: 4200,
      impressions: 6100,
      likes: 200,
      comments: 15,
      shares: 35,
      snapshotStatus: "CAPTURED",
    });
    expect(capturedPatches[0]).toEqual({ impressions_48h: 6100, engagement_48h: 250 });

    const liTarget: AnalyticsPublishTarget = {
      publish_job_id: "pub-li-1",
      org_id: "org-a",
      brand_id: "brand-1",
      generated_post_id: "post-3",
      platform: "LINKEDIN",
      external_post_id: "urn:li:share:999",
      external_account_id: "12345678",
      token_envelope: encryptToken("li_secret_tok", { masterKey }),
    };

    const liFetch = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      expect(String(url)).toContain("/rest/organizationalEntityShareStatistics");
      expect(new Headers(init?.headers).get("LinkedIn-Version")).toBe("202504");
      return jsonRes({
        elements: [
          {
            totalShareStatistics: {
              impressionCount: 2500,
              uniqueImpressionsCount: 1900,
              likeCount: 85,
              commentCount: 12,
              shareCount: 9,
            },
          },
        ],
      });
    });

    const liRes = await processHarvestAnalyticsJob(
      {
        org_id: "org-a",
        publish_job_id: "pub-li-1",
        snapshot_window: "24H",
        correlation_id: "cli",
      },
      {
        repo: {
          ...fbRepo,
          getPublishTarget: async () => liTarget,
        },
        vaultConfig: { masterKey },
        linkedInVersion: "202504",
        fetchFn: liFetch,
      },
    );
    expect(liRes.metrics).toMatchObject({ reach: 1900, impressions: 2500, likes: 85 });
    expect(capturedPatches[1]).toEqual({ reach_24h: 1900 });
  });

  it("marks deleted Facebook/Instagram posts as POST_DELETED without throwing into DLQ retries", async () => {
    const masterKey = makeKey();
    const saved: AnalyticsSnapshotRecord[] = [];
    const updateLedgerTelemetry = vi.fn(async () => undefined);

    const repo: AnalyticsRepository = {
      getPublishTarget: async () => ({
        publish_job_id: "pub-deleted-1",
        org_id: "org-a",
        brand_id: "brand-1",
        generated_post_id: "post-del",
        platform: "FACEBOOK",
        external_post_id: "deleted_post_999",
        external_account_id: "page-1",
        token_envelope: encryptToken("fb_tok", { masterKey }),
      }),
      upsertPostAnalytics: async (rec) => {
        saved.push(rec);
      },
      updateLedgerTelemetry,
    };

    const outcome = await processHarvestAnalyticsJob(
      {
        org_id: "org-a",
        publish_job_id: "pub-deleted-1",
        snapshot_window: "24H",
        correlation_id: "cdel",
      },
      {
        repo,
        vaultConfig: { masterKey },
        fetchFn: vi.fn(async () =>
          jsonRes(
            {
              error: {
                code: 100,
                error_subcode: 33,
                message: "Object with ID 'deleted_post_999' does not exist",
              },
            },
            400,
          ),
        ),
      },
    );

    expect(outcome.snapshotStatus).toBe("POST_DELETED");
    expect(outcome.ledgerUpdated).toBe(false);
    expect(updateLedgerTelemetry).not.toHaveBeenCalled();
    expect(saved[0]?.snapshotStatus).toBe("POST_DELETED");
  });
});
