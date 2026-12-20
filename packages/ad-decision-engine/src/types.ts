/**
 * Shared pure TypeScript types and constants for @newspulse/ad-decision-engine.
 */
export const AD_DECISION_ENGINE_PACKAGE = "@newspulse/ad-decision-engine" as const;

export const SAFETY_CONFIDENCE_FLOOR = 0.9;

export const TRAGEDY_SENTIMENTS = ["TRAGEDY", "DISASTER", "FATALITY", "COMMUNAL_VIOLENCE"] as const;

export type StorySentiment =
  "POSITIVE" | "NEUTRAL" | "NEGATIVE" | (typeof TRAGEDY_SENTIMENTS)[number];

export const TRAGEDY_DENYLIST_EN = [
  "fatal",
  "killed",
  "crash",
  "fire",
  "bomb",
  "death",
  "dead",
  "murder",
  "flood",
  "earthquake",
  "casualty",
  "casualties",
] as const;

export const TRAGEDY_DENYLIST_BN = [
  "নিহত",
  "মৃত্যু",
  "আগুন",
  "দুর্ঘটনা",
  "হত্যা",
  "বন্যা",
  "বিস্ফোরণ",
  "অগ্নিকাণ্ড",
  "ভূমিকম্প",
  "লাশ",
] as const;

export type AdInactiveReason =
  "TRAGEDY_AD_BLOCKED" | "NO_ELIGIBLE_FLIGHT" | "COMPETITOR_COLLISION_ALL" | "CAP_REACHED";

export type AdFlightStatus = "SCHEDULED" | "ACTIVE" | "PAUSED" | "EXHAUSTED" | "EXPIRED";

export type AdInventoryFormat =
  "FOOTER_RIBBON" | "HEADER_PILL" | "DESK_TAKEOVER" | "CAROUSEL_OUTRO" | "FLASH_TAKEOVER";

export type SvgLogoVariant = "logo_on_dark_svg" | "logo_on_light_svg" | "logo_mono_svg";

export interface AdSafetyContext {
  sponsor_safe: boolean;
  safety_confidence: number | null | undefined;
  sentiment: StorySentiment;
  story_text: string;
}

export interface AdAdvertiser {
  id: string;
  client_name: string;
  competitor_block_keywords: readonly string[];
  competitor_block_keywords_bn: readonly string[];
  active_status: boolean;
}

export interface AdCreativeKitSpec {
  id: string;
  advertiser_id: string;
  version?: number;
  logo_on_dark_svg_url: string;
  logo_on_light_svg_url: string;
  logo_mono_svg_url: string;
  brand_accent_hex: string;
  surface_tint_hex: string;
  lockup_label_en: string;
  lockup_label_bn: string;
  clearspace_px: number;
  max_logo_height_px: number;
  outro_slide_asset_url?: string;
}

export interface AdFlightCandidate {
  id: string;
  campaign_id: string;
  creative_kit_id: string;
  advertiser: AdAdvertiser;
  creative_kit: AdCreativeKitSpec;
  inventory_format: AdInventoryFormat;
  target_brand_ids: readonly string[];
  target_platforms: readonly string[];
  included_categories: readonly string[];
  excluded_categories: readonly string[];
  /** 1 = Flash Takeover (highest), 2 = Direct Paid, 3 = House Promo (lowest). */
  priority_tier: 1 | 2 | 3;
  /** Share-of-Voice weight (1..100). */
  sov_weight: number;
  start_at_bst: string;
  end_at_bst: string;
  daily_post_cap: number | null;
  today_delivered_count: number;
  total_post_cap: number | null;
  delivered_posts: number;
  /** Rolling 7-day deliveries used for deficit Share-of-Voice rotation. */
  delivered_last_7d: number;
  last_served_at: string | null;
  status: AdFlightStatus;
}

export interface AdDecisionEngineInput {
  brand_id: string;
  brand_language: "BN" | "EN" | "BILINGUAL";
  platform: string;
  category: string;
  surface_hex: string;
  /** Explicit timestamp injected for pure deterministic evaluation (ISO-8601 UTC or BST). */
  now_iso: string;
  safety: AdSafetyContext;
  flights: readonly AdFlightCandidate[];
}

export interface AdDecisionTrace {
  step_reached: 1 | 2 | 3 | 4 | 5 | 6;
  eligible_after_step2: readonly string[];
  eligible_after_step3: readonly string[];
  collided_flight_ids: readonly string[];
  winning_priority_tier: 1 | 2 | 3 | null;
  sov_scores: ReadonlyArray<{
    flight_id: string;
    target_share: number;
    actual_share: number;
    deficit: number;
  }>;
  reason_codes: readonly string[];
}

export type AdEngineDecision =
  | {
      active: false;
      reason: AdInactiveReason;
      ad_slot_height_px: 0;
      decision_trace: AdDecisionTrace;
    }
  | {
      active: true;
      flight_id: string;
      campaign_id: string;
      advertiser_id: string;
      creative_kit_id: string;
      inventory_format: AdInventoryFormat;
      priority_tier: 1 | 2 | 3;
      lockup_label: string;
      svg_variant: SvgLogoVariant;
      resolved_logo_svg_url: string;
      brand_accent_hex: string;
      surface_tint_hex: string;
      max_logo_height_px: number;
      clearspace_px: number;
      decision_trace: AdDecisionTrace;
    };

export interface PendingDraftSnapshot {
  draft_id: string;
  previous_flight_id: string | null;
  previous_advertiser_id?: string | null;
  previous_creative_kit_id?: string | null;
  previous_creative_kit_version?: number | null;
  input: AdDecisionEngineInput;
}

export type ChangedFlightEvent =
  | {
      flight_id: string;
      change_type: "ACTIVATED" | "PAUSED" | "EXHAUSTED" | "SWAPPED";
    }
  | {
      change_type: "FLIGHT_ACTIVATED" | "FLIGHT_PAUSED";
      flight_id: string;
    }
  | {
      change_type: "EMERGENCY_SPONSOR_KILL";
      advertiser_id: string;
      flight_id?: string;
    }
  | {
      change_type: "CREATIVE_KIT_UPDATED";
      creative_kit_id: string;
      creative_kit_version: number;
    };

export type AdFlightChangeEvent = ChangedFlightEvent;

export interface AffectedPendingDraft {
  draft_id: string;
  previous_flight_id: string | null;
  next_flight_id: string | null;
  next_decision: AdEngineDecision;
  queue_priority?: 1 | 5;
  reason?: string;
}
