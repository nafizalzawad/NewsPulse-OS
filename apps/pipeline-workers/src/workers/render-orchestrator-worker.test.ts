import type { AdFlightCandidate } from "@newspulse/ad-decision-engine";
import { describe, expect, it, vi } from "vitest";
import {
  DEFAULT_PORTRAIT_FOCAL_POINT,
  isBannedNewsScrapeUrl,
  resolveVisualAssetWaterfall,
} from "../lib/visual-waterfall.js";
import {
  processVisualAndRenderBatch,
  type AdDeliveryLedgerInsert,
  type BrandForRender,
  type ClusterForRender,
  type GeneratedPostForRender,
  type RenderBatchHttpResponse,
  type RenderOrchestratorRepository,
} from "./render-orchestrator-worker.js";

const ORG_ID = "11111111-1111-4111-8111-111111111111";
const BRAND_ID = "22222222-2222-4222-8222-222222222222";
const CLUSTER_ID = "33333333-3333-4333-8333-333333333333";
const POST_ID = "44444444-4444-4444-8444-444444444444";
const FLIGHT_ID = "55555555-5555-4555-8555-555555555555";
const CAMPAIGN_ID = "66666666-6666-4666-8666-666666666666";
const KIT_ID = "77777777-7777-4777-8777-777777777777";
const ADVERTISER_ID = "88888888-8888-4888-8888-888888888888";
const BATCH_ID = "99999999-9999-4999-8999-999999999999";

const SAMPLE_FLIGHT: AdFlightCandidate = {
  id: FLIGHT_ID,
  campaign_id: CAMPAIGN_ID,
  creative_kit_id: KIT_ID,
  advertiser: {
    id: ADVERTISER_ID,
    client_name: "bKash",
    competitor_block_keywords: ["Nagad", "Rocket"],
    competitor_block_keywords_bn: ["নগদ", "রকেট"],
    active_status: true,
  },
  creative_kit: {
    id: KIT_ID,
    advertiser_id: ADVERTISER_ID,
    version: 1,
    logo_on_dark_svg_url: "https://cdn.example.com/bkash-dark.svg",
    logo_on_light_svg_url: "https://cdn.example.com/bkash-light.svg",
    logo_mono_svg_url: "https://cdn.example.com/bkash-mono.svg",
    brand_accent_hex: "#E2136E",
    surface_tint_hex: "#181C24",
    lockup_label_en: "PRESENTED BY",
    lockup_label_bn: "পরিবেশনায়",
    clearspace_px: 16,
    max_logo_height_px: 44,
  },
  inventory_format: "FOOTER_RIBBON",
  target_brand_ids: [BRAND_ID],
  target_platforms: ["ig_magazine_4_5_v2", "li_editorial_paper_4_5_v2", "x_split_pane_16_9_v2"],
  included_categories: ["ALL"],
  excluded_categories: [],
  priority_tier: 2,
  sov_weight: 100,
  start_at_bst: "2026-12-01T00:00:00+06:00",
  end_at_bst: "2026-12-31T23:59:59+06:00",
  daily_post_cap: 10,
  today_delivered_count: 0,
  total_post_cap: 100,
  delivered_posts: 0,
  delivered_last_7d: 0,
  last_served_at: null,
  status: "ACTIVE",
};

const SAMPLE_BRAND: BrandForRender = {
  id: BRAND_ID,
  org_id: ORG_ID,
  slug: "business-pulse-bd",
  language_mode: "BN",
  active_platforms: ["ig_magazine_4_5_v2", "li_editorial_paper_4_5_v2", "x_split_pane_16_9_v2"],
  auto_publish_tier1_enabled: false,
};

const SAMPLE_POST: GeneratedPostForRender = {
  id: POST_ID,
  org_id: ORG_ID,
  cluster_id: CLUSTER_ID,
  brand_id: BRAND_ID,
  token_version: "2.4.0",
  risk_tier: "TIER_1_AUTO",
  approval_status: "PENDING",
  editorial_payload_jsonb: {
    language: "BN",
    category: "ECONOMY",
    kicker: "মুদ্রানীতি",
    headline: "নীতি সুদহার ৫০ বেসিস পয়েন্ট বাড়িয়ে ১০% করল বাংলাদেশ ব্যাংক",
    highlight_token: "১০% রেপো রেট",
    executive_bullets: [
      "রেপো রেট ৫০ বেসিস পয়েন্ট বেড়ে ১০ শতাংশে উন্নীত হয়েছে।",
      "রপ্তানি তহবিলে ৳৫০০ কোটি সহায়তা অপরিবর্তিত।",
    ],
    source_credit: "সূত্র: বাংলাদেশ ব্যাংক / টিবিএস",
    published_timestamp_bst: "2026-12-20T22:15:00+06:00",
    caption_text: "বাংলাদেশ ব্যাংক নীতি সুদহার ৫০ বেসিস পয়েন্ট বাড়িয়েছে।",
    hashtags: ["#BangladeshBank", "#অর্থনীতি"],
  },
};

function makeFakeRenderResponse(batchJson: string): RenderBatchHttpResponse {
  const parsed = JSON.parse(batchJson) as {
    render_batch_id: string;
    cluster_id: string;
    brand_id: string;
    brand_design_tokens_version: string;
    platform_targets: Array<{
      adapter_id: BrandForRender["active_platforms"][number];
      ad_decision: { active: boolean; flight_id?: string };
    }>;
  };
  return {
    renderBatchId: parsed.render_batch_id,
    clusterId: parsed.cluster_id,
    brandId: parsed.brand_id,
    brandSlug: "business-pulse-bd",
    tokenVersion: parsed.brand_design_tokens_version,
    totalCardsRendered: parsed.platform_targets.length,
    totalDurationMs: 1200,
    averageDurationMsPerCard: 400,
    results: parsed.platform_targets.map((t, idx) => ({
      adapterId: t.adapter_id,
      width: 1080,
      height: 1350,
      primaryAsset: {
        r2Key: `renders/${ORG_ID}/${t.adapter_id}.jpg`,
        publicUrl: `https://r2.newspulse.dev/renders/${ORG_ID}/${t.adapter_id}.jpg`,
        sha256Hash: `hash-${idx}-abc123`,
        byteSize: 180000,
        width: 1080,
        height: 1350,
      },
      telemetry: {
        renderDurationMs: 400,
        finalHeadlineFontSizePx: 54,
        adActive: t.ad_decision.active,
        adFlightId: t.ad_decision.active ? (t.ad_decision.flight_id ?? null) : null,
        verifiedHash: `hash-${idx}-abc123`,
      },
    })),
  };
}

describe("Stage 4 Visual Asset Waterfall & Render Orchestrator", () => {
  it("enforces 4-tier copyright-safe waterfall, default focal point, and news portal scrape ban", async () => {
    expect(isBannedNewsScrapeUrl("https://images.prothomalo.com/story.jpg")).toBe(true);
    expect(isBannedNewsScrapeUrl("https://r2.newspulse.dev/owned/dhaka.jpg")).toBe(false);

    // Tier 1 blocks scraped domain and falls through to Tier 2 (attribution required) -> Tier 4 typographic
    const tier4 = await resolveVisualAssetWaterfall(
      {
        orgId: ORG_ID,
        category: "CRISIS",
        tags: ["fire", "gazipur"],
        altTextFallback: "Gazipur factory report",
      },
      {
        searchOwnedLibrary: async () => [
          {
            id: "bad-scrape",
            org_id: ORG_ID,
            r2_url: "https://media.thedailystar.net/sites/default/files/fire.jpg",
            license_tier: "TIER_1_OWNED_LIBRARY",
            source_attribution: null,
            tags: ["fire"],
          },
        ],
        searchClearedPressOrCc: async () => [
          {
            id: "no-attr",
            org_id: ORG_ID,
            r2_url: "https://upload.wikimedia.org/commons/fire.jpg",
            license_tier: "CC_VERIFIED",
            source_attribution: "   ",
            tags: ["fire"],
          },
        ],
        searchStockApi: vi.fn().mockResolvedValue({
          url: "https://images.unsplash.com/photo-generic",
          provider: "UNSPLASH",
          source_attribution: "Unsplash",
          alt_text: "Generic",
        }),
      },
    );
    expect(tier4.tier).toBe("TIER_4_TYPOGRAPHIC");
    expect(tier4.background_image_url).toBeNull();
    expect(tier4.typographic_fallback).toBe(true);
    expect(tier4.focal_point).toEqual(DEFAULT_PORTRAIT_FOCAL_POINT);

    // Tier 1 owned library match preserves stored focal point
    const tier1 = await resolveVisualAssetWaterfall(
      {
        orgId: ORG_ID,
        category: "ECONOMY",
        tags: ["bangladesh-bank", "motijheel"],
        altTextFallback: "Bangladesh Bank headquarters",
      },
      {
        searchOwnedLibrary: async () => [
          {
            id: "owned-bb",
            org_id: ORG_ID,
            r2_url: "https://r2.newspulse.dev/owned/bb-motijheel.jpg",
            license_tier: "TIER_1_OWNED_LIBRARY",
            source_attribution: "NewsPulse Archive",
            tags: ["bangladesh-bank", "dhaka"],
            focal_x: 0.42,
            focal_y: 0.28,
          },
        ],
        searchClearedPressOrCc: async () => [],
      },
    );
    expect(tier1.tier).toBe("TIER_1_OWNED_LIBRARY");
    expect(tier1.focal_point).toEqual({ x: 0.42, y: 0.28 });
    expect(tier1.asset_license_tier).toBe("OWNED_ORIGINAL");

    // Tier 3 stock gated away from named local politicians / breaking incidents
    const stockSpy = vi.fn();
    const blockedLocal = await resolveVisualAssetWaterfall(
      {
        orgId: ORG_ID,
        category: "POLICY",
        tags: ["minister"],
        altTextFallback: "Minister briefing",
        isSpecificLocalPersonOrIncident: true,
      },
      {
        searchOwnedLibrary: async () => [],
        searchClearedPressOrCc: async () => [],
        searchStockApi: stockSpy,
      },
    );
    expect(stockSpy).not.toHaveBeenCalled();
    expect(blockedLocal.tier).toBe("TIER_4_TYPOGRAPHIC");
  });

  it("binds AdOps per platform (dark vs light SVG), dispatches RenderBatchV2, inserts ledger rows, and notifies Telegram", async () => {
    const ledgerRows: AdDeliveryLedgerInsert[] = [];
    const savedRendered: Array<{ renderBatchId: string; visualAssetId: string | null }> = [];
    const telegramNotices: Array<{ generatedPostId: string; previewUrls: Record<string, string> }> =
      [];

    const cleanCluster: ClusterForRender = {
      id: CLUSTER_ID,
      org_id: ORG_ID,
      category: "ECONOMY",
      tags: ["bangladesh-bank"],
      story_text: "Bangladesh Bank raised repo rate by 50 bps to 10%.",
      sponsor_safe: true,
      safety_confidence: 0.98,
      sentiment: "NEUTRAL",
    };

    const repo: RenderOrchestratorRepository = {
      async getGeneratedPost() {
        return SAMPLE_POST;
      },
      async getCluster() {
        return cleanCluster;
      },
      async getBrand() {
        return SAMPLE_BRAND;
      },
      async getActiveAdFlights() {
        return [SAMPLE_FLIGHT];
      },
      async getRolling7dDeliveryCounts() {
        return {};
      },
      async saveRenderedAssets(params) {
        savedRendered.push({
          renderBatchId: params.renderBatchId,
          visualAssetId: params.visualAssetId,
        });
      },
      async insertAdDeliveryLedger(entry) {
        ledgerRows.push(entry);
      },
    };

    const fetchSpy = vi.fn(async (_url: string | URL | Request, init?: RequestInit) => {
      const headers = init?.headers as Record<string, string>;
      expect(headers["X-Internal-Service-Key"]).toBe("test-secret-key");
      const bodyStr = String(init?.body ?? "");
      return new Response(JSON.stringify(makeFakeRenderResponse(bodyStr)), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });

    const result = await processVisualAndRenderBatch(POST_ID, ORG_ID, "corr-1", {
      repo,
      visualDeps: {
        searchOwnedLibrary: async () => [
          {
            id: "owned-bb",
            org_id: ORG_ID,
            r2_url: "https://r2.newspulse.dev/owned/bb-motijheel.jpg",
            license_tier: "TIER_1_OWNED_LIBRARY",
            source_attribution: "NewsPulse Archive",
            tags: ["bangladesh-bank"],
          },
        ],
        searchClearedPressOrCc: async () => [],
      },
      renderServiceUrl: "http://127.0.0.1:4100",
      internalServiceKey: "test-secret-key",
      fetchFn: fetchSpy,
      nowUtc: () => new Date("2026-12-20T16:15:00Z"),
      batchIdFn: () => BATCH_ID,
      onPendingTelegramNotify: (notice) => {
        telegramNotices.push({
          generatedPostId: notice.generatedPostId,
          previewUrls: notice.previewUrls,
        });
      },
    });

    expect(fetchSpy).toHaveBeenCalledTimes(1);
    // Dark adapters (IG, X) select logo_on_dark_svg; Light paper (LinkedIn) selects logo_on_light_svg!
    const igDecision = result.adDecisionsByAdapter["ig_magazine_4_5_v2"];
    const liDecision = result.adDecisionsByAdapter["li_editorial_paper_4_5_v2"];
    expect(igDecision?.active).toBe(true);
    expect(liDecision?.active).toBe(true);
    if (igDecision?.active && liDecision?.active) {
      expect(igDecision.resolved_logo_svg_url).toBe("https://cdn.example.com/bkash-dark.svg");
      expect(liDecision.resolved_logo_svg_url).toBe("https://cdn.example.com/bkash-light.svg");
    }
    expect(result.ledgerRowsInserted).toBe(3);
    expect(ledgerRows).toHaveLength(3);
    expect(savedRendered[0]).toEqual({ renderBatchId: BATCH_ID, visualAssetId: "owned-bb" });
    expect(result.telegramNotified).toBe(true);
    expect(result.publishJobsEnqueued).toBe(0);
    expect(telegramNotices).toHaveLength(1);
  });

  it("blocks ALL ads on tragedy cluster (zero ledger rows) and auto-publishes ONLY opted-in TIER_1_AUTO", async () => {
    const ledgerRows: AdDeliveryLedgerInsert[] = [];
    const publishJobs: string[] = [];

    const tragedyCluster: ClusterForRender = {
      id: CLUSTER_ID,
      org_id: ORG_ID,
      category: "CRISIS",
      tags: ["fire"],
      story_text: "Fatal fire kills 5 workers in Gazipur.",
      sponsor_safe: false,
      safety_confidence: 0.99,
      sentiment: "TRAGEDY",
    };

    const repo: RenderOrchestratorRepository = {
      async getGeneratedPost() {
        return {
          ...SAMPLE_POST,
          risk_tier: "TIER_3_MANDATORY_HITL",
          approval_status: "PENDING",
        };
      },
      async getCluster() {
        return tragedyCluster;
      },
      async getBrand() {
        return SAMPLE_BRAND;
      },
      async getActiveAdFlights() {
        return [SAMPLE_FLIGHT];
      },
      async getRolling7dDeliveryCounts() {
        return {};
      },
      async saveRenderedAssets() {
        /* noop */
      },
      async insertAdDeliveryLedger(entry) {
        ledgerRows.push(entry);
      },
    };

    const tragedyRes = await processVisualAndRenderBatch(POST_ID, ORG_ID, "corr-trag", {
      repo,
      visualDeps: {
        searchOwnedLibrary: async () => [],
        searchClearedPressOrCc: async () => [],
      },
      renderServiceUrl: "http://127.0.0.1:4100",
      internalServiceKey: "test-secret-key",
      fetchFn: async (_url, init) =>
        new Response(JSON.stringify(makeFakeRenderResponse(String(init?.body ?? ""))), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      nowUtc: () => new Date("2026-12-20T16:15:00Z"),
      batchIdFn: () => BATCH_ID,
    });

    expect(tragedyRes.ledgerRowsInserted).toBe(0);
    expect(ledgerRows).toHaveLength(0);
    expect(tragedyRes.visualAsset.typographic_fallback).toBe(true);
    for (const target of tragedyRes.batchPayload.platform_targets) {
      expect(target.ad_decision).toEqual({ active: false, reason: "TRAGEDY_AD_BLOCKED" });
    }

    // Opted-in TIER_1_AUTO + AUTO_APPROVED enqueues idempotent publish-social jobs
    const autoRepo: RenderOrchestratorRepository = {
      ...repo,
      async getGeneratedPost() {
        return { ...SAMPLE_POST, risk_tier: "TIER_1_AUTO", approval_status: "AUTO_APPROVED" };
      },
      async getCluster() {
        return {
          ...tragedyCluster,
          category: "ECONOMY",
          story_text: "Repo rate adjusted by 50 bps.",
          sponsor_safe: true,
          sentiment: "NEUTRAL",
        };
      },
      async getBrand() {
        return { ...SAMPLE_BRAND, auto_publish_tier1_enabled: true };
      },
    };

    const autoRes = await processVisualAndRenderBatch(POST_ID, ORG_ID, "corr-auto", {
      repo: autoRepo,
      visualDeps: {
        searchOwnedLibrary: async () => [],
        searchClearedPressOrCc: async () => [],
      },
      renderServiceUrl: "http://127.0.0.1:4100",
      internalServiceKey: "test-secret-key",
      fetchFn: async (_url, init) =>
        new Response(JSON.stringify(makeFakeRenderResponse(String(init?.body ?? ""))), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      publishQueue: {
        async add(_name, _data, opts) {
          publishJobs.push(opts.jobId);
          return { id: opts.jobId };
        },
      },
      nowUtc: () => new Date("2026-12-20T16:15:00Z"),
      batchIdFn: () => BATCH_ID,
    });

    expect(autoRes.publishJobsEnqueued).toBe(3);
    expect(publishJobs).toHaveLength(3);
  });
});
