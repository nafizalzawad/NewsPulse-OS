import { describe, expect, it } from "vitest";
import {
  PLATFORM_ADAPTER_IDS,
  type AdDecisionResult,
  type EditorialPayload,
  type VisualAsset,
} from "@newspulse/shared-contracts";
import {
  ADAPTER_REGISTRY,
  STORY_AD_PILL_BOTTOM_OFFSET_PX,
  STORY_AD_PILL_HEIGHT_PX,
  STORY_SAFE_BOTTOM_PX,
  STORY_SAFE_TOP_PX,
  TELEGRAM_AAA_MIN_CONTRAST,
  TELEGRAM_AD_SLOT_HEIGHT_PX,
  TELEGRAM_DARK_ELEVATED_BG,
  TELEGRAM_HEADLINE_INK,
  TELEGRAM_STAT_INK,
  X_SPLIT_AD_SLOT_HEIGHT_PX,
  X_SPLIT_LEFT_PANE_WIDTH_PX,
  X_SPLIT_RIGHT_PANE_WIDTH_PX,
  assertTelegramAaaContrast,
  businessPulseBdTokens,
  getAdapterEntry,
  listRegisteredAdapterIds,
  renderStoryVertical9x16Html,
  renderTelegramCard16x9Html,
  renderXSplitPane16x9Html,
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
  published_timestamp_bst: "2026-12-20T18:20:00+06:00",
  carousel_slides: [
    { index: 1, title: "রপ্তানি সূচক", body: "তৈরি পোশাক ও প্রযুক্তি খাতে উল্লেখযোগ্য প্রবৃদ্ধি।" },
    { index: 2, title: "রেমিট্যান্স প্রবাহ", body: "ব্যাংকিং চ্যানেলে প্রবাসী আয় দ্রুত বৃদ্ধি পেয়েছে।" },
  ],
  caption_text: "বিস্তারিত তথ্য ও বিশ্লেষণ দেখুন আমাদের পরবর্তী প্রতিবেদনে।",
  hashtags: ["#Bangladesh", "#Economy"],
};

const SAMPLE_ASSET: VisualAsset = {
  asset_url: "https://media.newspulse.example/photo.jpg",
  focal_point: { x: 0.5, y: 0.36 },
  asset_license_tier: "PRESS_RELEASE_VERIFIED",
  alt_text: "Dhaka financial skyline",
};

const ACTIVE_AD: AdDecisionResult = {
  active: true,
  flight_id: "a7000000-0000-4000-8000-000000000001",
  creative_kit_id: "a5000000-0000-4000-8000-000000000001",
  inventory_format: "FOOTER_LOCKUP",
  slot_height_px: 84,
  lockup_label: "PRESENTED BY",
  resolved_logo_svg_url: "https://assets.newspulse.example/sponsors/bkash/logo-on-dark.svg",
  brand_accent_hex: "#E2136E",
  surface_tint_hex: "#1F0814",
  max_logo_height_px: 40,
  clearspace_px: 12,
};

describe("Platform Adapter 5: x_split_pane_16_9_v2", () => {
  it("enforces 60/40 (960/640) split-pane and 84px left-only sponsor footer", () => {
    const htmlOff = renderXSplitPane16x9Html({
      tokens: businessPulseBdTokens,
      localFontsCss: "",
      brandWordmark: "Business Pulse BD",
      editorial: BN_EDITORIAL,
      visualAsset: SAMPLE_ASSET,
      adDecision: { active: false, reason: "NO_ELIGIBLE_FLIGHT" },
    });
    expect(htmlOff).toContain('data-adapter="x_split_pane_16_9_v2"');
    expect(htmlOff).toContain(
      `grid-template-columns: ${X_SPLIT_LEFT_PANE_WIDTH_PX}px ${X_SPLIT_RIGHT_PANE_WIDTH_PX}px;`,
    );
    expect(htmlOff).toContain("--x-ad-slot-h: 0px;");
    expect(htmlOff).not.toContain('data-ad-track="x-left"');

    const htmlOn = renderXSplitPane16x9Html({
      tokens: businessPulseBdTokens,
      localFontsCss: "",
      brandWordmark: "Business Pulse BD",
      editorial: BN_EDITORIAL,
      visualAsset: SAMPLE_ASSET,
      adDecision: ACTIVE_AD,
    });
    expect(htmlOn).toContain(`--x-ad-slot-h: ${X_SPLIT_AD_SLOT_HEIGHT_PX}px;`);
    expect(htmlOn).toContain('data-ad-track="x-left"');
    expect(htmlOn).toContain("letter-spacing: 0;");
  });
});

describe("Platform Adapter 6: story_vertical_9_16_v2", () => {
  it("enforces top 250px / bottom 340px dead zones and 88px pill at bottom 360px", () => {
    const htmlOff = renderStoryVertical9x16Html({
      tokens: businessPulseBdTokens,
      localFontsCss: "",
      brandWordmark: "Business Pulse BD",
      editorial: BN_EDITORIAL,
      visualAsset: SAMPLE_ASSET,
      adDecision: { active: false, reason: "TRAGEDY_AD_BLOCKED" },
    });
    expect(htmlOff).toContain('data-adapter="story_vertical_9_16_v2"');
    expect(htmlOff).toContain(`top: ${STORY_SAFE_TOP_PX}px;`);
    expect(htmlOff).toContain(`bottom: ${STORY_SAFE_BOTTOM_PX}px;`);
    expect(htmlOff).toContain('data-story-ad-active="false"');
    expect(htmlOff).not.toContain('data-ad-track="story-pill"');

    const htmlOn = renderStoryVertical9x16Html({
      tokens: businessPulseBdTokens,
      localFontsCss: "",
      brandWordmark: "Business Pulse BD",
      editorial: BN_EDITORIAL,
      visualAsset: SAMPLE_ASSET,
      adDecision: ACTIVE_AD,
      debugSafeZones: true,
    });
    expect(STORY_AD_PILL_BOTTOM_OFFSET_PX - STORY_SAFE_BOTTOM_PX).toBe(20);
    expect(htmlOn).toContain(`1fr ${STORY_AD_PILL_HEIGHT_PX}px 20px`);
    expect(htmlOn).toContain('data-ad-track="story-pill"');
    expect(htmlOn).toContain("SAFE TOP 250px");
    expect(htmlOn).toContain("SAFE BOTTOM 340px");
  });
});

describe("Platform Adapter 7: telegram_card_16_9_v2", () => {
  it("enforces WCAG AAA >= 7.0:1 contrast and 80px hairline sponsor strip", () => {
    expect(
      assertTelegramAaaContrast(TELEGRAM_HEADLINE_INK, TELEGRAM_DARK_ELEVATED_BG, "headline"),
    ).toBeGreaterThanOrEqual(TELEGRAM_AAA_MIN_CONTRAST);
    expect(
      assertTelegramAaaContrast(TELEGRAM_STAT_INK, TELEGRAM_DARK_ELEVATED_BG, "stat"),
    ).toBeGreaterThanOrEqual(TELEGRAM_AAA_MIN_CONTRAST);
    expect(() => assertTelegramAaaContrast("#64748B", TELEGRAM_DARK_ELEVATED_BG, "bad")).toThrow(
      /WCAG AAA/,
    );

    const html = renderTelegramCard16x9Html({
      tokens: businessPulseBdTokens,
      localFontsCss: "",
      brandWordmark: "Business Pulse BD",
      editorial: BN_EDITORIAL,
      visualAsset: SAMPLE_ASSET,
      adDecision: ACTIVE_AD,
    });
    expect(html).toContain('data-adapter="telegram_card_16_9_v2"');
    expect(html).toContain(`--ad-slot-h: ${TELEGRAM_AD_SLOT_HEIGHT_PX}px;`);
    expect(html).toContain('data-surface-bg="#0E1420"');
    expect(html).toContain("letter-spacing: 0;");
  });
});

describe("Unified ADAPTER_REGISTRY", () => {
  it("exhaustively registers every adapter_id in RenderBatchV2Schema (8/8)", () => {
    const ids = listRegisteredAdapterIds();
    expect(ids).toEqual(PLATFORM_ADAPTER_IDS);
    expect(Object.keys(ADAPTER_REGISTRY).sort()).toEqual([...PLATFORM_ADAPTER_IDS].sort());

    for (const id of PLATFORM_ADAPTER_IDS) {
      const entry = getAdapterEntry(id);
      expect(entry.adapterId).toBe(id);
      expect(entry.viewport.widthPx).toBeGreaterThan(0);
      expect(entry.viewport.heightPx).toBeGreaterThan(0);
      const html = entry.renderHtml({
        tokens: businessPulseBdTokens,
        localFontsCss: "",
        brandWordmark: "Business Pulse BD",
        editorial: BN_EDITORIAL,
        visualAsset: SAMPLE_ASSET,
        adDecision: ACTIVE_AD,
      });
      expect(html).toContain(`data-adapter="${id}"`);
    }

    expect(getAdapterEntry("story_vertical_9_16_v2").safeZones.topDeadZonePx).toBe(250);
    expect(getAdapterEntry("story_vertical_9_16_v2").safeZones.bottomDeadZonePx).toBe(340);
    expect(getAdapterEntry("x_split_pane_16_9_v2").safeZones.leftPanelMaxRightPx).toBe(960);
    expect(getAdapterEntry("telegram_card_16_9_v2").viewport.minContrastRatio).toBe(7.0);
  });
});
