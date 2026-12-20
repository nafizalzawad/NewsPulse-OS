import { randomUUID } from "node:crypto";
import {
  resolveAdForTarget,
  type AdEngineDecision,
  type AdFlightCandidate,
  type AdInventoryFormat,
  type ResolvedAdTargetPayload,
  type StorySentiment,
} from "@newspulse/ad-decision-engine";
import {
  RenderBatchV2Schema,
  type AdDecisionResult,
  type EditorialPayload,
  type InventoryFormat,
  type PlatformAdapterId,
  type PlatformTarget,
  type RenderBatchV2,
  type RiskTier,
} from "@newspulse/shared-contracts";
import { makeJobId } from "../lib/idempotency.js";
import {
  TYPOGRAPHIC_FALLBACK_SENTINEL_URL,
  resolveVisualAssetWaterfall,
  type ResolvedVisualAsset,
  type VisualWaterfallDeps,
} from "../lib/visual-waterfall.js";
import type { PublishSocialPayload } from "../queues/registry.js";

const LIGHT_SURFACE_HEX = "#F7F6F2";
const DARK_SURFACE_HEX = "#0B0E14";

export interface GeneratedPostForRender {
  id: string;
  org_id: string;
  cluster_id: string;
  brand_id: string;
  token_version: string;
  editorial_payload_jsonb: EditorialPayload;
  risk_tier: RiskTier;
  approval_status: "PENDING" | "AUTO_APPROVED" | "APPROVED";
}

export interface BrandForRender {
  id: string;
  org_id: string;
  slug: string;
  language_mode: "BN" | "EN" | "BILINGUAL";
  active_platforms: PlatformAdapterId[];
  auto_publish_tier1_enabled: boolean;
}

export interface ClusterForRender {
  id: string;
  org_id: string;
  category: string;
  tags: string[];
  story_text: string;
  sponsor_safe: boolean;
  safety_confidence: number | null;
  sentiment: StorySentiment;
  is_specific_local_person_or_incident?: boolean;
}

export interface RenderedPlatformAssetResponse {
  adapterId: PlatformAdapterId;
  width: number;
  height: number;
  primaryAsset: {
    r2Key: string;
    publicUrl: string;
    sha256Hash: string;
    byteSize: number;
    width: number;
    height: number;
  };
  telemetry: {
    renderDurationMs: number;
    finalHeadlineFontSizePx: number | null;
    adActive: boolean;
    adFlightId: string | null;
    verifiedHash: string;
  };
}

export interface RenderBatchHttpResponse {
  renderBatchId: string;
  clusterId: string;
  brandId: string;
  brandSlug: string;
  tokenVersion: string;
  totalCardsRendered: number;
  totalDurationMs: number;
  averageDurationMsPerCard: number;
  results: RenderedPlatformAssetResponse[];
}

export interface AdDeliveryLedgerInsert {
  org_id: string;
  flight_id: string;
  creative_kit_id: string;
  generated_post_id: string;
  brand_id: string;
  platform: PlatformAdapterId;
  rendered_asset_r2_url: string;
  verified_hash: string;
}

export interface PendingTelegramNotification {
  orgId: string;
  generatedPostId: string;
  brandId: string;
  riskTier: RiskTier;
  renderBatchId: string;
  previewUrls: Record<string, string>;
}

export interface RenderOrchestratorRepository {
  getGeneratedPost(postId: string, orgId: string): Promise<GeneratedPostForRender | null>;
  getCluster(clusterId: string, orgId: string): Promise<ClusterForRender | null>;
  getBrand(brandId: string, orgId: string): Promise<BrandForRender | null>;
  getActiveAdFlights(orgId: string): Promise<AdFlightCandidate[]>;
  getRolling7dDeliveryCounts(orgId: string): Promise<Record<string, number>>;
  saveRenderedAssets(params: {
    postId: string;
    orgId: string;
    renderBatchId: string;
    visualAssetId: string | null;
    renderedAssetsJsonb: Record<string, unknown>;
  }): Promise<void>;
  insertAdDeliveryLedger(entry: AdDeliveryLedgerInsert): Promise<void>;
}

export interface PublishQueueProducer {
  add(name: string, data: PublishSocialPayload, opts: { jobId: string }): Promise<unknown>;
}

export interface RenderOrchestratorDeps {
  repo: RenderOrchestratorRepository;
  visualDeps: VisualWaterfallDeps;
  renderServiceUrl: string;
  internalServiceKey: string;
  fetchFn?: typeof fetch;
  publishQueue?: PublishQueueProducer;
  onPendingTelegramNotify?: (notice: PendingTelegramNotification) => Promise<void> | void;
  nowUtc?: () => Date;
  batchIdFn?: () => string;
}

export interface RenderOrchestratorResult {
  renderBatchId: string;
  generatedPostId: string;
  visualAsset: ResolvedVisualAsset;
  batchPayload: RenderBatchV2;
  renderResponse: RenderBatchHttpResponse;
  adDecisionsByAdapter: Record<string, AdDecisionResult>;
  ledgerRowsInserted: number;
  publishJobsEnqueued: number;
  telegramNotified: boolean;
}

function mapInventoryFormat(format: AdInventoryFormat): InventoryFormat {
  if (format === "CAROUSEL_OUTRO") return "CAROUSEL_OUTRO";
  if (format === "HEADER_PILL") return "HEADER_STRIPE";
  return "FOOTER_LOCKUP";
}

function resolveSurfaceHexForAdapter(adapterId: PlatformAdapterId): string {
  return adapterId === "li_editorial_paper_4_5_v2" ? LIGHT_SURFACE_HEX : DARK_SURFACE_HEX;
}

function mapEngineDecisionToContract(resolved: ResolvedAdTargetPayload): AdDecisionResult {
  const decision: AdEngineDecision = resolved.decision;
  if (!decision.active) {
    return {
      active: false,
      reason: decision.reason,
    };
  }
  return {
    active: true,
    flight_id: decision.flight_id,
    creative_kit_id: decision.creative_kit_id,
    inventory_format: mapInventoryFormat(decision.inventory_format),
    slot_height_px: resolved.slot_height_px,
    lockup_label: decision.lockup_label,
    resolved_logo_svg_url: decision.resolved_logo_svg_url,
    brand_accent_hex: decision.brand_accent_hex,
    surface_tint_hex: decision.surface_tint_hex,
    max_logo_height_px: decision.max_logo_height_px,
    clearspace_px: decision.clearspace_px,
    ...(resolved.outro_slide_asset_url
      ? { outro_slide_asset_url: resolved.outro_slide_asset_url }
      : {}),
  };
}

/**
 * Stage 4 Visual Asset Resolver & Render Orchestrator:
 * 1. Runs 4-tier copyright-safe visual waterfall (default focal point `{ x: 0.5, y: 0.35 }`).
 * 2. Evaluates 6-step deterministic `@newspulse/ad-decision-engine` per active platform.
 * 3. Assembles & validates strict `RenderBatchV2` JSON payload.
 * 4. Calls `POST ${renderServiceUrl}/v2/render-batch` with `X-Internal-Service-Key`.
 * 5. Persists `rendered_assets_jsonb` and inserts immutable `ad_delivery_ledger` rows for
 *    sponsored assets ONLY (zero rows on tragedy clusters!).
 * 6. Enqueues `publish-social` (if `TIER_1_AUTO` + `auto_publish_tier1_enabled === true`)
 *    OR notifies Telegram for `PENDING` drafts.
 */
export async function processVisualAndRenderBatch(
  generatedPostId: string,
  orgId: string,
  correlationId: string,
  deps: RenderOrchestratorDeps,
): Promise<RenderOrchestratorResult> {
  const post = await deps.repo.getGeneratedPost(generatedPostId, orgId);
  if (!post) {
    throw new Error(`generated_post not found: ${generatedPostId} (org=${orgId})`);
  }
  const [cluster, brand, flights, rollingCounts] = await Promise.all([
    deps.repo.getCluster(post.cluster_id, orgId),
    deps.repo.getBrand(post.brand_id, orgId),
    deps.repo.getActiveAdFlights(orgId),
    deps.repo.getRolling7dDeliveryCounts(orgId),
  ]);
  if (!cluster) {
    throw new Error(`story_cluster not found: ${post.cluster_id} (org=${orgId})`);
  }
  if (!brand) {
    throw new Error(`brand not found: ${post.brand_id} (org=${orgId})`);
  }

  const visualAsset = await resolveVisualAssetWaterfall(
    {
      orgId,
      category: cluster.category,
      tags: cluster.tags,
      altTextFallback: post.editorial_payload_jsonb.headline,
      ...(cluster.is_specific_local_person_or_incident !== undefined
        ? { isSpecificLocalPersonOrIncident: cluster.is_specific_local_person_or_incident }
        : {}),
    },
    deps.visualDeps,
  );

  const now = (deps.nowUtc ?? (() => new Date()))();
  const platformTargets: PlatformTarget[] = [];
  const adDecisionsByAdapter: Record<string, AdDecisionResult> = {};

  for (const adapterId of brand.active_platforms) {
    const resolved = resolveAdForTarget(
      {
        brand_id: brand.id,
        brand_language: brand.language_mode,
        platform: adapterId,
        category: cluster.category,
        surface_hex: resolveSurfaceHexForAdapter(adapterId),
        now_iso: now.toISOString(),
        safety: {
          sponsor_safe: cluster.sponsor_safe,
          safety_confidence: cluster.safety_confidence,
          sentiment: cluster.sentiment,
          story_text: cluster.story_text,
        },
        flights,
      },
      { rolling7dDeliveryCounts: rollingCounts },
    );

    const contractDecision = mapEngineDecisionToContract(resolved);
    adDecisionsByAdapter[adapterId] = contractDecision;
    platformTargets.push({
      adapter_id: adapterId,
      ad_decision: contractDecision,
    });
  }

  const renderBatchId = (deps.batchIdFn ?? randomUUID)();
  const batchPayload = RenderBatchV2Schema.parse({
    render_batch_id: renderBatchId,
    cluster_id: cluster.id,
    brand_id: brand.id,
    brand_design_tokens_version: post.token_version,
    editorial_payload: post.editorial_payload_jsonb,
    visual_asset: {
      asset_url: visualAsset.background_image_url ?? TYPOGRAPHIC_FALLBACK_SENTINEL_URL,
      focal_point: visualAsset.focal_point,
      asset_license_tier: visualAsset.asset_license_tier,
      alt_text: visualAsset.alt_text,
    },
    platform_targets: platformTargets,
  });

  const fetchFn = deps.fetchFn ?? fetch;
  const endpoint = `${deps.renderServiceUrl.replace(/\/+$/, "")}/v2/render-batch`;
  const res = await fetchFn(endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Internal-Service-Key": deps.internalServiceKey,
    },
    body: JSON.stringify(batchPayload),
  });
  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(`Render service failed (${res.status}): ${errText.slice(0, 300)}`);
  }
  const renderResponse = (await res.json()) as RenderBatchHttpResponse;

  // Build rendered_assets_jsonb map and insert immutable ad_delivery_ledger rows ONLY for active sponsors.
  const renderedAssetsMap: Record<string, unknown> = {
    render_batch_id: renderBatchId,
    visual_tier: visualAsset.tier,
    typographic_fallback: visualAsset.typographic_fallback,
    focal_point: visualAsset.focal_point,
    platforms: {} as Record<string, unknown>,
  };
  const platformsRecord = renderedAssetsMap["platforms"] as Record<string, unknown>;
  const previewUrls: Record<string, string> = {};

  let ledgerRowsInserted = 0;
  for (const item of renderResponse.results) {
    const decision = adDecisionsByAdapter[item.adapterId];
    previewUrls[item.adapterId] = item.primaryAsset.publicUrl;
    platformsRecord[item.adapterId] = {
      public_url: item.primaryAsset.publicUrl,
      r2_key: item.primaryAsset.r2Key,
      sha256_hash: item.primaryAsset.sha256Hash,
      width: item.width,
      height: item.height,
      ad_active: item.telemetry.adActive,
      ad_flight_id: item.telemetry.adFlightId,
    };

    if (decision?.active && item.telemetry.adActive) {
      await deps.repo.insertAdDeliveryLedger({
        org_id: orgId,
        flight_id: decision.flight_id,
        creative_kit_id: decision.creative_kit_id,
        generated_post_id: post.id,
        brand_id: brand.id,
        platform: item.adapterId,
        rendered_asset_r2_url: item.primaryAsset.publicUrl,
        verified_hash: item.telemetry.verifiedHash,
      });
      ledgerRowsInserted += 1;
    }
  }

  await deps.repo.saveRenderedAssets({
    postId: post.id,
    orgId,
    renderBatchId,
    visualAssetId: visualAsset.asset_id,
    renderedAssetsJsonb: renderedAssetsMap,
  });

  // Post-render routing: auto-publish ONLY when TIER_1_AUTO + opt-in + AUTO_APPROVED.
  let publishJobsEnqueued = 0;
  let telegramNotified = false;
  const shouldAutoPublish =
    post.risk_tier === "TIER_1_AUTO" &&
    post.approval_status === "AUTO_APPROVED" &&
    brand.auto_publish_tier1_enabled === true &&
    deps.publishQueue !== undefined;

  if (shouldAutoPublish && deps.publishQueue) {
    for (const adapterId of brand.active_platforms) {
      const idempotencyKey = makeJobId("publish", [orgId, post.id, brand.id, adapterId]);
      await deps.publishQueue.add(
        "publish-social",
        {
          org_id: orgId,
          generated_post_id: post.id,
          brand_id: brand.id,
          platform: adapterId,
          idempotency_key: idempotencyKey,
          correlation_id: correlationId,
        },
        { jobId: idempotencyKey },
      );
      publishJobsEnqueued += 1;
    }
  } else if (deps.onPendingTelegramNotify) {
    await deps.onPendingTelegramNotify({
      orgId,
      generatedPostId: post.id,
      brandId: brand.id,
      riskTier: post.risk_tier,
      renderBatchId,
      previewUrls,
    });
    telegramNotified = true;
  }

  return {
    renderBatchId,
    generatedPostId: post.id,
    visualAsset,
    batchPayload,
    renderResponse,
    adDecisionsByAdapter,
    ledgerRowsInserted,
    publishJobsEnqueued,
    telegramNotified,
  };
}
