import { selectHarmonizedSponsorSvg } from "@newspulse/design-tokens";
import { applyCompetitorFirewall } from "./competitor-firewall.js";
import { filterEligibleFlights } from "./eligibility-filter.js";
import { selectWinningFlightBySoV } from "./sov-rotator.js";
import { evaluateTragedyGate } from "./tragedy-gate.js";
import type {
  AdCreativeKitSpec,
  AdDecisionEngineInput,
  AdEngineDecision,
  AdInventoryFormat,
} from "./types.js";

/**
 * Canonical platform adapter PR slot heights (px) matching NewsPulse OS v2.0 layout adapters.
 */
export const AD_SLOT_HEIGHT_BY_PLATFORM: Readonly<Record<string, number>> = {
  INSTAGRAM: 116,
  IG_MAGAZINE_4_5_V2: 116,
  IG_CAROUSEL_4_5_V2: 116,
  FACEBOOK: 112,
  FB_FEED_4_5_V2: 112,
  FB_BREAKING_1_1_V2: 112,
  LINKEDIN: 72,
  LI_EDITORIAL_PAPER_4_5_V2: 72,
  X: 84,
  X_SPLIT_PANE_16_9_V2: 84,
  STORIES: 88,
  STORY_VERTICAL_9_16_V2: 88,
  TELEGRAM: 80,
  TELEGRAM_CARD_16_9_V2: 80,
};

export interface ResolvedSponsorLogo {
  variant: "logo_on_dark_svg" | "logo_on_light_svg";
  url: string;
}

export interface ResolveAdTargetOptions {
  rolling7dDeliveryCounts?: Readonly<Record<string, number>> | ReadonlyMap<string, number>;
  inventoryFormatOverride?: AdInventoryFormat;
}

export interface ResolvedAdTargetPayload {
  decision: AdEngineDecision;
  slot_height_px: number;
  outro_slide_asset_url?: string;
  evaluation_duration_ms: number;
}

/**
 * Resolve exact platform slot height (px) for the active target format.
 */
export function resolvePlatformSlotHeightPx(
  platform: string,
  inventoryFormat: AdInventoryFormat,
): number {
  const key = platform.trim().toUpperCase();
  if (key === "LINKEDIN" || key === "LI_EDITORIAL_PAPER_4_5_V2") {
    return inventoryFormat === "FOOTER_RIBBON" ? 92 : 72;
  }
  return AD_SLOT_HEIGHT_BY_PLATFORM[key] ?? 96;
}

/**
 * Resolve language-appropriate bilingual lockup label.
 */
export function resolveLockupLabel(
  brandLanguage: "BN" | "EN" | "BILINGUAL",
  kit: AdCreativeKitSpec,
): string {
  return brandLanguage === "EN" ? kit.lockup_label_en : kit.lockup_label_bn;
}

/**
 * Step 6 — Luminance-Matched Sponsor SVG Selection backed by `@newspulse/design-tokens`
 * `selectHarmonizedSponsorSvg()`. Always evaluates the actual resolved card surface hex
 * (`#0B0E14` dark → `logo_on_dark_svg`, `#F7F6F2` light paper → `logo_on_light_svg`).
 */
export function selectSponsorLogoVariant(
  surfaceHex: string,
  kit: AdCreativeKitSpec,
): ResolvedSponsorLogo {
  const harmonized = selectHarmonizedSponsorSvg(surfaceHex, {
    id: kit.id,
    advertiser_id: kit.advertiser_id,
    lockup_label: kit.lockup_label_en,
    logo_on_dark_svg_url: kit.logo_on_dark_svg_url,
    logo_on_light_svg_url: kit.logo_on_light_svg_url,
    logo_mono_svg_url: kit.logo_mono_svg_url,
    brand_accent_hex: kit.brand_accent_hex,
    // Override with the actual target card surface so ivory paper always picks logo_on_light_svg.
    surface_tint_hex: surfaceHex,
    max_logo_height_px: kit.max_logo_height_px,
    clearspace_px: kit.clearspace_px,
  });

  if (harmonized.surfaceMode === "light") {
    return { variant: "logo_on_light_svg", url: kit.logo_on_light_svg_url };
  }
  return { variant: "logo_on_dark_svg", url: kit.logo_on_dark_svg_url };
}

/**
 * Full 6-step deterministic orchestrator (`< 25ms`, typically `< 0.5ms` in memory).
 */
export function resolveAdForTarget(
  input: AdDecisionEngineInput,
  options?: ResolveAdTargetOptions,
): ResolvedAdTargetPayload {
  const t0 = performance.now();

  // Step 1 — Default-Closed Tragedy & Brand-Safety Hard Gate
  const safetyResult = evaluateTragedyGate(input.safety);
  if (!safetyResult.safe) {
    return {
      decision: {
        active: false,
        reason: "TRAGEDY_AD_BLOCKED",
        ad_slot_height_px: 0,
        decision_trace: {
          step_reached: 1,
          eligible_after_step2: [],
          eligible_after_step3: [],
          collided_flight_ids: [],
          winning_priority_tier: null,
          sov_scores: [],
          reason_codes: safetyResult.matchedSignals,
        },
      },
      slot_height_px: 0,
      evaluation_duration_ms: Number((performance.now() - t0).toFixed(3)),
    };
  }

  // Steps 2 & 3 — BST Time-Window, Caps & Targeting
  const filtered = filterEligibleFlights(input);
  const eligibleAfterStep2Ids = filtered.eligibleAfterStep2.map((f) => f.id);
  const eligibleAfterStep3Ids = filtered.eligibleAfterStep3.map((f) => f.id);

  if (filtered.eligibleAfterStep3.length === 0) {
    const reason =
      filtered.eligibleAfterStep2.length === 0 && filtered.anyCapReached
        ? "CAP_REACHED"
        : "NO_ELIGIBLE_FLIGHT";
    return {
      decision: {
        active: false,
        reason,
        ad_slot_height_px: 0,
        decision_trace: {
          step_reached: filtered.eligibleAfterStep2.length === 0 ? 2 : 3,
          eligible_after_step2: eligibleAfterStep2Ids,
          eligible_after_step3: eligibleAfterStep3Ids,
          collided_flight_ids: [],
          winning_priority_tier: null,
          sov_scores: [],
          reason_codes: filtered.diagnostics.map((d) => `${d.flight_id}:${d.reason}`),
        },
      },
      slot_height_px: 0,
      evaluation_duration_ms: Number((performance.now() - t0).toFixed(3)),
    };
  }

  // Step 4 — Bilingual Competitor Collision Firewall
  const firewall = applyCompetitorFirewall(filtered.eligibleAfterStep3, input.safety.story_text);
  const collidedFlightIds = firewall.blockedFlights.map((b) => b.flightId);

  if (firewall.eligibleFlights.length === 0) {
    return {
      decision: {
        active: false,
        reason: "COMPETITOR_COLLISION_ALL",
        ad_slot_height_px: 0,
        decision_trace: {
          step_reached: 4,
          eligible_after_step2: eligibleAfterStep2Ids,
          eligible_after_step3: eligibleAfterStep3Ids,
          collided_flight_ids: collidedFlightIds,
          winning_priority_tier: null,
          sov_scores: [],
          reason_codes: firewall.blockedFlights.map(
            (b) => `${b.flightId}:COMPETITOR_COLLISION:${b.matchedKeyword}`,
          ),
        },
      },
      slot_height_px: 0,
      evaluation_duration_ms: Number((performance.now() - t0).toFixed(3)),
    };
  }

  // Step 5 — Priority Tier & 7-Day Rolling Deficit SoV Rotation
  const rotation = selectWinningFlightBySoV(
    firewall.eligibleFlights,
    options?.rolling7dDeliveryCounts,
  );
  const winner = rotation.winner;
  if (!winner) {
    throw new Error("Unreachable: rotation.winner null after non-empty firewall result");
  }

  // Step 6 — Luminance SVG Selection & Lockup Assembly
  const inventoryFormat = options?.inventoryFormatOverride ?? winner.inventory_format;
  const logo = selectSponsorLogoVariant(input.surface_hex, winner.creative_kit);
  const lockupLabel = resolveLockupLabel(input.brand_language, winner.creative_kit);
  const slotHeightPx = resolvePlatformSlotHeightPx(input.platform, inventoryFormat);
  const outroUrl =
    inventoryFormat === "CAROUSEL_OUTRO" ? winner.creative_kit.outro_slide_asset_url : undefined;

  return {
    decision: {
      active: true,
      flight_id: winner.id,
      campaign_id: winner.campaign_id,
      advertiser_id: winner.advertiser.id,
      creative_kit_id: winner.creative_kit_id,
      inventory_format: inventoryFormat,
      priority_tier: winner.priority_tier,
      lockup_label: lockupLabel,
      svg_variant: logo.variant,
      resolved_logo_svg_url: logo.url,
      brand_accent_hex: winner.creative_kit.brand_accent_hex,
      surface_tint_hex: winner.creative_kit.surface_tint_hex,
      max_logo_height_px: winner.creative_kit.max_logo_height_px,
      clearspace_px: winner.creative_kit.clearspace_px,
      decision_trace: {
        step_reached: 6,
        eligible_after_step2: eligibleAfterStep2Ids,
        eligible_after_step3: eligibleAfterStep3Ids,
        collided_flight_ids: collidedFlightIds,
        winning_priority_tier: rotation.winningPriorityTier,
        sov_scores: rotation.sovScores,
        reason_codes: [
          ...filtered.diagnostics.map((d) => `${d.flight_id}:${d.reason}`),
          ...firewall.blockedFlights.map(
            (b) => `${b.flightId}:COMPETITOR_COLLISION:${b.matchedKeyword}`,
          ),
          `SELECTED:${winner.id}:${logo.variant}:${slotHeightPx}px`,
        ],
      },
    },
    slot_height_px: slotHeightPx,
    ...(outroUrl !== undefined ? { outro_slide_asset_url: outroUrl } : {}),
    evaluation_duration_ms: Number((performance.now() - t0).toFixed(3)),
  };
}
