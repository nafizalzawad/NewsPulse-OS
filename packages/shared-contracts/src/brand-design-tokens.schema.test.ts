import { describe, expect, it } from "vitest";
import {
  BrandDesignTokensSchema,
  validateBrandDesignTokens,
  type BrandDesignTokens,
} from "./index.js";

function validTokens(): BrandDesignTokens {
  return {
    brand_slug: "newspulse-bangla",
    token_version: "2.0.0",
    style_archetype: "editorial-magazine",
    surfaces: {
      canvas_bg: "#0B0F17",
      card_surface: "#121826",
      elevated_surface: "rgba(18, 24, 38, 0.92)",
      scrim_stops: [
        "rgba(11, 15, 23, 0.00)",
        "rgba(11, 15, 23, 0.14)",
        "rgba(11, 15, 23, 0.38)",
        "rgba(11, 15, 23, 0.72)",
        "rgba(11, 15, 23, 0.96)",
      ],
      hairline: "rgba(255, 255, 255, 0.14)",
    },
    ink: {
      primary: "#F8FAFC",
      secondary: "#CBD5E1",
      muted: "#94A3B8",
      inverse: "#0B0F17",
    },
    brand_accent: {
      primary: "#E11D48",
      secondary: "#F59E0B",
      breaking: "#DC2626",
    },
    typography: {
      bangla_display_family: "Li Ador Noirrit",
      bangla_body_family: "Hind Siliguri",
      latin_display_family: "Newsreader",
      latin_body_family: "Plus Jakarta Sans",
      mono_family: "Space Grotesk",
      headline_min_px: 28,
      headline_max_px: 64,
      body_px: 22,
      line_height_bn: 1.38,
      line_height_en: 1.24,
      letter_spacing_bn_px: 0,
    },
    geometry: {
      outer_padding_px: 48,
      inner_gap_px: 20,
      border_radius_px: 12,
      hairline_width_px: 1,
      grain_opacity: 0.025,
    },
    platform_surface_map: {
      ig_magazine_4_5_v2: {
        width_px: 1080,
        height_px: 1350,
        safe_top_px: 48,
        safe_bottom_px: 90,
        ad_slot_height_px: 96,
        min_contrast_ratio: 4.5,
      },
      ig_carousel_4_5_v2: {
        width_px: 1080,
        height_px: 1350,
        safe_top_px: 48,
        safe_bottom_px: 90,
        ad_slot_height_px: 88,
        min_contrast_ratio: 4.5,
      },
      fb_feed_4_5_v2: {
        width_px: 1080,
        height_px: 1350,
        safe_top_px: 48,
        safe_bottom_px: 48,
        ad_slot_height_px: 96,
        min_contrast_ratio: 4.5,
      },
      fb_breaking_1_1_v2: {
        width_px: 1080,
        height_px: 1080,
        safe_top_px: 40,
        safe_bottom_px: 40,
        ad_slot_height_px: 88,
        min_contrast_ratio: 4.5,
      },
      li_editorial_paper_4_5_v2: {
        width_px: 1080,
        height_px: 1350,
        safe_top_px: 56,
        safe_bottom_px: 56,
        ad_slot_height_px: 92,
        min_contrast_ratio: 4.5,
      },
      x_split_pane_16_9_v2: {
        width_px: 1600,
        height_px: 900,
        safe_top_px: 40,
        safe_bottom_px: 40,
        ad_slot_height_px: 76,
        min_contrast_ratio: 4.5,
      },
      story_vertical_9_16_v2: {
        width_px: 1080,
        height_px: 1920,
        safe_top_px: 250,
        safe_bottom_px: 340,
        ad_slot_height_px: 104,
        min_contrast_ratio: 4.5,
      },
      telegram_card_16_9_v2: {
        width_px: 1280,
        height_px: 720,
        safe_top_px: 36,
        safe_bottom_px: 36,
        ad_slot_height_px: 72,
        min_contrast_ratio: 7.0,
      },
    },
  };
}

describe("BrandDesignTokensSchema", () => {
  it("accepts a complete valid v2.0 design tokens payload", () => {
    const parsed = validateBrandDesignTokens(validTokens());
    expect(parsed.token_version).toBe("2.0.0");
    expect(parsed.typography.letter_spacing_bn_px).toBe(0);
  });

  it("rejects invalid semver token_version", () => {
    const input = validTokens();
    input.token_version = "v2.0";
    expect(BrandDesignTokensSchema.safeParse(input).success).toBe(false);
  });

  it("rejects malformed hex and rgba color strings", () => {
    const badHex = validTokens();
    badHex.brand_accent.primary = "red";
    expect(BrandDesignTokensSchema.safeParse(badHex).success).toBe(false);

    const badRgba = validTokens();
    badRgba.surfaces.elevated_surface = "rgba(300, 0, 0, 1.5)";
    expect(BrandDesignTokensSchema.safeParse(badRgba).success).toBe(false);

    const badRgbRange = validTokens();
    badRgbRange.surfaces.hairline = "rgba(256, 255, 255, 0.2)";
    expect(BrandDesignTokensSchema.safeParse(badRgbRange).success).toBe(false);
  });

  it("enforces non-zero letter spacing ban on Bangla", () => {
    const input = validTokens();
    (input.typography as { letter_spacing_bn_px: number }).letter_spacing_bn_px = 1;
    expect(BrandDesignTokensSchema.safeParse(input).success).toBe(false);
  });

  it("enforces safe padding, radius, and grain opacity bounds", () => {
    const badPadding = validTokens();
    badPadding.geometry.outer_padding_px = 4;
    expect(BrandDesignTokensSchema.safeParse(badPadding).success).toBe(false);

    const badRadius = validTokens();
    badRadius.geometry.border_radius_px = 200;
    expect(BrandDesignTokensSchema.safeParse(badRadius).success).toBe(false);

    const badGrain = validTokens();
    badGrain.geometry.grain_opacity = 0.5;
    expect(BrandDesignTokensSchema.safeParse(badGrain).success).toBe(false);
  });

  it("enforces headline_min_px <= headline_max_px", () => {
    const input = validTokens();
    input.typography.headline_min_px = 70;
    input.typography.headline_max_px = 40;
    expect(BrandDesignTokensSchema.safeParse(input).success).toBe(false);
  });

  it("enforces platform safe zones and Telegram >= 7.0 contrast", () => {
    const badStories = validTokens();
    badStories.platform_surface_map.story_vertical_9_16_v2.safe_top_px = 120;
    expect(BrandDesignTokensSchema.safeParse(badStories).success).toBe(false);

    const badStoriesBottom = validTokens();
    badStoriesBottom.platform_surface_map.story_vertical_9_16_v2.safe_bottom_px = 200;
    expect(BrandDesignTokensSchema.safeParse(badStoriesBottom).success).toBe(false);

    const badIg = validTokens();
    badIg.platform_surface_map.ig_magazine_4_5_v2.safe_bottom_px = 40;
    expect(BrandDesignTokensSchema.safeParse(badIg).success).toBe(false);

    const badTelegram = validTokens();
    badTelegram.platform_surface_map.telegram_card_16_9_v2.min_contrast_ratio = 4.5;
    expect(BrandDesignTokensSchema.safeParse(badTelegram).success).toBe(false);
  });

  it("rejects unknown top-level keys", () => {
    const input = { ...validTokens(), extra_css: "body{}" };
    expect(BrandDesignTokensSchema.safeParse(input).success).toBe(false);
  });
});
