import type { AdCreativeKit, BrandDesignTokens } from "@newspulse/shared-contracts";

export interface RgbaColor {
  r: number;
  g: number;
  b: number;
  a: number;
}

export interface AccessibilityViolation {
  pair: string;
  foreground: string;
  background: string;
  actualRatio: number;
  requiredRatio: number;
}

export interface AccessibilityReport {
  ok: boolean;
  violations: AccessibilityViolation[];
}

export type SponsorSvgVariant = "logo_on_dark_svg" | "logo_on_light_svg" | "logo_mono_svg";

export interface HarmonizedSponsorSelection {
  variant: SponsorSvgVariant;
  logoUrl: string;
  surfaceMode: "dark" | "light";
  resolvedLabelColor: string;
  labelContrastRatio: number;
}

export interface SponsorSelectionOptions {
  inventoryFormat?: string;
}

const HEX_SHORT_RE = /^#([0-9a-fA-F]{3})$/;
const HEX_FULL_RE = /^#([0-9a-fA-F]{6})([0-9a-fA-F]{2})?$/;
const RGBA_RE =
  /^rgba\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(0|1|0?\.\d+|1\.0+)\s*\)$/;

/**
 * Parse a 3/6/8-digit hex string or rgba(r,g,b,a) string into normalized RGB (0..255) + alpha (0..1).
 */
export function parseColorToRgb(color: string): RgbaColor {
  const trimmed = color.trim();

  const shortMatch = HEX_SHORT_RE.exec(trimmed);
  if (shortMatch?.[1]) {
    const [rH, gH, bH] = shortMatch[1].split("");
    return {
      r: Number.parseInt(`${rH}${rH}`, 16),
      g: Number.parseInt(`${gH}${gH}`, 16),
      b: Number.parseInt(`${bH}${bH}`, 16),
      a: 1,
    };
  }

  const fullMatch = HEX_FULL_RE.exec(trimmed);
  if (fullMatch?.[1]) {
    const hex = fullMatch[1];
    const alphaHex = fullMatch[2];
    return {
      r: Number.parseInt(hex.slice(0, 2), 16),
      g: Number.parseInt(hex.slice(2, 4), 16),
      b: Number.parseInt(hex.slice(4, 6), 16),
      a: alphaHex ? Number.parseInt(alphaHex, 16) / 255 : 1,
    };
  }

  const rgbaMatch = RGBA_RE.exec(trimmed);
  if (rgbaMatch?.[1] && rgbaMatch[2] && rgbaMatch[3] && rgbaMatch[4]) {
    const r = Number.parseInt(rgbaMatch[1], 10);
    const g = Number.parseInt(rgbaMatch[2], 10);
    const b = Number.parseInt(rgbaMatch[3], 10);
    const a = Number.parseFloat(rgbaMatch[4]);
    if (r > 255 || g > 255 || b > 255 || a < 0 || a > 1) {
      throw new RangeError(`RGBA channel out of range: "${color}"`);
    }
    return { r, g, b, a };
  }

  throw new Error(`Unsupported color format: "${color}"`);
}

function srgbChannelToLinear(channel: number): number {
  const c = channel / 255;
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}

function compositeOver(fg: RgbaColor, bg: RgbaColor): RgbaColor {
  const a = fg.a;
  return {
    r: Math.round(fg.r * a + bg.r * (1 - a)),
    g: Math.round(fg.g * a + bg.g * (1 - a)),
    b: Math.round(fg.b * a + bg.b * (1 - a)),
    a: 1,
  };
}

/**
 * W3C WCAG 2.1 relative luminance (0.0 black .. 1.0 white).
 */
export function getRelativeLuminance(color: string): number {
  const rgb = parseColorToRgb(color);
  const r = srgbChannelToLinear(rgb.r);
  const g = srgbChannelToLinear(rgb.g);
  const b = srgbChannelToLinear(rgb.b);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/**
 * W3C WCAG 2.1 contrast ratio (1.0 .. 21.0) between foreground and background colors.
 */
export function getContrastRatio(fgHex: string, bgHex: string): number {
  const bgParsed = parseColorToRgb(bgHex);
  const fgParsed = parseColorToRgb(fgHex);
  const effectiveBg =
    bgParsed.a < 1 ? compositeOver(bgParsed, { r: 11, g: 15, b: 23, a: 1 }) : bgParsed;
  const effectiveFg = fgParsed.a < 1 ? compositeOver(fgParsed, effectiveBg) : fgParsed;

  const lBg =
    0.2126 * srgbChannelToLinear(effectiveBg.r) +
    0.7152 * srgbChannelToLinear(effectiveBg.g) +
    0.0722 * srgbChannelToLinear(effectiveBg.b);
  const lFg =
    0.2126 * srgbChannelToLinear(effectiveFg.r) +
    0.7152 * srgbChannelToLinear(effectiveFg.g) +
    0.0722 * srgbChannelToLinear(effectiveFg.b);

  const lighter = Math.max(lFg, lBg);
  const darker = Math.min(lFg, lBg);
  return (lighter + 0.05) / (darker + 0.05);
}

/**
 * Classify a resolved surface color as dark or light for SVG logo & ink selection.
 */
export function resolveSurfaceLuminanceMode(surfaceHex: string): "dark" | "light" {
  return getRelativeLuminance(surfaceHex) < 0.35 ? "dark" : "light";
}

/**
 * Verify every key ink/surface pair meets WCAG AA (>= 4.5:1) and Telegram headlines
 * meet WCAG AAA (>= 7.0:1). Returns structured diagnostics rather than throwing.
 */
export function assertTokenAccessibility(tokens: BrandDesignTokens): AccessibilityReport {
  const pairs: Array<{ pair: string; fg: string; bg: string; required: number }> = [
    {
      pair: "ink.primary/canvas_bg",
      fg: tokens.ink.primary,
      bg: tokens.surfaces.canvas_bg,
      required: 4.5,
    },
    {
      pair: "ink.primary/card_surface",
      fg: tokens.ink.primary,
      bg: tokens.surfaces.card_surface,
      required: 4.5,
    },
    {
      pair: "ink.secondary/card_surface",
      fg: tokens.ink.secondary,
      bg: tokens.surfaces.card_surface,
      required: 4.5,
    },
    {
      pair: "ink.muted/card_surface",
      fg: tokens.ink.muted,
      bg: tokens.surfaces.card_surface,
      required: 4.5,
    },
    {
      pair: "kicker.text/brand_accent.primary",
      fg: tokens.ink.inverse,
      bg: tokens.brand_accent.primary,
      required: 4.5,
    },
    {
      pair: "telegram.headline/canvas_bg",
      fg: tokens.ink.primary,
      bg: tokens.surfaces.canvas_bg,
      required: Math.max(7.0, tokens.platform_surface_map.telegram_card_16_9_v2.min_contrast_ratio),
    },
  ];

  const violations: AccessibilityViolation[] = [];
  for (const check of pairs) {
    const actualRatio = getContrastRatio(check.fg, check.bg);
    if (actualRatio < check.required) {
      violations.push({
        pair: check.pair,
        foreground: check.fg,
        background: check.bg,
        actualRatio: Number(actualRatio.toFixed(2)),
        requiredRatio: check.required,
      });
    }
  }

  return { ok: violations.length === 0, violations };
}

/**
 * Deterministically pick the luminance-matched sponsor SVG variant and guarantee
 * lockup label contrast >= 4.5:1 against the resolved ad surface tint.
 */
export function selectHarmonizedSponsorSvg(
  surfaceHex: string,
  kit: AdCreativeKit,
  options?: SponsorSelectionOptions,
): HarmonizedSponsorSelection {
  const effectiveSurface = kit.surface_tint_hex || surfaceHex;
  const surfaceMode = resolveSurfaceLuminanceMode(effectiveSurface);

  let variant: SponsorSvgVariant;
  let logoUrl: string;
  if (options?.inventoryFormat === "HEADER_PILL") {
    variant = "logo_mono_svg";
    logoUrl = kit.logo_mono_svg_url;
  } else if (surfaceMode === "dark") {
    variant = "logo_on_dark_svg";
    logoUrl = kit.logo_on_dark_svg_url;
  } else {
    variant = "logo_on_light_svg";
    logoUrl = kit.logo_on_light_svg_url;
  }

  const lightInk = "#F8FAFC";
  const darkInk = "#0B0F17";
  const lightRatio = getContrastRatio(lightInk, effectiveSurface);
  const darkRatio = getContrastRatio(darkInk, effectiveSurface);
  const resolvedLabelColor = lightRatio >= darkRatio ? lightInk : darkInk;
  const labelContrastRatio = Number(Math.max(lightRatio, darkRatio).toFixed(2));

  if (labelContrastRatio < 4.5) {
    throw new Error(
      `Sponsor lockup label fails WCAG AA contrast (${labelContrastRatio}:1 < 4.5:1) on ${effectiveSurface}`,
    );
  }

  return {
    variant,
    logoUrl,
    surfaceMode,
    resolvedLabelColor,
    labelContrastRatio,
  };
}
