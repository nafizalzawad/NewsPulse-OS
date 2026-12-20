import type {
  AdCreativeKit,
  AdDecisionResult,
  BrandDesignTokens,
  EditorialPayload,
  PlatformAdapterId,
  VisualAsset,
} from "@newspulse/shared-contracts";
import {
  FB_BANGLA_MIN_FONT_PX,
  FB_BREAKING_AD_SLOT_HEIGHT_PX,
  FB_FEED_AD_SLOT_HEIGHT_PX,
  renderFbBreaking1x1Html,
  renderFbFeed4x5Html,
} from "./fb-feed-and-breaking.js";
import { renderIgCarousel4x5Slides } from "./ig-carousel-4-5.js";
import { IG_MAGAZINE_AD_SLOT_HEIGHT_PX, renderIgMagazine4x5Html } from "./ig-magazine-4-5.js";
import {
  LI_FOOTER_AD_SLOT_HEIGHT_PX,
  LI_PAPER_CANVAS_HEIGHT_PX,
  LI_PAPER_CANVAS_WIDTH_PX,
  renderLiEditorialPaper4x5Html,
} from "./li-editorial-paper-4-5.js";
import {
  STORY_AD_PILL_HEIGHT_PX,
  STORY_CANVAS_HEIGHT_PX,
  STORY_CANVAS_WIDTH_PX,
  STORY_SAFE_BOTTOM_PX,
  STORY_SAFE_TOP_PX,
  renderStoryVertical9x16Html,
} from "./story-vertical-9-16.js";
import {
  TELEGRAM_AAA_MIN_CONTRAST,
  TELEGRAM_AD_SLOT_HEIGHT_PX,
  TELEGRAM_CANVAS_HEIGHT_PX,
  TELEGRAM_CANVAS_WIDTH_PX,
  renderTelegramCard16x9Html,
} from "./telegram-card-16-9.js";
import {
  X_SPLIT_AD_SLOT_HEIGHT_PX,
  X_SPLIT_CANVAS_HEIGHT_PX,
  X_SPLIT_CANVAS_WIDTH_PX,
  X_SPLIT_LEFT_PANE_WIDTH_PX,
  renderXSplitPane16x9Html,
} from "./x-split-pane-16-9.js";

export interface UnifiedAdapterRenderInput {
  tokens: BrandDesignTokens;
  localFontsCss: string;
  brandWordmark: string;
  editorial: EditorialPayload;
  visualAsset: VisualAsset | null;
  adDecision: AdDecisionResult;
  creativeKit?: AdCreativeKit;
  debugSafeZones?: boolean;
}

export interface AdapterViewportMeta {
  widthPx: number;
  heightPx: number;
  aspectRatio: "4:5" | "1:1" | "16:9" | "9:16";
  adSlotHeightPx: number;
  minContrastRatio: number;
  minBanglaFontPx: number;
  multiSlide: boolean;
}

export interface AdapterSafeZoneSpec {
  topDeadZonePx: number;
  bottomDeadZonePx: number;
  leftMarginPx: number;
  rightMarginPx: number;
  /** X split-pane: all text & sponsor track must satisfy rect.right <= leftPanelMaxRightPx */
  leftPanelMaxRightPx?: number;
  /** Stories: ad pill sits strictly above bottom dead zone (1920 - 360 = 1560px) */
  adPillBottomOffsetPx?: number;
}

export interface AdapterRegistryEntry {
  adapterId: PlatformAdapterId;
  viewport: AdapterViewportMeta;
  safeZones: AdapterSafeZoneSpec;
  renderHtml: (input: UnifiedAdapterRenderInput) => string;
}

/**
 * Exhaustive typed registry mapping every `PlatformAdapterId` in `RenderBatchV2Schema`
 * to its deterministic renderer, viewport metadata, and safe-zone assertion bounds.
 */
export const ADAPTER_REGISTRY: Record<PlatformAdapterId, AdapterRegistryEntry> = {
  ig_magazine_4_5_v2: {
    adapterId: "ig_magazine_4_5_v2",
    viewport: {
      widthPx: 1080,
      heightPx: 1350,
      aspectRatio: "4:5",
      adSlotHeightPx: IG_MAGAZINE_AD_SLOT_HEIGHT_PX,
      minContrastRatio: 4.5,
      minBanglaFontPx: 38,
      multiSlide: false,
    },
    safeZones: { topDeadZonePx: 48, bottomDeadZonePx: 90, leftMarginPx: 64, rightMarginPx: 64 },
    renderHtml: (input) => renderIgMagazine4x5Html(input),
  },
  ig_carousel_4_5_v2: {
    adapterId: "ig_carousel_4_5_v2",
    viewport: {
      widthPx: 1080,
      heightPx: 1350,
      aspectRatio: "4:5",
      adSlotHeightPx: IG_MAGAZINE_AD_SLOT_HEIGHT_PX,
      minContrastRatio: 4.5,
      minBanglaFontPx: 38,
      multiSlide: true,
    },
    safeZones: { topDeadZonePx: 48, bottomDeadZonePx: 90, leftMarginPx: 64, rightMarginPx: 64 },
    renderHtml: (input) => {
      const firstSlide = renderIgCarousel4x5Slides(input)[0];
      if (!firstSlide) {
        throw new Error("ig_carousel_4_5_v2 returned zero slides");
      }
      return firstSlide.html;
    },
  },
  fb_feed_4_5_v2: {
    adapterId: "fb_feed_4_5_v2",
    viewport: {
      widthPx: 1080,
      heightPx: 1350,
      aspectRatio: "4:5",
      adSlotHeightPx: FB_FEED_AD_SLOT_HEIGHT_PX,
      minContrastRatio: 4.5,
      minBanglaFontPx: FB_BANGLA_MIN_FONT_PX,
      multiSlide: false,
    },
    safeZones: { topDeadZonePx: 44, bottomDeadZonePx: 48, leftMarginPx: 56, rightMarginPx: 56 },
    renderHtml: (input) => renderFbFeed4x5Html(input),
  },
  fb_breaking_1_1_v2: {
    adapterId: "fb_breaking_1_1_v2",
    viewport: {
      widthPx: 1080,
      heightPx: 1080,
      aspectRatio: "1:1",
      adSlotHeightPx: FB_BREAKING_AD_SLOT_HEIGHT_PX,
      minContrastRatio: 4.5,
      minBanglaFontPx: FB_BANGLA_MIN_FONT_PX,
      multiSlide: false,
    },
    safeZones: { topDeadZonePx: 40, bottomDeadZonePx: 40, leftMarginPx: 52, rightMarginPx: 52 },
    renderHtml: (input) => renderFbBreaking1x1Html(input),
  },
  li_editorial_paper_4_5_v2: {
    adapterId: "li_editorial_paper_4_5_v2",
    viewport: {
      widthPx: LI_PAPER_CANVAS_WIDTH_PX,
      heightPx: LI_PAPER_CANVAS_HEIGHT_PX,
      aspectRatio: "4:5",
      adSlotHeightPx: LI_FOOTER_AD_SLOT_HEIGHT_PX,
      minContrastRatio: 4.5,
      minBanglaFontPx: 36,
      multiSlide: true,
    },
    safeZones: { topDeadZonePx: 56, bottomDeadZonePx: 48, leftMarginPx: 76, rightMarginPx: 76 },
    renderHtml: (input) => renderLiEditorialPaper4x5Html(input),
  },
  x_split_pane_16_9_v2: {
    adapterId: "x_split_pane_16_9_v2",
    viewport: {
      widthPx: X_SPLIT_CANVAS_WIDTH_PX,
      heightPx: X_SPLIT_CANVAS_HEIGHT_PX,
      aspectRatio: "16:9",
      adSlotHeightPx: X_SPLIT_AD_SLOT_HEIGHT_PX,
      minContrastRatio: 4.5,
      minBanglaFontPx: 36,
      multiSlide: false,
    },
    safeZones: {
      topDeadZonePx: 0,
      bottomDeadZonePx: 0,
      leftMarginPx: 64,
      rightMarginPx: 0,
      leftPanelMaxRightPx: X_SPLIT_LEFT_PANE_WIDTH_PX,
    },
    renderHtml: (input) => renderXSplitPane16x9Html(input),
  },
  story_vertical_9_16_v2: {
    adapterId: "story_vertical_9_16_v2",
    viewport: {
      widthPx: STORY_CANVAS_WIDTH_PX,
      heightPx: STORY_CANVAS_HEIGHT_PX,
      aspectRatio: "9:16",
      adSlotHeightPx: STORY_AD_PILL_HEIGHT_PX,
      minContrastRatio: 4.5,
      minBanglaFontPx: 38,
      multiSlide: false,
    },
    safeZones: {
      topDeadZonePx: STORY_SAFE_TOP_PX,
      bottomDeadZonePx: STORY_SAFE_BOTTOM_PX,
      leftMarginPx: 56,
      rightMarginPx: 56,
      adPillBottomOffsetPx: 360,
    },
    renderHtml: (input) => renderStoryVertical9x16Html(input),
  },
  telegram_card_16_9_v2: {
    adapterId: "telegram_card_16_9_v2",
    viewport: {
      widthPx: TELEGRAM_CANVAS_WIDTH_PX,
      heightPx: TELEGRAM_CANVAS_HEIGHT_PX,
      aspectRatio: "16:9",
      adSlotHeightPx: TELEGRAM_AD_SLOT_HEIGHT_PX,
      minContrastRatio: TELEGRAM_AAA_MIN_CONTRAST,
      minBanglaFontPx: 34,
      multiSlide: false,
    },
    safeZones: { topDeadZonePx: 36, bottomDeadZonePx: 36, leftMarginPx: 56, rightMarginPx: 56 },
    renderHtml: (input) => renderTelegramCard16x9Html(input),
  },
};

export function getAdapterEntry(adapterId: PlatformAdapterId): AdapterRegistryEntry {
  return ADAPTER_REGISTRY[adapterId];
}

export function listRegisteredAdapterIds(): readonly PlatformAdapterId[] {
  return Object.keys(ADAPTER_REGISTRY) as PlatformAdapterId[];
}
