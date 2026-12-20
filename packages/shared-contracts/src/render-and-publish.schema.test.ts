import { describe, expect, it } from "vitest";
import {
  PLATFORM_ADAPTER_IDS,
  PublishJobSchema,
  RenderBatchV2Schema,
  AnalyticsSnapshotSchema,
  validateAnalyticsSnapshot,
  validatePublishJob,
  validateRenderBatchV2,
} from "./index.js";

const BATCH_ID = "11111111-1111-4111-8111-111111111111";
const CLUSTER_ID = "22222222-2222-4222-8222-222222222222";
const BRAND_ID = "33333333-3333-4333-8333-333333333333";
const JOB_ID = "44444444-4444-4444-8444-444444444444";
const ACCOUNT_ID = "55555555-5555-4555-8555-555555555555";
const SNAP_ID = "66666666-6666-4666-8666-666666666666";

function validBatch() {
  return {
    render_batch_id: BATCH_ID,
    cluster_id: CLUSTER_ID,
    brand_id: BRAND_ID,
    brand_design_tokens_version: "2.0.0",
    editorial_payload: {
      language: "EN" as const,
      category: "Technology",
      kicker: "Policy Brief",
      headline: "Regional AI compute hub opens in Dhaka",
      highlight_token: "Dhaka",
      executive_bullets: ["New facility brings 12 MW clean capacity"],
      source_credit: "Official Press Release",
      published_timestamp_bst: "2026-12-20T16:45:00+06:00",
      caption_text: "A look at what the new hub means for local startups.",
      hashtags: ["#Bangladesh", "#AI"],
    },
    visual_asset: {
      asset_url: "https://cdn.example.com/media/hub.jpg",
      focal_point: { x: 0.52, y: 0.34 },
      asset_license_tier: "PRESS_RELEASE_VERIFIED" as const,
      alt_text: "Exterior view of the data center building",
    },
    platform_targets: PLATFORM_ADAPTER_IDS.map((adapter_id) => ({
      adapter_id,
      ad_decision: { active: false as const, reason: "NO_ELIGIBLE_FLIGHT" as const },
    })),
  };
}

describe("RenderBatchV2Schema", () => {
  it("accepts a full render batch across all registered *_v2 adapters", () => {
    const parsed = validateRenderBatchV2(validBatch());
    expect(parsed.platform_targets).toHaveLength(8);
  });

  it("rejects out-of-bounds focal points", () => {
    const highX = validBatch();
    highX.visual_asset.focal_point.x = 1.05;
    expect(RenderBatchV2Schema.safeParse(highX).success).toBe(false);

    const lowY = validBatch();
    lowY.visual_asset.focal_point.y = -0.01;
    expect(RenderBatchV2Schema.safeParse(lowY).success).toBe(false);
  });

  it("rejects unknown platform adapters or duplicate targets", () => {
    const badAdapter = validBatch();
    (badAdapter.platform_targets[0] as { adapter_id: string }).adapter_id = "generic_crop_v1";
    expect(RenderBatchV2Schema.safeParse(badAdapter).success).toBe(false);

    const duplicate = validBatch();
    duplicate.platform_targets = [
      {
        adapter_id: "ig_magazine_4_5_v2",
        ad_decision: { active: false, reason: "NO_ELIGIBLE_FLIGHT" },
      },
      {
        adapter_id: "ig_magazine_4_5_v2",
        ad_decision: { active: false, reason: "NO_ELIGIBLE_FLIGHT" },
      },
    ];
    expect(RenderBatchV2Schema.safeParse(duplicate).success).toBe(false);
  });

  it("rejects empty platform_targets array", () => {
    const empty = validBatch();
    empty.platform_targets = [];
    expect(RenderBatchV2Schema.safeParse(empty).success).toBe(false);
  });
});

describe("PublishJobSchema & AnalyticsSnapshotSchema", () => {
  it("accepts a valid idempotent publish job", () => {
    const job = validatePublishJob({
      publish_job_id: JOB_ID,
      render_batch_id: BATCH_ID,
      brand_id: BRAND_ID,
      social_account_id: ACCOUNT_ID,
      adapter_id: "fb_feed_4_5_v2",
      idempotency_key: "pub:batch-1:fb_feed_4_5_v2:2.0.0",
      artifact_urls: ["https://cdn.example.com/renders/fb-feed.png"],
      caption_text: "Updated briefing from Dhaka.",
      scheduled_for_utc: "2026-12-20T12:00:00Z",
      max_attempts: 3,
      status: "QUEUED",
    });
    expect(job.status).toBe("QUEUED");
  });

  it("rejects empty artifact_urls or too-short idempotency keys", () => {
    expect(
      PublishJobSchema.safeParse({
        publish_job_id: JOB_ID,
        render_batch_id: BATCH_ID,
        brand_id: BRAND_ID,
        social_account_id: ACCOUNT_ID,
        adapter_id: "fb_feed_4_5_v2",
        idempotency_key: "short",
        artifact_urls: [],
        caption_text: "Caption",
        scheduled_for_utc: "2026-12-20T12:00:00Z",
        max_attempts: 3,
        status: "QUEUED",
      }).success,
    ).toBe(false);
  });

  it("validates +2h, +24h, and +48h analytics snapshots only", () => {
    for (const window_label of ["+2h", "+24h", "+48h"] as const) {
      const snap = validateAnalyticsSnapshot({
        snapshot_id: SNAP_ID,
        publish_job_id: JOB_ID,
        brand_id: BRAND_ID,
        adapter_id: "ig_magazine_4_5_v2",
        window_label,
        captured_at_utc: "2026-12-20T14:00:00Z",
        impressions: 1200,
        reach: 980,
        likes: 110,
        comments: 14,
        shares: 22,
        saves: 31,
        clicks: 45,
      });
      expect(snap.window_label).toBe(window_label);
    }

    expect(
      AnalyticsSnapshotSchema.safeParse({
        snapshot_id: SNAP_ID,
        publish_job_id: JOB_ID,
        brand_id: BRAND_ID,
        adapter_id: "ig_magazine_4_5_v2",
        window_label: "+7d",
        captured_at_utc: "2026-12-20T14:00:00Z",
        impressions: 1200,
        reach: 980,
        likes: 110,
        comments: 14,
        shares: 22,
        saves: 31,
        clicks: 45,
      }).success,
    ).toBe(false);
  });
});
