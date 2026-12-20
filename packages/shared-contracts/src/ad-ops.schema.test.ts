import { describe, expect, it } from "vitest";
import {
  AdCampaignSchema,
  AdCreativeKitSchema,
  AdDecisionInputSchema,
  AdDecisionResultSchema,
  AdDeliveryLedgerEntrySchema,
  AdFlightSchema,
  PrAdvertiserSchema,
  validateAdDecisionResult,
} from "./index.js";

const ORG_ID = "11111111-1111-4111-8111-111111111111";
const ADV_ID = "22222222-2222-4222-8222-222222222222";
const KIT_ID = "33333333-3333-4333-8333-333333333333";
const CAMP_ID = "44444444-4444-4444-8444-444444444444";
const FLIGHT_ID = "55555555-5555-4555-8555-555555555555";
const BRAND_ID = "66666666-6666-4666-8666-666666666666";
const DRAFT_ID = "77777777-7777-4777-8777-777777777777";
const LEDGER_ID = "88888888-8888-4888-8888-888888888888";

describe("AdOps contracts", () => {
  it("validates PrAdvertiser and AdCreativeKit with all 3 required SVG variants", () => {
    expect(
      PrAdvertiserSchema.safeParse({
        id: ADV_ID,
        org_id: ORG_ID,
        name: "GrameenTech",
        competitor_keywords_en: ["telco", "telecom"],
        competitor_keywords_bn: ["টেলিকম", "সিম"],
        status: "ACTIVE",
      }).success,
    ).toBe(true);

    const validKit = {
      id: KIT_ID,
      advertiser_id: ADV_ID,
      lockup_label: "Presented by",
      logo_on_dark_svg_url: "https://cdn.example.com/logo-dark.svg",
      logo_on_light_svg_url: "https://cdn.example.com/logo-light.svg",
      logo_mono_svg_url: "https://cdn.example.com/logo-mono.svg",
      brand_accent_hex: "#0EA5E9",
      surface_tint_hex: "#0F172A",
      max_logo_height_px: 36,
      clearspace_px: 12,
      outro_slide_asset_url: "https://cdn.example.com/outro.png",
    };
    expect(AdCreativeKitSchema.safeParse(validKit).success).toBe(true);

    // Missing SVG variant must fail
    const missingMono = { ...validKit };
    delete (missingMono as Record<string, unknown>)["logo_mono_svg_url"];
    expect(AdCreativeKitSchema.safeParse(missingMono).success).toBe(false);

    // Non-SVG logo URL must fail
    expect(
      AdCreativeKitSchema.safeParse({
        ...validKit,
        logo_on_dark_svg_url: "https://cdn.example.com/logo.png",
      }).success,
    ).toBe(false);
  });

  it("validates AdCampaign, AdFlight, and AdDecisionInput", () => {
    expect(
      AdCampaignSchema.safeParse({
        id: CAMP_ID,
        org_id: ORG_ID,
        advertiser_id: ADV_ID,
        name: "Q4 Digital Push",
        priority_tier: 1,
        target_share_of_voice: 0.4,
        status: "ACTIVE",
      }).success,
    ).toBe(true);

    expect(
      AdFlightSchema.safeParse({
        id: FLIGHT_ID,
        campaign_id: CAMP_ID,
        creative_kit_id: KIT_ID,
        brand_id: BRAND_ID,
        allowed_adapters: ["ig_magazine_4_5_v2", "fb_feed_4_5_v2"],
        allowed_categories: ["Tech", "Economy"],
        excluded_categories: ["Crime"],
        inventory_format: "FOOTER_LOCKUP",
        start_at_utc: "2026-12-01T00:00:00Z",
        end_at_utc: "2026-12-31T23:59:59Z",
        daily_cap: 5,
        total_cap: 100,
      }).success,
    ).toBe(true);

    // end_at_utc before start_at_utc must fail
    expect(
      AdFlightSchema.safeParse({
        id: FLIGHT_ID,
        campaign_id: CAMP_ID,
        creative_kit_id: KIT_ID,
        brand_id: BRAND_ID,
        allowed_adapters: ["ig_magazine_4_5_v2"],
        allowed_categories: ["Tech"],
        excluded_categories: [],
        inventory_format: "FOOTER_LOCKUP",
        start_at_utc: "2026-12-31T00:00:00Z",
        end_at_utc: "2026-12-01T00:00:00Z",
        daily_cap: 5,
        total_cap: 100,
      }).success,
    ).toBe(false);

    // daily_cap > total_cap must fail
    expect(
      AdFlightSchema.safeParse({
        id: FLIGHT_ID,
        campaign_id: CAMP_ID,
        creative_kit_id: KIT_ID,
        brand_id: BRAND_ID,
        allowed_adapters: ["ig_magazine_4_5_v2"],
        allowed_categories: ["Tech"],
        excluded_categories: [],
        inventory_format: "FOOTER_LOCKUP",
        start_at_utc: "2026-12-01T00:00:00Z",
        end_at_utc: "2026-12-31T00:00:00Z",
        daily_cap: 50,
        total_cap: 10,
      }).success,
    ).toBe(false);

    expect(
      AdDecisionInputSchema.safeParse({
        brand_id: BRAND_ID,
        adapter_id: "ig_magazine_4_5_v2",
        category: "Economy",
        language: "BN",
        story_text_combined: "Bangladesh Bank policy update",
        sponsor_safe: true,
        safety_confidence: 0.94,
        tragedy_signals: [],
        surface_luminance: "DARK",
        now_utc: "2026-12-20T10:30:00Z",
      }).success,
    ).toBe(true);
  });

  it("validates AdDecisionResult discriminated union strictly", () => {
    const inactive = validateAdDecisionResult({
      active: false,
      reason: "TRAGEDY_AD_BLOCKED",
    });
    expect(inactive.active).toBe(false);

    const active = validateAdDecisionResult({
      active: true,
      flight_id: FLIGHT_ID,
      creative_kit_id: KIT_ID,
      inventory_format: "FOOTER_LOCKUP",
      slot_height_px: 96,
      lockup_label: "Presented by",
      resolved_logo_svg_url: "https://cdn.example.com/logo-dark.svg",
      brand_accent_hex: "#0EA5E9",
      surface_tint_hex: "#0F172A",
      max_logo_height_px: 36,
      clearspace_px: 12,
    });
    expect(active.active).toBe(true);

    // Invalid inactive reason
    expect(
      AdDecisionResultSchema.safeParse({ active: false, reason: "RANDOM_REASON" }).success,
    ).toBe(false);

    // Inactive leaking active field rejected by strict object
    expect(
      AdDecisionResultSchema.safeParse({
        active: false,
        reason: "CAP_REACHED",
        flight_id: FLIGHT_ID,
      }).success,
    ).toBe(false);

    // Active missing resolved_logo_svg_url rejected
    expect(
      AdDecisionResultSchema.safeParse({
        active: true,
        flight_id: FLIGHT_ID,
        creative_kit_id: KIT_ID,
        inventory_format: "FOOTER_LOCKUP",
        slot_height_px: 96,
        lockup_label: "Presented by",
        brand_accent_hex: "#0EA5E9",
        surface_tint_hex: "#0F172A",
        max_logo_height_px: 36,
        clearspace_px: 12,
      }).success,
    ).toBe(false);
  });

  it("validates immutable AdDeliveryLedgerEntry", () => {
    expect(
      AdDeliveryLedgerEntrySchema.safeParse({
        id: LEDGER_ID,
        org_id: ORG_ID,
        draft_id: DRAFT_ID,
        flight_id: FLIGHT_ID,
        campaign_id: CAMP_ID,
        brand_id: BRAND_ID,
        adapter_id: "ig_magazine_4_5_v2",
        svg_variant: "logo_on_dark_svg",
        idempotency_key: "ad:draft-1:ig_magazine_4_5_v2:v1",
        safety_confidence: 0.96,
        bst_date: "2026-12-20",
        decision_trace: { tier: 1, deficit: 0.12 },
        created_at_utc: "2026-12-20T10:30:00Z",
      }).success,
    ).toBe(true);

    expect(
      AdDeliveryLedgerEntrySchema.safeParse({
        id: LEDGER_ID,
        org_id: ORG_ID,
        draft_id: DRAFT_ID,
        flight_id: FLIGHT_ID,
        campaign_id: CAMP_ID,
        brand_id: BRAND_ID,
        adapter_id: "ig_magazine_4_5_v2",
        svg_variant: "logo_on_dark_svg",
        idempotency_key: "ad:draft-1",
        safety_confidence: 0.7, // Below 0.90 must fail!
        bst_date: "2026-12-20",
        decision_trace: {},
        created_at_utc: "2026-12-20T10:30:00Z",
      }).success,
    ).toBe(false);
  });
});
