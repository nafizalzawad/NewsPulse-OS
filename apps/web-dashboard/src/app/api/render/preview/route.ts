import { randomUUID } from "node:crypto";
import { assertTokenAccessibility } from "@newspulse/design-tokens";
import {
  BrandDesignTokensSchema,
  RenderBatchV2Schema,
  type AdDecisionResult,
} from "@newspulse/shared-contracts";
import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getActiveOrgContext } from "@/lib/auth/org-context";
import {
  MOCK_FLIGHT_ID,
  MOCK_SPONSOR_KIT_ID,
  PREVIEW_SIX_ADAPTERS,
  PREVIEW_SPONSOR_KIT,
  STRESS_TEST_FIXTURES,
  type PreviewSponsorMode,
} from "@/lib/design-studio/fixtures";

const PreviewRequestSchema = z
  .object({
    tokens: BrandDesignTokensSchema,
    fixtureId: z.enum([
      "normal_bn_economy",
      "extreme_bn_conjunct",
      "typographic_fallback",
      "en_executive_brief",
    ]),
    sponsorMode: z.enum(["sponsor_on", "carousel_outro", "tragedy_off"]),
  })
  .strict();

function buildPreviewAdDecision(
  adapterId: string,
  sponsorMode: PreviewSponsorMode,
): AdDecisionResult {
  if (sponsorMode === "tragedy_off") {
    return { active: false, reason: "TRAGEDY_AD_BLOCKED" };
  }
  const isLight = adapterId === "li_editorial_paper_4_5_v2";
  const isCarousel = adapterId === "ig_carousel_4_5_v2";
  return {
    active: true,
    flight_id: MOCK_FLIGHT_ID,
    creative_kit_id: MOCK_SPONSOR_KIT_ID,
    inventory_format:
      sponsorMode === "carousel_outro" && isCarousel
        ? "CAROUSEL_OUTRO"
        : isLight
          ? "HEADER_STRIPE"
          : "FOOTER_LOCKUP",
    slot_height_px: isLight ? 72 : adapterId === "x_split_pane_16_9_v2" ? 84 : 112,
    lockup_label: isLight ? "POWERED BY" : "পরিবেশনায়",
    resolved_logo_svg_url: isLight
      ? PREVIEW_SPONSOR_KIT.logo_on_light_svg_url
      : PREVIEW_SPONSOR_KIT.logo_on_dark_svg_url,
    brand_accent_hex: PREVIEW_SPONSOR_KIT.brand_accent_hex,
    surface_tint_hex: isLight ? "#F1F0EC" : "#181C24",
    max_logo_height_px: PREVIEW_SPONSOR_KIT.max_logo_height_px,
    clearspace_px: PREVIEW_SPONSOR_KIT.clearspace_px,
    ...(sponsorMode === "carousel_outro" && isCarousel && PREVIEW_SPONSOR_KIT.outro_slide_asset_url
      ? { outro_slide_asset_url: PREVIEW_SPONSOR_KIT.outro_slide_asset_url }
      : {}),
  };
}

/**
 * Authenticated proxy `POST /api/render/preview` -> Docker `render-service /v2/preview`.
 * Zero external CDN calls, zero R2 writes, server-only `RENDER_INTERNAL_SERVICE_KEY`.
 */
export async function POST(request: NextRequest) {
  try {
    await getActiveOrgContext();
  } catch {
    return NextResponse.json({ error: "UNAUTHORIZED" }, { status: 401 });
  }

  let parsed;
  try {
    parsed = PreviewRequestSchema.parse(await request.json());
  } catch (err) {
    return NextResponse.json(
      {
        error: "INVALID_PREVIEW_PAYLOAD",
        message: err instanceof Error ? err.message : "Bad input",
      },
      { status: 400 },
    );
  }

  const wcag = assertTokenAccessibility(parsed.tokens);
  const renderServiceUrl = process.env["RENDER_SERVICE_URL"];
  const internalKey = process.env["RENDER_INTERNAL_SERVICE_KEY"];

  if (!renderServiceUrl || !internalKey) {
    return NextResponse.json({
      ok: true,
      mode: "simulated",
      wcag,
      previews: [],
      message: "RENDER_SERVICE_URL not configured — displaying live CSS token wireframe preview.",
    });
  }

  const fixture = STRESS_TEST_FIXTURES[parsed.fixtureId];
  const batch = RenderBatchV2Schema.parse({
    render_batch_id: randomUUID(),
    cluster_id: "33333333-3333-4333-8333-333333333333",
    brand_id: "22222222-2222-4222-8222-222222222222",
    brand_design_tokens_version: parsed.tokens.token_version,
    editorial_payload: fixture.editorialPayload,
    visual_asset: {
      asset_url: fixture.assetUrl,
      focal_point: { x: 0.5, y: 0.35 },
      asset_license_tier: "OWNED_ORIGINAL",
      alt_text: fixture.editorialPayload.headline.slice(0, 240),
    },
    platform_targets: PREVIEW_SIX_ADAPTERS.map((adapter_id) => ({
      adapter_id,
      ad_decision: buildPreviewAdDecision(adapter_id, parsed.sponsorMode),
    })),
  });

  const res = await fetch(`${renderServiceUrl.replace(/\/+$/, "")}/v2/preview`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Internal-Service-Key": internalKey,
    },
    body: JSON.stringify({
      batch,
      tokens: parsed.tokens,
      creative_kits:
        parsed.sponsorMode === "tragedy_off" ? {} : { [MOCK_SPONSOR_KIT_ID]: PREVIEW_SPONSOR_KIT },
    }),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    return NextResponse.json(
      { error: "RENDER_PREVIEW_FAILED", status: res.status, message: errText.slice(0, 200) },
      { status: 502 },
    );
  }

  const data = (await res.json()) as {
    totalDurationMs: number;
    previews: Array<{
      adapterId: string;
      width: number;
      height: number;
      dataUrl: string;
    }>;
  };

  return NextResponse.json({
    ok: true,
    mode: "docker-harfbuzz",
    wcag,
    totalDurationMs: data.totalDurationMs,
    previews: data.previews,
  });
}
