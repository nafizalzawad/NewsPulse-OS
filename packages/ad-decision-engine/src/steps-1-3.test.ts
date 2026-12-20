import { describe, expect, it } from "vitest";
import {
  BANGLA_CRISIS_TERMS,
  ENGLISH_CRISIS_TERMS,
  evaluateTragedyGate,
  filterEligibleFlights,
  getBstDateKey,
  normalizeBanglaForSafety,
  type AdDecisionEngineInput,
  type AdFlightCandidate,
} from "./index.js";

const SAMPLE_FLIGHT: AdFlightCandidate = {
  id: "f-1",
  campaign_id: "c-1",
  creative_kit_id: "k-1",
  advertiser: {
    id: "adv-1",
    client_name: "bKash",
    competitor_block_keywords: [],
    competitor_block_keywords_bn: [],
    active_status: true,
  },
  creative_kit: {
    id: "k-1",
    advertiser_id: "adv-1",
    logo_on_dark_svg_url: "https://cdn.newspulse.bd/dark.svg",
    logo_on_light_svg_url: "https://cdn.newspulse.bd/light.svg",
    logo_mono_svg_url: "https://cdn.newspulse.bd/mono.svg",
    brand_accent_hex: "#E2136E",
    surface_tint_hex: "#1F0814",
    lockup_label_en: "PRESENTED BY",
    lockup_label_bn: "পরিবেশনায়",
    clearspace_px: 12,
    max_logo_height_px: 44,
  },
  inventory_format: "FOOTER_RIBBON",
  target_brand_ids: ["brand-1"],
  target_platforms: ["INSTAGRAM"],
  included_categories: ["ALL"],
  excluded_categories: ["POLITICS"],
  priority_tier: 2,
  sov_weight: 100,
  start_at_bst: "2026-12-21T00:00:00+06:00",
  end_at_bst: "2026-12-21T23:59:59+06:00",
  daily_post_cap: 5,
  today_delivered_count: 0,
  total_post_cap: 10,
  delivered_posts: 0,
  delivered_last_7d: 0,
  last_served_at: null,
  status: "ACTIVE",
};

describe("tragedy-gate (Unicode NFC & zero-width hardening)", () => {
  it("exports audited Bangla and English crisis denylists", () => {
    expect(BANGLA_CRISIS_TERMS.length).toBeGreaterThanOrEqual(30);
    expect(ENGLISH_CRISIS_TERMS.length).toBeGreaterThanOrEqual(30);
  });

  it("strips ZWJ/ZWNJ/BOM bypass characters before keyword detection", () => {
    const obfuscated = "নি\u200Cহ\u200Dত\uFEFF হয়েছেন তিনজন";
    expect(normalizeBanglaForSafety(obfuscated)).toBe("নিহত হয়েছেন তিনজন");

    const res = evaluateTragedyGate({
      sponsor_safe: true,
      safety_confidence: 0.99,
      sentiment: "NEUTRAL",
      story_text: obfuscated,
    });
    expect(res.safe).toBe(false);
    if (!res.safe) {
      expect(res.reason).toBe("TRAGEDY_AD_BLOCKED");
      expect(res.matchedSignals).toContain("BN_KEYWORD:নিহত");
    }
  });

  it("avoids English substring false positives like 'prefix' or 'profile'", () => {
    const res = evaluateTragedyGate({
      sponsor_safe: true,
      safety_confidence: 0.95,
      sentiment: "POSITIVE",
      story_text: "Bank profile update introduces a new digital prefix code.",
    });
    expect(res.safe).toBe(true);
  });
});

describe("eligibility-filter (Asia/Dhaka BST & diagnostics)", () => {
  it("computes exact Asia/Dhaka date rollover across UTC 18:00 boundary", () => {
    expect(getBstDateKey("2026-12-20T17:59:59Z")).toBe("2026-12-20");
    expect(getBstDateKey("2026-12-20T18:00:00Z")).toBe("2026-12-21");
  });

  it("returns structured per-flight diagnostic rejection reasons", () => {
    const input: AdDecisionEngineInput = {
      brand_id: "brand-1",
      brand_language: "BN",
      platform: "INSTAGRAM",
      category: "POLITICS",
      surface_hex: "#0B0E14",
      now_iso: "2026-12-21T10:00:00+06:00",
      safety: {
        sponsor_safe: true,
        safety_confidence: 0.97,
        sentiment: "NEUTRAL",
        story_text: "বাজেট আলোচনা শুরু।",
      },
      flights: [
        SAMPLE_FLIGHT,
        { ...SAMPLE_FLIGHT, id: "f-paused", status: "PAUSED" },
        { ...SAMPLE_FLIGHT, id: "f-daily", daily_post_cap: 2, today_delivered_count: 2 },
        { ...SAMPLE_FLIGHT, id: "f-early", start_at_bst: "2026-12-22T00:00:00+06:00" },
      ],
    };

    const res = filterEligibleFlights(input);
    expect(res.bstDateKey).toBe("2026-12-21");
    expect(res.eligibleAfterStep3).toHaveLength(0);
    expect(res.anyCapReached).toBe(true);
    const byId = new Map(res.diagnostics.map((d) => [d.flight_id, d.reason]));
    expect(byId.get("f-1")).toBe("CATEGORY_EXCLUDED");
    expect(byId.get("f-paused")).toBe("FLIGHT_NOT_ACTIVE");
    expect(byId.get("f-daily")).toBe("DAILY_CAP_REACHED");
    expect(byId.get("f-early")).toBe("BEFORE_BST_START");
  });
});
