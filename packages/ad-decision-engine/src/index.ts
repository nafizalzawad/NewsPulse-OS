/**
 * Pure deterministic PR AdOps decision engine for @newspulse/ad-decision-engine.
 * P22 implements Steps 1–3 (`tragedy-gate.ts` and `eligibility-filter.ts`).
 * Steps 4–6 (`competitor-firewall`, `sov-rotation`, `svg/hot-re-render`) remain for P23.
 */
export * from "./types.js";
export * from "./tragedy-gate.js";
export * from "./eligibility-filter.js";
export * from "./competitor-firewall.js";
export * from "./sov-rotator.js";
export * from "./db-ad-resolver.js";

import { applyCompetitorFirewall } from "./competitor-firewall.js";
import { filterEligibleFlights } from "./eligibility-filter.js";
import { selectWinningFlightBySoV } from "./sov-rotator.js";
import { evaluateTragedyGate } from "./tragedy-gate.js";
import type {
  AdCreativeKitSpec,
  AdDecisionEngineInput,
  AdEngineDecision,
  AffectedPendingDraft,
  ChangedFlightEvent,
  PendingDraftSnapshot,
} from "./types.js";

export function selectSponsorLogoVariant(
  _surfaceHex: string,
  _kit: AdCreativeKitSpec,
): { variant: "logo_on_dark_svg" | "logo_on_light_svg"; url: string } {
  throw new Error("NOT_IMPLEMENTED_TDD_RED: selectSponsorLogoVariant");
}

export function evaluateAdDecision(input: AdDecisionEngineInput): AdEngineDecision {
  // Step 1 — Default-Closed Tragedy & Brand-Safety Hard Gate
  const safetyResult = evaluateTragedyGate(input.safety);
  if (!safetyResult.safe) {
    return {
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
    };
  }

  // Step 4 — Bilingual Competitor Collision Firewall
  const firewall = applyCompetitorFirewall(filtered.eligibleAfterStep3, input.safety.story_text);
  const collidedFlightIds = firewall.blockedFlights.map((b) => b.flightId);

  if (firewall.eligibleFlights.length === 0) {
    return {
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
    };
  }

  // Step 5 — Priority Tier & 7-Day Rolling Deficit SoV Rotation
  const rotation = selectWinningFlightBySoV(firewall.eligibleFlights);
  const winner = rotation.winner;
  if (!winner) {
    throw new Error("Unreachable: rotation.winner null after non-empty firewall result");
  }
  return {
    active: true,
    flight_id: winner.id,
    campaign_id: winner.campaign_id,
    advertiser_id: winner.advertiser.id,
    creative_kit_id: winner.creative_kit_id,
    inventory_format: winner.inventory_format,
    priority_tier: winner.priority_tier,
    lockup_label:
      input.brand_language === "EN"
        ? winner.creative_kit.lockup_label_en
        : winner.creative_kit.lockup_label_bn,
    svg_variant: "logo_on_dark_svg",
    resolved_logo_svg_url: winner.creative_kit.logo_on_dark_svg_url,
    brand_accent_hex: winner.creative_kit.brand_accent_hex,
    surface_tint_hex: winner.creative_kit.surface_tint_hex,
    max_logo_height_px: winner.creative_kit.max_logo_height_px,
    clearspace_px: winner.creative_kit.clearspace_px,
    decision_trace: {
      step_reached: 5,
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
      ],
    },
  };
}

export function computeAffectedPendingDrafts(
  _pendingDrafts: readonly PendingDraftSnapshot[],
  _event: ChangedFlightEvent,
): AffectedPendingDraft[] {
  throw new Error("NOT_IMPLEMENTED_TDD_RED: computeAffectedPendingDrafts");
}
