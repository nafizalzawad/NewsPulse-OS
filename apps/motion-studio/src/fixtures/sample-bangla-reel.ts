import { businessPulseBdTokens } from "@newspulse/design-tokens";
import { SAMPLE_REEL_DURATION_FRAMES, type NewsPulseBriefReelProps } from "../lib/reel-timing.js";

/**
 * Sample 10-second Bangla monetary-policy test Reel fixture (no sponsor or swap ad_payload).
 */
export const sampleBanglaReelProps: NewsPulseBriefReelProps = {
  brand_tokens: businessPulseBdTokens,
  brand_display_name: "Business Pulse BD",
  duration_in_frames: SAMPLE_REEL_DURATION_FRAMES,
  editorial_payload: {
    language: "BILINGUAL",
    category: "ECONOMY",
    kicker: "বাংলাদেশ ব্যাংক · নীতিমালা",
    headline: "মূল্যস্ফীতি নিয়ন্ত্রণে রেপো রেট ৫০ বেসিস পয়েন্ট বাড়াল বাংলাদেশ ব্যাংক",
    highlight_token: "+50 bps",
    executive_bullets: [
      "নীতি সুদহার ৯.৫০% থেকে বেড়ে ১০.০০% কার্যকর",
      "তারল্য ব্যবস্থাপনা ও বাজার স্থিতিশীলতায় কঠোর অবস্থান",
    ],
    source_credit: "সূত্র: বাংলাদেশ ব্যাংক · দ্য বিজনেস স্ট্যান্ডার্ড",
    published_timestamp_bst: "2026-12-21T21:00:00+06:00",
    caption_text:
      "মূল্যস্ফীতি নিয়ন্ত্রণে বাংলাদেশ ব্যাংক রেপো রেট ৫০ বেসিস পয়েন্ট বাড়িয়ে ১০ শতাংশ নির্ধারণ করেছে। ব্যাংকিং খাতে তারল্য ব্যবস্থাপনা ও মুদ্রার স্থিতিশীলতা রক্ষায় এই সিদ্ধান্ত কার্যকর হয়েছে।",
    hashtags: ["#BangladeshBank", "#RepoRate", "#Economy", "#অর্থনীতি"],
  },
  visual_asset: null,
  ad_payload: {
    active: false,
    reason: "NO_ELIGIBLE_FLIGHT",
  },
};

export const sampleSponsoredBanglaReelProps: NewsPulseBriefReelProps = {
  ...sampleBanglaReelProps,
  sponsor_tagline: "ডিজিটাল লেনদেনে বাংলাদেশের আস্থার প্রতীক",
  ad_payload: {
    active: true,
    flight_id: "33333333-3333-4333-8333-333333333333",
    creative_kit_id: "44444444-4444-4444-8444-444444444444",
    inventory_format: "FOOTER_LOCKUP",
    slot_height_px: 116,
    lockup_label: "পরিবেশনায়",
    resolved_logo_svg_url: "https://r2.newspulse.dev/sponsors/bkash-dark.svg",
    brand_accent_hex: "#E2136E",
    surface_tint_hex: "#181018",
    max_logo_height_px: 56,
    clearspace_px: 16,
  },
};
