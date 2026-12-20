import type {
  AdCreativeKit,
  EditorialPayload,
  PlatformAdapterId,
} from "@newspulse/shared-contracts";

export type StressTestFixtureId =
  "normal_bn_economy" | "extreme_bn_conjunct" | "typographic_fallback" | "en_executive_brief";

export type PreviewSponsorMode = "sponsor_on" | "carousel_outro" | "tragedy_off";

export interface StressTestFixture {
  id: StressTestFixtureId;
  label: string;
  editorialPayload: EditorialPayload;
  hasBackgroundPhoto: boolean;
  assetUrl: string;
}

export const PREVIEW_SIX_ADAPTERS: readonly PlatformAdapterId[] = [
  "ig_magazine_4_5_v2",
  "ig_carousel_4_5_v2",
  "fb_feed_4_5_v2",
  "li_editorial_paper_4_5_v2",
  "x_split_pane_16_9_v2",
  "story_vertical_9_16_v2",
];

export const MOCK_SPONSOR_KIT_ID = "77777777-7777-4777-8777-777777777777";
export const MOCK_FLIGHT_ID = "55555555-5555-4555-8555-555555555555";
export const MOCK_ADVERTISER_ID = "88888888-8888-4888-8888-888888888888";

export const PREVIEW_SPONSOR_KIT: AdCreativeKit = {
  id: MOCK_SPONSOR_KIT_ID,
  advertiser_id: MOCK_ADVERTISER_ID,
  lockup_label: "পরিবেশনায়",
  logo_on_dark_svg_url: "https://cdn.newspulse.dev/sponsors/bkash-dark.svg",
  logo_on_light_svg_url: "https://cdn.newspulse.dev/sponsors/bkash-light.svg",
  logo_mono_svg_url: "https://cdn.newspulse.dev/sponsors/bkash-mono.svg",
  brand_accent_hex: "#E2136E",
  surface_tint_hex: "#181C24",
  max_logo_height_px: 44,
  clearspace_px: 16,
  outro_slide_asset_url: "https://cdn.newspulse.dev/sponsors/bkash-outro.jpg",
};

export const STRESS_TEST_FIXTURES: Record<StressTestFixtureId, StressTestFixture> = {
  normal_bn_economy: {
    id: "normal_bn_economy",
    label: "Normal Bangla Economy",
    hasBackgroundPhoto: true,
    assetUrl: "https://assets.newspulse.internal/dhaka-bank-preview.jpg",
    editorialPayload: {
      language: "BN",
      category: "ECONOMY",
      kicker: "মুদ্রানীতি আপডেট",
      headline: "নীতি সুদহার ৫০ বিপিএস বাড়িয়ে ১০% করল বাংলাদেশ ব্যাংক",
      highlight_token: "১০% রেপো রেট",
      executive_bullets: [
        "মূল্যস্ফীতি নিয়ন্ত্রণে কেন্দ্রীয় ব্যাংক নতুন সুদহার নির্ধারণ করেছে।",
        "রপ্তানি তহবিলে ৳৫০০ কোটি তারল্য সহায়তা অপরিবর্তিত রাখা হয়েছে।",
      ],
      source_credit: "সূত্র: বাংলাদেশ ব্যাংক / টিবিএস",
      published_timestamp_bst: "2026-12-20T22:30:00+06:00",
      carousel_slides: [
        { index: 1, title: "রেপো রেট ১০%", body: "৫০ বেসিস পয়েন্ট বাড়িয়ে নতুন হার কার্যকর।" },
        { index: 2, title: "রপ্তানি সহায়তা", body: "৳৫০০ কোটি তহবিল অপরিবর্তিত আছে।" },
        { index: 3, title: "ব্যাংকিং তারল্য", body: "বিনিময় হার ও মুদ্রাবাজারে স্থিতিশীলতার লক্ষ্য।" },
        { index: 4, title: "সূত্র", body: "বাংলাদেশ ব্যাংক ও টিবিএসের তথ্যে নিশ্চিত।" },
      ],
      caption_text: "বাংলাদেশ ব্যাংক নীতি সুদহার ৫০ বিপিএস বাড়িয়ে ১০% করেছে।",
      hashtags: ["#BangladeshBank", "#অর্থনীতি"],
    },
  },
  extreme_bn_conjunct: {
    id: "extreme_bn_conjunct",
    label: "18-Word Extreme Conjunct Bangla",
    hasBackgroundPhoto: true,
    assetUrl: "https://assets.newspulse.internal/dhaka-bank-preview.jpg",
    editorialPayload: {
      language: "BN",
      category: "POLICY",
      kicker: "স্বাস্থ্যবিধি ও অর্থনীতি",
      headline:
        "বৈষম্যবিরোধী বিশ্ববিদ্যালয় ও অর্থনৈতিক মন্ত্রণালয়ের প্রতিদ্বন্দ্বিতাপূর্ণ সংস্কার পরিকল্পনায় ব্যাংকিং খাতে তারল্য সংকট ও মূল্যস্ফীতি নিয়ন্ত্রণে নতুন নির্দেশনা",
      highlight_token: "১২.৫% মূল্যস্ফীতি",
      executive_bullets: [
        "প্রতিদ্বন্দ্বিতাপূর্ণ বাজার ব্যবস্থায় তদারকি ও স্বচ্ছতা নিশ্চিত করার নির্দেশনা।",
        "অর্থনৈতিক ও স্বাস্থ্যবিধি সংস্কারের সমন্বিত রোডম্যাপ প্রকাশিত হয়েছে।",
      ],
      source_credit: "সূত্র: প্রথম আলো / বণিক বার্তা / টিবিএস",
      published_timestamp_bst: "2026-12-20T22:30:00+06:00",
      caption_text: "যুক্তাক্ষর ও দীর্ঘ শিরোনাম স্ট্রেস-টেস্ট ফিক্সচার।",
      hashtags: ["#Policy", "#বাংলাদেশ"],
    },
  },
  typographic_fallback: {
    id: "typographic_fallback",
    label: "Pure Typographic Fallback (No Photo)",
    hasBackgroundPhoto: false,
    assetUrl: "https://assets.newspulse.internal/typographic-fallback.svg",
    editorialPayload: {
      language: "BN",
      category: "FINTECH",
      kicker: "ডেটা ব্রিফ",
      headline: "মোবাইল ব্যাংকিং লেনদেনে রেকর্ড ৩৮% প্রবৃদ্ধি",
      highlight_token: "+38% লেনদেন",
      executive_bullets: [
        "নভেম্বর মাসে মার্চেন্ট কিউআর লেনদেন দ্রুত বৃদ্ধি পেয়েছে।",
        "ক্ষুদ্র ও মাঝারি ব্যবসায় ডিজিটাল পেমেন্ট গ্রহণ বেড়েছে।",
      ],
      source_credit: "সূত্র: বাংলাদেশ ব্যাংক",
      published_timestamp_bst: "2026-12-20T22:30:00+06:00",
      caption_text: "কপিরাইট-নিরাপদ পিওর টাইপোগ্রাফিক ডেটা কার্ড প্রিভিউ।",
      hashtags: ["#FinTech", "#ডিজিটালবাংলাদেশ"],
    },
  },
  en_executive_brief: {
    id: "en_executive_brief",
    label: "English Executive Brief",
    hasBackgroundPhoto: true,
    assetUrl: "https://assets.newspulse.internal/dhaka-bank-preview.jpg",
    editorialPayload: {
      language: "EN",
      category: "ECONOMY",
      kicker: "MACRO BRIEF",
      headline: "Bangladesh Bank lifts benchmark repo rate by 50 bps to 10%",
      highlight_token: "+50 bps",
      executive_bullets: [
        "Central bank tightens policy rate to anchor inflation below target.",
        "Export liquidity facility holds steady at BDT 500 crore.",
      ],
      source_credit: "Source: Bangladesh Bank / TBS",
      published_timestamp_bst: "2026-12-20T22:30:00+06:00",
      caption_text: "Executive summary of the latest monetary policy update.",
      hashtags: ["#BangladeshBank", "#Macro"],
    },
  },
};
