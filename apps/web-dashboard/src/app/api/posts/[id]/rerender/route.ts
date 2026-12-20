import { randomUUID } from "node:crypto";
import {
  EditorialPayloadSchema,
  RenderBatchV2Schema,
  type PlatformAdapterId,
} from "@newspulse/shared-contracts";
import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getActiveOrgContext } from "@/lib/auth/org-context";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const RerenderBodySchema = z
  .object({
    patch: z
      .object({
        kicker: z.string().trim().min(2).max(64).optional(),
        headline: z.string().trim().min(6).max(200).optional(),
        highlight_token: z.string().trim().min(1).max(60).optional(),
        caption_text: z.string().trim().min(4).max(2200).optional(),
      })
      .strict()
      .optional(),
    forceStripAd: z.boolean().optional(),
  })
  .strict();

const DEFAULT_ADAPTERS: PlatformAdapterId[] = [
  "ig_magazine_4_5_v2",
  "fb_feed_4_5_v2",
  "li_editorial_paper_4_5_v2",
  "x_split_pane_16_9_v2",
  "story_vertical_9_16_v2",
  "telegram_card_16_9_v2",
];

/**
 * Authenticated `POST /api/posts/[id]/rerender`:
 * - Validates optional copy edits strictly with `EditorialPayloadSchema.strict()` (zero CSS/hex/HTML).
 * - Optionally forces `story_clusters.sponsor_safe = false` ("Strip Ad override").
 * - Dispatches `POST ${RENDER_SERVICE_URL}/v2/render-batch` using server-only `RENDER_INTERNAL_SERVICE_KEY`.
 */
export async function POST(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const { id: postId } = await context.params;

  let orgCtx;
  try {
    orgCtx = await getActiveOrgContext();
  } catch {
    return NextResponse.json({ error: "UNAUTHORIZED" }, { status: 401 });
  }

  if (!["OWNER", "ADMIN", "EDITOR"].includes(orgCtx.role)) {
    return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  }

  let bodyParsed;
  try {
    const json = await request.json();
    bodyParsed = RerenderBodySchema.parse(json ?? {});
  } catch (err) {
    return NextResponse.json(
      { error: "INVALID_BODY", message: err instanceof Error ? err.message : "Bad request" },
      { status: 400 },
    );
  }

  const supabase = await createSupabaseServerClient();
  const { data: post, error: postErr } = await supabase
    .from("generated_posts")
    .select(
      "id, org_id, cluster_id, brand_id, token_version, editorial_payload_jsonb, rendered_assets_jsonb, brands(active_platforms)",
    )
    .eq("id", postId)
    .eq("org_id", orgCtx.orgId)
    .single();

  if (postErr || !post) {
    return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });
  }

  // Merge inline quick edits and validate strictly against EditorialPayloadSchema.strict().
  const existingPayload = (post.editorial_payload_jsonb ?? {}) as Record<string, unknown>;
  const candidatePayload = {
    ...existingPayload,
    ...(bodyParsed.patch?.kicker !== undefined ? { kicker: bodyParsed.patch.kicker } : {}),
    ...(bodyParsed.patch?.headline !== undefined ? { headline: bodyParsed.patch.headline } : {}),
    ...(bodyParsed.patch?.highlight_token !== undefined
      ? { highlight_token: bodyParsed.patch.highlight_token }
      : {}),
    ...(bodyParsed.patch?.caption_text !== undefined
      ? { caption_text: bodyParsed.patch.caption_text }
      : {}),
  };

  const validated = EditorialPayloadSchema.safeParse(candidatePayload);
  if (!validated.success) {
    return NextResponse.json(
      {
        error: "EDITORIAL_VALIDATION_FAILED",
        issues: validated.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`),
      },
      { status: 422 },
    );
  }

  if (bodyParsed.forceStripAd) {
    await supabase
      .from("story_clusters")
      .update({ sponsor_safe: false, safety_confidence: 1.0 })
      .eq("id", post.cluster_id)
      .eq("org_id", orgCtx.orgId);
  }

  if (bodyParsed.patch) {
    await supabase
      .from("generated_posts")
      .update({ editorial_payload_jsonb: validated.data })
      .eq("id", postId)
      .eq("org_id", orgCtx.orgId);
  }

  const renderServiceUrl = process.env["RENDER_SERVICE_URL"];
  const internalKey = process.env["RENDER_INTERNAL_SERVICE_KEY"];
  if (!renderServiceUrl || !internalKey) {
    return NextResponse.json({
      ok: true,
      rerendered: false,
      message: "Draft updated; RENDER_SERVICE_URL not configured in this environment.",
      editorialPayload: validated.data,
      strippedAd: Boolean(bodyParsed.forceStripAd),
    });
  }

  const brandRel = post.brands as
    { active_platforms?: string[] } | Array<{ active_platforms?: string[] }> | null;
  const brandPlatforms = Array.isArray(brandRel)
    ? brandRel[0]?.active_platforms
    : brandRel?.active_platforms;
  const adapters = (
    brandPlatforms && brandPlatforms.length > 0 ? brandPlatforms : DEFAULT_ADAPTERS
  ) as PlatformAdapterId[];

  const renderBatchId = randomUUID();
  const batchPayload = RenderBatchV2Schema.parse({
    render_batch_id: renderBatchId,
    cluster_id: post.cluster_id,
    brand_id: post.brand_id,
    brand_design_tokens_version: post.token_version,
    editorial_payload: validated.data,
    visual_asset: {
      asset_url: "https://assets.newspulse.internal/typographic-fallback.svg",
      focal_point: { x: 0.5, y: 0.35 },
      asset_license_tier: "OWNED_ORIGINAL",
      alt_text: validated.data.headline.slice(0, 240),
    },
    platform_targets: adapters.map((adapter_id) => ({
      adapter_id,
      ad_decision: {
        active: false,
        reason: bodyParsed.forceStripAd ? "TRAGEDY_AD_BLOCKED" : "NO_ELIGIBLE_FLIGHT",
      },
    })),
  });

  const t0 = Date.now();
  const res = await fetch(`${renderServiceUrl.replace(/\/+$/, "")}/v2/render-batch`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Internal-Service-Key": internalKey,
    },
    body: JSON.stringify(batchPayload),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    return NextResponse.json(
      { error: "RENDER_SERVICE_ERROR", status: res.status, message: errText.slice(0, 200) },
      { status: 502 },
    );
  }

  const renderResult = (await res.json()) as {
    results: Array<{
      adapterId: string;
      width: number;
      height: number;
      primaryAsset: { publicUrl: string; r2Key: string; sha256Hash: string };
      telemetry: { adActive: boolean; adFlightId: string | null };
    }>;
  };

  const platformsMap: Record<string, unknown> = {};
  for (const item of renderResult.results) {
    platformsMap[item.adapterId] = {
      public_url: item.primaryAsset.publicUrl,
      r2_key: item.primaryAsset.r2Key,
      sha256_hash: item.primaryAsset.sha256Hash,
      width: item.width,
      height: item.height,
      ad_active: item.telemetry.adActive,
      ad_flight_id: item.telemetry.adFlightId,
    };
  }

  const nextRenderedAssets = {
    render_batch_id: renderBatchId,
    typographic_fallback: true,
    platforms: platformsMap,
  };

  await supabase
    .from("generated_posts")
    .update({ rendered_assets_jsonb: nextRenderedAssets })
    .eq("id", postId)
    .eq("org_id", orgCtx.orgId);

  return NextResponse.json({
    ok: true,
    rerendered: true,
    renderBatchId,
    renderDurationMs: Date.now() - t0,
    renderedAssets: nextRenderedAssets,
    editorialPayload: validated.data,
    strippedAd: Boolean(bodyParsed.forceStripAd),
  });
}
