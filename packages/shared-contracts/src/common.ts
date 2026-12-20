import { z } from "zod";

export const PLATFORM_ADAPTER_IDS = [
  "ig_magazine_4_5_v2",
  "ig_carousel_4_5_v2",
  "fb_feed_4_5_v2",
  "fb_breaking_1_1_v2",
  "li_editorial_paper_4_5_v2",
  "x_split_pane_16_9_v2",
  "story_vertical_9_16_v2",
  "telegram_card_16_9_v2",
] as const;

export const PlatformAdapterIdSchema = z.enum(PLATFORM_ADAPTER_IDS);
export type PlatformAdapterId = z.infer<typeof PlatformAdapterIdSchema>;

export const ContentLanguageSchema = z.enum(["BN", "EN", "BILINGUAL"]);
export type ContentLanguage = z.infer<typeof ContentLanguageSchema>;

export const HEX_COLOR_REGEX = /^#(?:[0-9A-Fa-f]{3}|[0-9A-Fa-f]{6}|[0-9A-Fa-f]{8})$/;
export const HexColorSchema = z.string().regex(HEX_COLOR_REGEX, "Expected valid hex color");

const BYTE = "(?:25[0-5]|2[0-4]\\d|1\\d\\d|[1-9]?\\d)";
const ALPHA = "(?:0|1|0?\\.\\d+|1\\.0+)";
export const RGBA_COLOR_REGEX = new RegExp(
  `^rgba\\(\\s*${BYTE}\\s*,\\s*${BYTE}\\s*,\\s*${BYTE}\\s*,\\s*${ALPHA}\\s*\\)$`,
);
export const RgbaColorSchema = z
  .string()
  .regex(RGBA_COLOR_REGEX, "Expected valid rgba(r, g, b, a) color");

export const ColorSchema = z.union([HexColorSchema, RgbaColorSchema]);
export type ColorValue = z.infer<typeof ColorSchema>;

export const SEMVER_REGEX = /^(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)$/;
export const SemverSchema = z.string().regex(SEMVER_REGEX, "Expected semantic version X.Y.Z");

export const UuidSchema = z.string().uuid();

export const IsoUtcTimestampSchema = z
  .string()
  .datetime({ offset: false })
  .describe("UTC ISO-8601 timestamp ending in Z");

export const BstTimestampSchema = z
  .string()
  .regex(
    /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\+06:00$/,
    "Expected Asia/Dhaka BST timestamp with +06:00 offset",
  );

export const BstDateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Expected YYYY-MM-DD BST date");

export const HttpsUrlSchema = z
  .string()
  .url()
  .refine((val) => val.startsWith("https://"), "URL must use https://");

export const SvgHttpsUrlSchema = HttpsUrlSchema.refine(
  (val) => /\.svg(?:[?#].*)?$/i.test(val),
  "Logo URL must reference an .svg asset",
);

const DISALLOWED_MARKUP_OR_STYLE_PATTERNS: readonly RegExp[] = [
  /<\/?[a-z][^>]*>/i,
  /\bstyle\s*=/i,
  /#(?:[0-9A-Fa-f]{3}|[0-9A-Fa-f]{6}|[0-9A-Fa-f]{8})\b/,
  /\brgba?\s*\(/i,
  /\b(?:background-color|font-size|font-family|font-weight|letter-spacing|line-height|margin|padding|display)\s*:/i,
  /\{[^}]*:[^}]*\}/,
];

/**
 * Return true if an editorial string contains disallowed HTML tags, CSS declarations,
 * hex color codes, or rgb()/rgba() color functions.
 */
export function containsDisallowedStyleOrMarkup(value: string): boolean {
  return DISALLOWED_MARKUP_OR_STYLE_PATTERNS.some((pattern) => pattern.test(value));
}

export const SafeEditorialStringSchema = (minLen: number, maxLen: number) =>
  z
    .string()
    .trim()
    .min(minLen)
    .max(maxLen)
    .refine(
      (val) => !containsDisallowedStyleOrMarkup(val),
      "Editorial text must not contain CSS, HTML tags, hex codes, or color functions",
    );
