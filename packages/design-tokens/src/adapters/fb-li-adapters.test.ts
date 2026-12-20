import { describe, expect, it } from "vitest";
import type {
  AdCreativeKit,
  AdDecisionResult,
  EditorialPayload,
  VisualAsset,
} from "@newspulse/shared-contracts";
import {
  FB_BANGLA_MIN_FONT_PX,
  FB_BREAKING_AD_SLOT_HEIGHT_PX,
  FB_FEED_AD_SLOT_HEIGHT_PX,
  LI_FOOTER_AD_SLOT_HEIGHT_PX,
  LI_HEADER_SPONSOR_LABEL,
  LI_LIGHT_PAPER_HEX,
  LI_PAPER_CANVAS_HEIGHT_PX,
  LI_PAPER_CANVAS_WIDTH_PX,
  businessPulseBdTokens,
  getContrastRatio,
  renderFbBreaking1x1Html,
  renderFbFeed4x5Html,
  renderLiEditorialPaper4x5Html,
  renderLiPdfDeckSlides,
  resolveLinkedInSponsorLockup,
} from "../index.js";

const BN_EDITORIAL: EditorialPayload = {
  language: "BN",
  category: "Economy",
  kicker: "অর্থনীতি",
  headline: "বাংলাদেশ ব্যাংকের নতুন নীতিমালায় রপ্তানি প্রবৃদ্ধি ১২% বেড়েছে",
  highlight_token: "১২% বৃদ্ধি",
  executive_bullets: [
    "গত প্রান্তিকে রপ্তানি আয় রেকর্ড উচ্চতায় পৌঁছেছে",
    "প্রবাসী আয়ে স্থিতিশীল প্রবৃদ্ধি বজায় রয়েছে",
    "বৈদেশিক মুদ্রার রিজার্ভ চাপ অনেকটাই কমে এসেছে",
  ],
  source_credit: "Bangladesh Bank",
  published_timestamp_bst: "2026-12-20T17:45:00+06:00",
  carousel_slides: [
    { index: 1, title: "রপ্তানি সূচক", body: "তৈরি পোশাক ও প্রযুক্তি খাতে উল্লেখযোগ্য প্রবৃদ্ধি।" },
    { index: 2, title: "রেমিট্যান্স প্রবাহ", body: "ব্যাংকিং চ্যানেলে প্রবাসী আয় দ্রুত বৃদ্ধি পেয়েছে।" },
  ],
  caption_text: "বিস্তারিত তথ্য ও বিশ্লেষণ দেখুন আমাদের পরবর্তী প্রতিবেদনে।",
  hashtags: ["#Bangladesh", "#Economy"],
};

const EN_EDITORIAL: EditorialPayload = {
  language: "EN",
  category: "Monetary Policy",
  kicker: "Rates",
  headline: "Central bank lifts benchmark policy rate to anchor core inflation",
  highlight_token: "+50 bps",
  executive_bullets: [
    "Tighter liquidity conditions aim to curb headline CPI before fiscal year-end.",
    "Export financing windows remain insulated for priority manufacturing sectors.",
    "Interbank call money yields rose 42 bps following the policy announcement.",
  ],
  source_credit: "Bangladesh Bank",
  published_timestamp_bst: "2026-12-20T17:45:00+06:00",
  carousel_slides: [
    {
      index: 1,
      title: "Inflation Trajectory",
      body: "Core non-food inflation eased modestly while food supply pressures persist.",
    },
    {
      index: 2,
      title: "Bank Liquidity",
      body: "Treasury bill yields adjusted immediately after the 50 bps rate hike.",
    },
  ],
  caption_text: "Read our weekly executive policy briefing for full macro coverage.",
  hashtags: ["#MonetaryPolicy", "#Bangladesh"],
};

const SAMPLE_ASSET: VisualAsset = {
  asset_url: "https://media.newspulse.example/photo.jpg",
  focal_point: { x: 0.48, y: 0.34 },
  asset_license_tier: "PRESS_RELEASE_VERIFIED",
  alt_text: "Bangladesh Bank headquarters",
};

const BKASH_CREATIVE_KIT: AdCreativeKit = {
  id: "a5000000-0000-4000-8000-000000000001",
  advertiser_id: "a4000000-0000-4000-8000-000000000001",
  lockup_label: "PRESENTED BY",
  logo_on_dark_svg_url: "https://assets.newspulse.example/sponsors/bkash/logo-on-dark.svg",
  logo_on_light_svg_url: "https://assets.newspulse.example/sponsors/bkash/logo-on-light.svg",
  logo_mono_svg_url: "https://assets.newspulse.example/sponsors/bkash/logo-mono.svg",
  brand_accent_hex: "#E2136E",
  surface_tint_hex: "#1F0814",
  max_logo_height_px: 44,
  clearspace_px: 14,
};

const ACTIVE_AD: AdDecisionResult = {
  active: true,
  flight_id: "a7000000-0000-4000-8000-000000000001",
  creative_kit_id: BKASH_CREATIVE_KIT.id,
  inventory_format: "FOOTER_LOCKUP",
  slot_height_px: 112,
  lockup_label: "PRESENTED BY",
  resolved_logo_svg_url: BKASH_CREATIVE_KIT.logo_on_dark_svg_url,
  brand_accent_hex: "#E2136E",
  surface_tint_hex: "#1F0814",
  max_logo_height_px: 44,
  clearspace_px: 14,
};

describe("Platform Adapter 3: fb_feed_4_5_v2 & fb_breaking_1_1_v2", () => {
  it("enforces 44px Bangla display floor and daylight ribbon/source footer on fb_feed_4_5_v2", () => {
    const html = renderFbFeed4x5Html({
      tokens: businessPulseBdTokens,
      localFontsCss: "",
      brandWordmark: "Business Pulse BD",
      editorial: BN_EDITORIAL,
      visualAsset: SAMPLE_ASSET,
      adDecision: { active: false, reason: "NO_ELIGIBLE_FLIGHT" },
      variant: "MARKET_UPDATE",
    });
    expect(FB_BANGLA_MIN_FONT_PX).toBe(44);
    expect(html).toContain('data-adapter="fb_feed_4_5_v2"');
    expect(html).toContain('data-min-font-px="44"');
    expect(html).toContain('data-ribbon-variant="MARKET_UPDATE"');
    expect(html).toContain("বাজার আপডেট");
    expect(html).toContain("সূত্র:");
    expect(html).toContain("letter-spacing: 0;");
    expect(html).toContain('data-ad-active="false"');
    expect(html).toContain("--ad-slot-h: 0px;");
  });

  it("reflows CSS Grid cleanly to 112px co-branded ad strip with rgba(brandAccent, 0.12) tint", () => {
    const html = renderFbFeed4x5Html({
      tokens: businessPulseBdTokens,
      localFontsCss: "",
      brandWordmark: "Business Pulse BD",
      editorial: BN_EDITORIAL,
      visualAsset: SAMPLE_ASSET,
      adDecision: ACTIVE_AD,
      sponsorLockupRole: "SUPPORTED_BY",
    });
    expect(html).toContain('data-ad-active="true"');
    expect(html).toContain(`--ad-slot-h: ${FB_FEED_AD_SLOT_HEIGHT_PX}px;`);
    expect(html).toContain("rgba(226, 19, 110, 0.12)");
    expect(html).toContain("সহযোগিতায়");
    expect(html).toContain('data-sponsor-variant="logo_on_dark_svg"');
    expect(html).toContain(BKASH_CREATIVE_KIT.logo_on_dark_svg_url);
  });

  it("renders fb_breaking_1_1_v2 (1080x1080) with BREAKING red ribbon, 44px floor, and 112px slot", () => {
    const html = renderFbBreaking1x1Html({
      tokens: businessPulseBdTokens,
      localFontsCss: "",
      brandWordmark: "Business Pulse BD",
      editorial: BN_EDITORIAL,
      visualAsset: SAMPLE_ASSET,
      adDecision: ACTIVE_AD,
      debugSafeZones: true,
    });
    expect(html).toContain('data-adapter="fb_breaking_1_1_v2"');
    expect(html).toContain("width: 1080px;");
    expect(html).toContain("height: 1080px;");
    expect(html).toContain('data-ribbon-variant="BREAKING"');
    expect(html).toContain("ব্রেকিং");
    expect(html).toContain('data-min-font-px="44"');
    expect(html).toContain(`--ad-slot-h: ${FB_BREAKING_AD_SLOT_HEIGHT_PX}px;`);
    expect(html).toContain("পরিবেশনায়");
    expect(html).toContain("debug-safe-zones");
  });
});

describe("Platform Adapter 4: li_editorial_paper_4_5_v2", () => {
  it("automatically selects logo_on_light_svg_url on ivory #F7F6F2 paper and passes WCAG >= 4.5:1", () => {
    const resolved = resolveLinkedInSponsorLockup(BKASH_CREATIVE_KIT, ACTIVE_AD, "HEADER_PILL");
    expect(resolved).not.toBeNull();
    expect(resolved?.variant).toBe("logo_on_light_svg");
    expect(resolved?.surfaceMode).toBe("light");
    expect(resolved?.logoUrl).toBe(BKASH_CREATIVE_KIT.logo_on_light_svg_url);
    expect(resolved?.labelText).toBe(LI_HEADER_SPONSOR_LABEL);
    expect(resolved?.labelContrastRatio).toBeGreaterThanOrEqual(4.5);
    expect(getContrastRatio("#0F172A", LI_LIGHT_PAPER_HEX)).toBeGreaterThanOrEqual(15);
  });

  it("renders 1200x1500 ivory paper card with HEADER_PILL (72px) and zero dark overlay", () => {
    const html = renderLiEditorialPaper4x5Html({
      tokens: businessPulseBdTokens,
      localFontsCss: "",
      brandWordmark: "Business Pulse BD",
      editorial: EN_EDITORIAL,
      visualAsset: SAMPLE_ASSET,
      adDecision: ACTIVE_AD,
      creativeKit: BKASH_CREATIVE_KIT,
      sponsorPlacement: "HEADER_PILL",
    });
    expect(html).toContain('data-adapter="li_editorial_paper_4_5_v2"');
    expect(html).toContain(`width: ${LI_PAPER_CANVAS_WIDTH_PX}px;`);
    expect(html).toContain(`height: ${LI_PAPER_CANVAS_HEIGHT_PX}px;`);
    expect(html).toContain(`data-surface-bg="${LI_LIGHT_PAPER_HEX}"`);
    expect(html).toContain('data-sponsor-placement="HEADER_PILL"');
    expect(html).toContain(LI_HEADER_SPONSOR_LABEL);
    expect(html).toContain(BKASH_CREATIVE_KIT.logo_on_light_svg_url);
    expect(html).toContain('data-sponsor-variant="logo_on_light_svg"');
    // HEADER_PILL keeps bottom grid track collapsed to 0px
    expect(html).toContain('data-ad-active="false"');
    expect(html).not.toContain('class="photo-scrim-5stop"');
    expect(html).not.toContain('class="fb-scrim-daylight"');
    expect(html).not.toContain("BREAKING");
    expect(html).toContain("+50 bps");
  });

  it("renders 92px bottom hairline footer track when sponsorPlacement is FOOTER_LOCKUP", () => {
    const html = renderLiEditorialPaper4x5Html({
      tokens: businessPulseBdTokens,
      localFontsCss: "",
      brandWordmark: "Business Pulse BD",
      editorial: EN_EDITORIAL,
      visualAsset: SAMPLE_ASSET,
      adDecision: ACTIVE_AD,
      creativeKit: BKASH_CREATIVE_KIT,
      sponsorPlacement: "FOOTER_LOCKUP",
    });
    expect(html).toContain('data-ad-active="true"');
    expect(html).toContain(`--ad-slot-h: ${LI_FOOTER_AD_SLOT_HEIGHT_PX}px;`);
    expect(html).toContain("li-ad-footer");
    expect(html).toContain('data-sponsor-variant="logo_on_light_svg"');
    expect(html).toContain(BKASH_CREATIVE_KIT.logo_on_light_svg_url);
  });

  it("builds multi-page LinkedIn PDF slide deck (cover + insights + summary)", () => {
    const slides = renderLiPdfDeckSlides({
      tokens: businessPulseBdTokens,
      localFontsCss: "",
      brandWordmark: "Business Pulse BD",
      editorial: EN_EDITORIAL,
      visualAsset: SAMPLE_ASSET,
      adDecision: ACTIVE_AD,
      creativeKit: BKASH_CREATIVE_KIT,
      sponsorPlacement: "HEADER_PILL",
    });
    expect(slides).toHaveLength(4);
    expect(slides[0]?.kind).toBe("BRIEFING_COVER");
    expect(slides[0]?.html).toContain("01 / 04");
    expect(slides[1]?.kind).toBe("KEY_INSIGHT");
    expect(slides[1]?.html).toContain("02 / 04");
    expect(slides[1]?.html).toContain("Inflation Trajectory");
    expect(slides[3]?.kind).toBe("EXECUTIVE_SUMMARY");
    expect(slides[3]?.html).toContain("04 / 04");
    expect(slides[3]?.html).toContain(BKASH_CREATIVE_KIT.logo_on_light_svg_url);
  });
});
