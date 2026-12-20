import { describe, expect, it } from "vitest";
import type { AdDecisionResult, EditorialPayload, VisualAsset } from "@newspulse/shared-contracts";
import {
  businessPulseBdTokens,
  escapeHtml,
  renderIgCarousel4x5Slides,
  renderIgMagazine4x5Html,
} from "../index.js";

const SAMPLE_EDITORIAL: EditorialPayload = {
  language: "BN",
  category: "Economy",
  kicker: "অর্থনীতি",
  headline: "বাংলাদেশ ব্যাংকের নতুন নীতিমালায় রপ্তানি প্রবৃদ্ধি ১২% বেড়েছে",
  highlight_token: "১২% বৃদ্ধি",
  executive_bullets: [
    "গত প্রান্তিকে রপ্তানি আয় রেকর্ড উচ্চতায় পৌঁছেছে",
    "প্রবাসী আয়ে স্থিতিশীল প্রবৃদ্ধি বজায় রয়েছে",
    "বৈদেশিক মুদ্রার রিজার্ভ চাপ কমে এসেছে",
  ],
  source_credit: "Bangladesh Bank",
  published_timestamp_bst: "2026-12-20T17:45:00+06:00",
  carousel_slides: [
    { index: 1, title: "রপ্তানি সূচক", body: "তৈরি পোশাক ও প্রযুক্তি খাতে উল্লেখযোগ্য প্রবৃদ্ধি।" },
    { index: 2, title: "রেমিট্যান্স প্রবাহ", body: "ব্যাংকিং চ্যানেলে প্রবাসী আয় দ্রুত বৃদ্ধি পেয়েছে।" },
    { index: 3, title: "রিজার্ভ পরিস্থিতি", body: "আমদানি দায় পরিশোধের পরও রিজার্ভ স্থিতিশীল।" },
  ],
  caption_text: "বিস্তারিত তথ্য ও বিশ্লেষণ দেখুন আমাদের পরবর্তী প্রতিবেদনে।",
  hashtags: ["#Bangladesh", "#Economy"],
};

const SAMPLE_ASSET: VisualAsset = {
  asset_url: "https://media.newspulse.example/photo.jpg",
  focal_point: { x: 0.42, y: 0.28 },
  asset_license_tier: "PRESS_RELEASE_VERIFIED",
  alt_text: "Bangladesh Bank building",
};

const ACTIVE_FOOTER_AD: AdDecisionResult = {
  active: true,
  flight_id: "a7000000-0000-4000-8000-000000000001",
  creative_kit_id: "a5000000-0000-4000-8000-000000000001",
  inventory_format: "FOOTER_LOCKUP",
  slot_height_px: 116,
  lockup_label: "PRESENTED BY",
  resolved_logo_svg_url: "https://assets.newspulse.example/sponsors/bkash/logo-on-dark.svg",
  brand_accent_hex: "#E2136E",
  surface_tint_hex: "#1F0814",
  max_logo_height_px: 46,
  clearspace_px: 16,
};

const ACTIVE_OUTRO_AD: AdDecisionResult = {
  ...ACTIVE_FOOTER_AD,
  inventory_format: "CAROUSEL_OUTRO",
  outro_slide_asset_url: "https://assets.newspulse.example/sponsors/bkash/outro.png",
};

describe("Base shell & IG 4:5 adapters", () => {
  it("escapes HTML safely to block injection", () => {
    expect(escapeHtml(`<script>"x"&'y'</script>`)).toBe(
      "&lt;script&gt;&quot;x&quot;&amp;&#39;y&#39;&lt;/script&gt;",
    );
  });

  it("renders ig_magazine_4_5_v2 with Sponsor OFF (--ad-slot-h: 0px) and focal point crop", () => {
    const html = renderIgMagazine4x5Html({
      tokens: businessPulseBdTokens,
      localFontsCss: "",
      brandWordmark: "Business Pulse BD",
      editorial: SAMPLE_EDITORIAL,
      visualAsset: SAMPLE_ASSET,
      adDecision: { active: false, reason: "NO_ELIGIBLE_FLIGHT" },
    });
    expect(html).toContain('data-ad-active="false"');
    expect(html).toContain("object-position:42.0% 28.0%;");
    expect(html).toContain("letter-spacing: 0;");
    expect(html).toContain('data-mode="photo"');
  });

  it("renders ig_magazine_4_5_v2 with Sponsor ON (116px PR Ad Track) and safe zone debug mode", () => {
    const html = renderIgMagazine4x5Html({
      tokens: businessPulseBdTokens,
      localFontsCss: "",
      brandWordmark: "Business Pulse BD",
      editorial: SAMPLE_EDITORIAL,
      visualAsset: SAMPLE_ASSET,
      adDecision: ACTIVE_FOOTER_AD,
      debugSafeZones: true,
      coSponsorHeaderLabel: "IN BRIEF",
    });
    expect(html).toContain('data-ad-active="true"');
    expect(html).toContain("--ad-slot-h: 116px;");
    expect(html).toContain("PRESENTED BY");
    expect(html).toContain("debug-safe-zones");
    expect(html).toContain("SAFE BOTTOM 90px");
  });

  it("renders Pure Typographic Editorial Data-Card mode when visualAsset is null", () => {
    const html = renderIgMagazine4x5Html({
      tokens: businessPulseBdTokens,
      localFontsCss: "",
      brandWordmark: "Business Pulse BD",
      editorial: SAMPLE_EDITORIAL,
      visualAsset: null,
      adDecision: { active: false, reason: "TRAGEDY_AD_BLOCKED" },
    });
    expect(html).toContain('data-mode="typographic"');
    expect(html).toContain("DATA BRIEF");
    expect(html).toContain("১২% বৃদ্ধি");
  });

  it("renders 5-slide ig_carousel_4_5_v2 with Full-Canvas PR Sponsored Native Outro Slide", () => {
    const slides = renderIgCarousel4x5Slides({
      tokens: businessPulseBdTokens,
      localFontsCss: "",
      brandWordmark: "Business Pulse BD",
      editorial: SAMPLE_EDITORIAL,
      visualAsset: SAMPLE_ASSET,
      adDecision: ACTIVE_OUTRO_AD,
      outroCreative: {
        clientName: "bKash",
        tagline: "সহজ ও নিরাপদ ডিজিটাল লেনদেন",
        ctaLabel: "LEARN MORE",
      },
    });
    expect(slides).toHaveLength(5);
    expect(slides[0]?.kind).toBe("COVER");
    expect(slides[0]?.html).toContain("01 / 05");
    expect(slides[1]?.kind).toBe("BODY");
    expect(slides[4]?.kind).toBe("PR_OUTRO");
    expect(slides[4]?.html).toContain("LEARN MORE");
    expect(slides[4]?.html).toContain("05 / 05");
  });

  it("renders standard Source/Context wrap-up slide when no CAROUSEL_OUTRO ad is active", () => {
    const slides = renderIgCarousel4x5Slides({
      tokens: businessPulseBdTokens,
      localFontsCss: "",
      brandWordmark: "Business Pulse BD",
      editorial: SAMPLE_EDITORIAL,
      visualAsset: null,
      adDecision: { active: false, reason: "NO_ELIGIBLE_FLIGHT" },
    });
    expect(slides).toHaveLength(5);
    expect(slides[4]?.kind).toBe("CONTEXT_OUTRO");
    expect(slides[4]?.html).toContain("SOURCES &amp; CONTEXT");
  });
});
