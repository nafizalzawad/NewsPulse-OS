import { z } from "zod";
import { ColorSchema, HexColorSchema, SemverSchema } from "./common.js";

const PlatformSurfaceSpecSchema = z
  .object({
    width_px: z.number().int().min(320).max(2400),
    height_px: z.number().int().min(320).max(2400),
    safe_top_px: z.number().int().min(0).max(400),
    safe_bottom_px: z.number().int().min(0).max(480),
    ad_slot_height_px: z.number().int().min(0).max(220),
    min_contrast_ratio: z.number().min(4.5).max(21),
  })
  .strict();

export const BrandDesignTokensSchema = z
  .object({
    brand_slug: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
    token_version: SemverSchema,
    style_archetype: z.enum([
      "editorial-magazine",
      "breaking-alert",
      "financial-paper",
      "minimal-broadcast",
    ]),
    surfaces: z
      .object({
        canvas_bg: ColorSchema,
        card_surface: ColorSchema,
        elevated_surface: ColorSchema,
        scrim_stops: z.tuple([ColorSchema, ColorSchema, ColorSchema, ColorSchema, ColorSchema]),
        hairline: ColorSchema,
      })
      .strict(),
    ink: z
      .object({
        primary: HexColorSchema,
        secondary: HexColorSchema,
        muted: HexColorSchema,
        inverse: HexColorSchema,
      })
      .strict(),
    brand_accent: z
      .object({
        primary: HexColorSchema,
        secondary: HexColorSchema,
        breaking: HexColorSchema,
      })
      .strict(),
    typography: z
      .object({
        bangla_display_family: z.enum([
          "Li Ador Noirrit",
          "Hind Siliguri",
          "Noto Sans Bengali",
          "Anek Bangla",
        ]),
        bangla_body_family: z.enum([
          "Li Ador Noirrit",
          "Hind Siliguri",
          "Noto Sans Bengali",
          "Anek Bangla",
        ]),
        latin_display_family: z.enum(["Newsreader", "Plus Jakarta Sans", "Space Grotesk"]),
        latin_body_family: z.enum(["Plus Jakarta Sans", "Newsreader", "Space Grotesk"]),
        mono_family: z.enum(["Space Grotesk", "Plus Jakarta Sans"]),
        headline_min_px: z.number().int().min(18).max(96),
        headline_max_px: z.number().int().min(24).max(140),
        body_px: z.number().int().min(14).max(48),
        line_height_bn: z.number().min(1.2).max(1.8),
        line_height_en: z.number().min(1.05).max(1.6),
        letter_spacing_bn_px: z.literal(0),
      })
      .strict(),
    geometry: z
      .object({
        outer_padding_px: z.number().int().min(24).max(120),
        inner_gap_px: z.number().int().min(8).max(64),
        border_radius_px: z.number().int().min(0).max(32),
        hairline_width_px: z.number().int().min(1).max(2),
        grain_opacity: z.number().min(0.02).max(0.03),
      })
      .strict(),
    platform_surface_map: z
      .object({
        ig_magazine_4_5_v2: PlatformSurfaceSpecSchema,
        ig_carousel_4_5_v2: PlatformSurfaceSpecSchema,
        fb_feed_4_5_v2: PlatformSurfaceSpecSchema,
        fb_breaking_1_1_v2: PlatformSurfaceSpecSchema,
        li_editorial_paper_4_5_v2: PlatformSurfaceSpecSchema,
        x_split_pane_16_9_v2: PlatformSurfaceSpecSchema,
        story_vertical_9_16_v2: PlatformSurfaceSpecSchema,
        telegram_card_16_9_v2: PlatformSurfaceSpecSchema,
      })
      .strict(),
  })
  .strict()
  .superRefine((tokens, ctx) => {
    if (tokens.typography.headline_min_px > tokens.typography.headline_max_px) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["typography", "headline_min_px"],
        message: "headline_min_px must be <= headline_max_px",
      });
    }
    if (tokens.platform_surface_map.story_vertical_9_16_v2.safe_top_px < 250) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["platform_surface_map", "story_vertical_9_16_v2", "safe_top_px"],
        message: "Stories top dead zone must be >= 250px",
      });
    }
    if (tokens.platform_surface_map.story_vertical_9_16_v2.safe_bottom_px < 340) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["platform_surface_map", "story_vertical_9_16_v2", "safe_bottom_px"],
        message: "Stories bottom dead zone must be >= 340px",
      });
    }
    if (tokens.platform_surface_map.ig_magazine_4_5_v2.safe_bottom_px < 90) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["platform_surface_map", "ig_magazine_4_5_v2", "safe_bottom_px"],
        message: "Instagram bottom chrome clearance must be >= 90px",
      });
    }
    if (tokens.platform_surface_map.telegram_card_16_9_v2.min_contrast_ratio < 7.0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["platform_surface_map", "telegram_card_16_9_v2", "min_contrast_ratio"],
        message: "Telegram contrast ratio must be >= 7.0",
      });
    }
  });

export type BrandDesignTokens = z.infer<typeof BrandDesignTokensSchema>;

export function validateBrandDesignTokens(input: unknown): BrandDesignTokens {
  return BrandDesignTokensSchema.parse(input);
}
