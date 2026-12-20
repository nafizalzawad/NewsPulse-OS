import { z } from "zod";
import {
  BstDateSchema,
  ContentLanguageSchema,
  HexColorSchema,
  HttpsUrlSchema,
  IsoUtcTimestampSchema,
  PlatformAdapterIdSchema,
  SvgHttpsUrlSchema,
  UuidSchema,
} from "./common.js";

export const PrAdvertiserSchema = z
  .object({
    id: UuidSchema,
    org_id: UuidSchema,
    name: z.string().trim().min(2).max(120),
    competitor_keywords_en: z.array(z.string().trim().min(1)),
    competitor_keywords_bn: z.array(z.string().trim().min(1)),
    status: z.enum(["ACTIVE", "PAUSED", "ARCHIVED"]),
  })
  .strict();

export type PrAdvertiser = z.infer<typeof PrAdvertiserSchema>;

export const AdCreativeKitSchema = z
  .object({
    id: UuidSchema,
    advertiser_id: UuidSchema,
    lockup_label: z.string().trim().min(2).max(60),
    logo_on_dark_svg_url: SvgHttpsUrlSchema,
    logo_on_light_svg_url: SvgHttpsUrlSchema,
    logo_mono_svg_url: SvgHttpsUrlSchema,
    brand_accent_hex: HexColorSchema,
    surface_tint_hex: HexColorSchema,
    max_logo_height_px: z.number().int().min(16).max(72),
    clearspace_px: z.number().int().min(4).max(32),
    outro_slide_asset_url: HttpsUrlSchema.optional(),
  })
  .strict();

export type AdCreativeKit = z.infer<typeof AdCreativeKitSchema>;

export const AdCampaignSchema = z
  .object({
    id: UuidSchema,
    org_id: UuidSchema,
    advertiser_id: UuidSchema,
    name: z.string().trim().min(2).max(140),
    priority_tier: z.number().int().min(1).max(10),
    target_share_of_voice: z.number().min(0).max(1),
    status: z.enum(["DRAFT", "ACTIVE", "PAUSED", "COMPLETED"]),
  })
  .strict();

export type AdCampaign = z.infer<typeof AdCampaignSchema>;

export const InventoryFormatSchema = z.enum(["FOOTER_LOCKUP", "HEADER_STRIPE", "CAROUSEL_OUTRO"]);
export type InventoryFormat = z.infer<typeof InventoryFormatSchema>;

export const AdFlightSchema = z
  .object({
    id: UuidSchema,
    campaign_id: UuidSchema,
    creative_kit_id: UuidSchema,
    brand_id: UuidSchema,
    allowed_adapters: z.array(PlatformAdapterIdSchema).min(1),
    allowed_categories: z.array(z.string().trim().min(1)).min(1),
    excluded_categories: z.array(z.string().trim().min(1)),
    inventory_format: InventoryFormatSchema,
    start_at_utc: IsoUtcTimestampSchema,
    end_at_utc: IsoUtcTimestampSchema,
    daily_cap: z.number().int().min(1),
    total_cap: z.number().int().min(1),
  })
  .strict()
  .superRefine((flight, ctx) => {
    if (Date.parse(flight.end_at_utc) <= Date.parse(flight.start_at_utc)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["end_at_utc"],
        message: "end_at_utc must be strictly after start_at_utc",
      });
    }
    if (flight.daily_cap > flight.total_cap) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["daily_cap"],
        message: "daily_cap must be <= total_cap",
      });
    }
  });

export type AdFlight = z.infer<typeof AdFlightSchema>;

export const AdDecisionInputSchema = z
  .object({
    brand_id: UuidSchema,
    adapter_id: PlatformAdapterIdSchema,
    category: z.string().trim().min(1),
    language: ContentLanguageSchema,
    story_text_combined: z.string().min(1),
    sponsor_safe: z.boolean(),
    safety_confidence: z.number().min(0).max(1),
    tragedy_signals: z.array(z.string().min(1)),
    surface_luminance: z.enum(["DARK", "LIGHT", "MONO"]),
    now_utc: IsoUtcTimestampSchema,
  })
  .strict();

export type AdDecisionInput = z.infer<typeof AdDecisionInputSchema>;

export const AdInactiveReasonSchema = z.enum([
  "TRAGEDY_AD_BLOCKED",
  "NO_ELIGIBLE_FLIGHT",
  "COMPETITOR_COLLISION_ALL",
  "CAP_REACHED",
]);

export const AdDecisionResultInactiveSchema = z
  .object({
    active: z.literal(false),
    reason: AdInactiveReasonSchema,
  })
  .strict();

export const AdDecisionResultActiveSchema = z
  .object({
    active: z.literal(true),
    flight_id: UuidSchema,
    creative_kit_id: UuidSchema,
    inventory_format: InventoryFormatSchema,
    slot_height_px: z.number().int().min(32).max(220),
    lockup_label: z.string().trim().min(2).max(60),
    resolved_logo_svg_url: SvgHttpsUrlSchema,
    brand_accent_hex: HexColorSchema,
    surface_tint_hex: HexColorSchema,
    max_logo_height_px: z.number().int().min(16).max(72),
    clearspace_px: z.number().int().min(4).max(32),
    outro_slide_asset_url: HttpsUrlSchema.optional(),
  })
  .strict();

export const AdDecisionResultSchema = z.discriminatedUnion("active", [
  AdDecisionResultInactiveSchema,
  AdDecisionResultActiveSchema,
]);

export type AdDecisionResult = z.infer<typeof AdDecisionResultSchema>;

export const AdDeliveryLedgerEntrySchema = z
  .object({
    id: UuidSchema,
    org_id: UuidSchema,
    draft_id: UuidSchema,
    flight_id: UuidSchema,
    campaign_id: UuidSchema,
    brand_id: UuidSchema,
    adapter_id: PlatformAdapterIdSchema,
    svg_variant: z.enum(["logo_on_dark_svg", "logo_on_light_svg", "logo_mono_svg"]),
    idempotency_key: z.string().min(12).max(160),
    safety_confidence: z.number().min(0.9).max(1),
    bst_date: BstDateSchema,
    decision_trace: z.record(z.unknown()),
    created_at_utc: IsoUtcTimestampSchema,
  })
  .strict();

export type AdDeliveryLedgerEntry = z.infer<typeof AdDeliveryLedgerEntrySchema>;

export function validateAdDecisionResult(input: unknown): AdDecisionResult {
  return AdDecisionResultSchema.parse(input);
}
