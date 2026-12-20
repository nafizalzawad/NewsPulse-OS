import { describe, expect, it } from "vitest";
import {
  computeAffectedPendingDrafts,
  resolveAdForTarget,
  resolvePlatformSlotHeightPx,
  type AdDecisionEngineInput,
  type AdFlightCandidate,
  type PendingDraftSnapshot,
} from "./index.js";

function makeFlight(overrides: Partial<AdFlightCandidate> = {}): AdFlightCandidate {
  const advertiser = overrides.advertiser ?? {
    id: "adv-bkash",
    client_name: "bKash",
    competitor_block_keywords: ["Nagad"],
    competitor_block_keywords_bn: ["নগদ"],
    active_status: true,
  };
  const kit = overrides.creative_kit ?? {
    id: `kit-${advertiser.id}`,
    advertiser_id: advertiser.id,
    version: 2,
    logo_on_dark_svg_url: "https://cdn.newspulse.bd/on-dark.svg",
    logo_on_light_svg_url: "https://cdn.newspulse.bd/on-light.svg",
    logo_mono_svg_url: "https://cdn.newspulse.bd/mono.svg",
    brand_accent_hex: "#E2136E",
    surface_tint_hex: "#1F0814",
    lockup_label_en: "PRESENTED BY",
    lockup_label_bn: "পরিবেশনায়",
    clearspace_px: 14,
    max_logo_height_px: 44,
    outro_slide_asset_url: "https://cdn.newspulse.bd/bkash-outro.png",
  };
  return {
    id: "flight-bkash",
    campaign_id: "camp-bkash",
    creative_kit_id: kit.id,
    advertiser,
    creative_kit: kit,
    inventory_format: "FOOTER_RIBBON",
    target_brand_ids: ["brand-1"],
    target_platforms: ["INSTAGRAM", "FACEBOOK", "LINKEDIN", "X", "STORIES", "TELEGRAM"],
    included_categories: ["ALL"],
    excluded_categories: [],
    priority_tier: 2,
    sov_weight: 60,
    start_at_bst: "2026-12-21T00:00:00+06:00",
    end_at_bst: "2026-12-28T23:59:59+06:00",
    daily_post_cap: 200,
    today_delivered_count: 0,
    total_post_cap: 500,
    delivered_posts: 0,
    delivered_last_7d: 0,
    last_served_at: null,
    status: "ACTIVE",
    ...overrides,
  };
}

function makeInput(overrides: Partial<AdDecisionEngineInput> = {}): AdDecisionEngineInput {
  return {
    brand_id: "brand-1",
    brand_language: "BN",
    platform: "INSTAGRAM",
    category: "ECONOMY",
    surface_hex: "#0B0E14",
    now_iso: "2026-12-21T12:00:00+06:00",
    safety: {
      sponsor_safe: true,
      safety_confidence: 0.96,
      sentiment: "POSITIVE",
      story_text: "বাংলাদেশ ব্যাংকের নতুন নীতিমালায় রপ্তানি আয় ১২ শতাংশ বেড়েছে।",
    },
    flights: [makeFlight()],
    ...overrides,
  };
}

describe("Step 6 — ad-payload-builder & hot-rerender-planner", () => {
  it("resolves exact platform adapter slot_height_px and CAROUSEL_OUTRO asset URL", () => {
    expect(resolvePlatformSlotHeightPx("INSTAGRAM", "FOOTER_RIBBON")).toBe(116);
    expect(resolvePlatformSlotHeightPx("FACEBOOK", "FOOTER_RIBBON")).toBe(112);
    expect(resolvePlatformSlotHeightPx("LINKEDIN", "HEADER_PILL")).toBe(72);
    expect(resolvePlatformSlotHeightPx("LINKEDIN", "FOOTER_RIBBON")).toBe(92);
    expect(resolvePlatformSlotHeightPx("X", "FOOTER_RIBBON")).toBe(84);
    expect(resolvePlatformSlotHeightPx("STORIES", "FOOTER_RIBBON")).toBe(88);
    expect(resolvePlatformSlotHeightPx("TELEGRAM", "FOOTER_RIBBON")).toBe(80);

    const payload = resolveAdForTarget(makeInput(), {
      inventoryFormatOverride: "CAROUSEL_OUTRO",
    });
    expect(payload.decision.active).toBe(true);
    expect(payload.slot_height_px).toBe(116);
    expect(payload.outro_slide_asset_url).toBe("https://cdn.newspulse.bd/bkash-outro.png");
    expect(payload.decision.decision_trace.step_reached).toBe(6);
  });

  it("handles EMERGENCY_SPONSOR_KILL with queue_priority 1 and strips the killed advertiser", () => {
    const bkash = makeFlight();
    const gp = makeFlight({
      id: "flight-gp",
      advertiser: {
        id: "adv-gp",
        client_name: "Grameenphone",
        competitor_block_keywords: ["Robi"],
        competitor_block_keywords_bn: ["রবি"],
        active_status: true,
      },
    });
    const drafts: PendingDraftSnapshot[] = [
      {
        draft_id: "d-kill-swap",
        previous_flight_id: "flight-bkash",
        previous_advertiser_id: "adv-bkash",
        input: makeInput({ flights: [bkash, gp] }),
      },
      {
        draft_id: "d-kill-empty",
        previous_flight_id: "flight-bkash",
        previous_advertiser_id: "adv-bkash",
        input: makeInput({ flights: [bkash] }),
      },
      {
        draft_id: "d-gp-safe",
        previous_flight_id: "flight-gp",
        previous_advertiser_id: "adv-gp",
        input: makeInput({ flights: [gp] }),
      },
    ];

    const affected = computeAffectedPendingDrafts(drafts, {
      change_type: "EMERGENCY_SPONSOR_KILL",
      advertiser_id: "adv-bkash",
    });
    expect(affected).toHaveLength(2);
    expect(affected[0]?.queue_priority).toBe(1);
    expect(affected[0]?.next_flight_id).toBe("flight-gp");
    expect(affected[1]?.queue_priority).toBe(1);
    expect(affected[1]?.next_flight_id).toBeNull();
    expect(affected[1]?.next_decision.active).toBe(false);
  });

  it("prevents redundant re-renders on CREATIVE_KIT_UPDATED when kit version is unchanged", () => {
    const bkash = makeFlight();
    const drafts: PendingDraftSnapshot[] = [
      {
        draft_id: "d-stale",
        previous_flight_id: "flight-bkash",
        previous_creative_kit_id: "kit-adv-bkash",
        previous_creative_kit_version: 1,
        input: makeInput({ flights: [bkash] }),
      },
      {
        draft_id: "d-current",
        previous_flight_id: "flight-bkash",
        previous_creative_kit_id: "kit-adv-bkash",
        previous_creative_kit_version: 2,
        input: makeInput({ flights: [bkash] }),
      },
    ];

    const affected = computeAffectedPendingDrafts(drafts, {
      change_type: "CREATIVE_KIT_UPDATED",
      creative_kit_id: "kit-adv-bkash",
      creative_kit_version: 2,
    });
    expect(affected).toHaveLength(1);
    expect(affected[0]?.draft_id).toBe("d-stale");
    expect(affected[0]?.queue_priority).toBe(5);
  });

  it("executes single full 6-step decision in < 5ms average in memory", () => {
    const flights = [
      makeFlight({ id: "f1", sov_weight: 60, delivered_last_7d: 12 }),
      makeFlight({
        id: "f2",
        sov_weight: 40,
        delivered_last_7d: 8,
        advertiser: {
          id: "adv-gp",
          client_name: "Grameenphone",
          competitor_block_keywords: ["Robi", "Banglalink"],
          competitor_block_keywords_bn: ["রবি", "বাংলালিংক"],
          active_status: true,
        },
      }),
    ];
    const input = makeInput({ flights });

    const iterations = 100;
    const t0 = performance.now();
    for (let i = 0; i < iterations; i += 1) {
      const res = resolveAdForTarget(input);
      expect(res.decision.active).toBe(true);
    }
    const avgMs = (performance.now() - t0) / iterations;
    expect(avgMs).toBeLessThan(5);
  });
});
