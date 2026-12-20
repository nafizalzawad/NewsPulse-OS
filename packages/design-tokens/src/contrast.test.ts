import { describe, expect, it } from "vitest";
import type { AdCreativeKit } from "@newspulse/shared-contracts";
import {
  assertTokenAccessibility,
  businessPulseBdTokens,
  dhakaMorningLightTokens,
  getContrastRatio,
  getRelativeLuminance,
  parseColorToRgb,
  resolveSurfaceLuminanceMode,
  selectHarmonizedSponsorSvg,
} from "./index.js";

const SAMPLE_KIT: AdCreativeKit = {
  id: "a5000000-0000-4000-8000-000000000001",
  advertiser_id: "a4000000-0000-4000-8000-000000000001",
  lockup_label: "PRESENTED BY",
  logo_on_dark_svg_url: "https://assets.newspulse.example/sponsors/bkash/logo-on-dark.svg",
  logo_on_light_svg_url: "https://assets.newspulse.example/sponsors/bkash/logo-on-light.svg",
  logo_mono_svg_url: "https://assets.newspulse.example/sponsors/bkash/logo-mono.svg",
  brand_accent_hex: "#E2136E",
  surface_tint_hex: "#1F0814",
  max_logo_height_px: 46,
  clearspace_px: 16,
};

describe("WCAG 2.1 color parsing & contrast math", () => {
  it("parses 3-digit, 6-digit, 8-digit hex and rgba colors deterministically", () => {
    expect(parseColorToRgb("#fff")).toEqual({ r: 255, g: 255, b: 255, a: 1 });
    expect(parseColorToRgb("#0B0F17")).toEqual({ r: 11, g: 15, b: 23, a: 1 });
    expect(parseColorToRgb("#00000080").a).toBeCloseTo(128 / 255, 4);
    expect(parseColorToRgb("rgba(17, 24, 39, 0.5)")).toEqual({ r: 17, g: 24, b: 39, a: 0.5 });
    expect(() => parseColorToRgb("not-a-color")).toThrow();
    expect(() => parseColorToRgb("rgba(300, 0, 0, 1)")).toThrow();
  });

  it("computes exact W3C relative luminance and contrast ratios", () => {
    expect(getRelativeLuminance("#000000")).toBe(0);
    expect(getRelativeLuminance("#FFFFFF")).toBe(1);
    expect(getRelativeLuminance("#777777")).toBeCloseTo(0.18447, 4);
    expect(getContrastRatio("#FFFFFF", "#000000")).toBe(21);
    expect(getContrastRatio("#0B0F17", "#0B0F17")).toBe(1);
    expect(getContrastRatio("#F8FAFC", "#0B0F17")).toBeCloseTo(
      getContrastRatio("#0B0F17", "#F8FAFC"),
      6,
    );
  });

  it("resolves dark vs light surface luminance mode accurately", () => {
    expect(resolveSurfaceLuminanceMode("#0B0F17")).toBe("dark");
    expect(resolveSurfaceLuminanceMode("#1F0814")).toBe("dark");
    expect(resolveSurfaceLuminanceMode("#FFFFFF")).toBe("light");
    expect(resolveSurfaceLuminanceMode("#F8F6F1")).toBe("light");
  });

  it("passes assertTokenAccessibility for both flagship presets", () => {
    const darkReport = assertTokenAccessibility(businessPulseBdTokens);
    expect(darkReport.ok).toBe(true);
    expect(darkReport.violations).toHaveLength(0);

    const lightReport = assertTokenAccessibility(dhakaMorningLightTokens);
    expect(lightReport.ok).toBe(true);
    expect(lightReport.violations).toHaveLength(0);
  });

  it("returns structured violations when ink/surface fails AA (4.5:1) or Telegram AAA (7.0:1)", () => {
    const unsafe = structuredClone(businessPulseBdTokens);
    unsafe.ink.muted = "#2A303C"; // Low contrast on #111827
    unsafe.ink.primary = "#6B7280"; // ~4.1 on #0B0F17 -> fails both AA and Telegram AAA
    const report = assertTokenAccessibility(unsafe);
    expect(report.ok).toBe(false);
    expect(report.violations.some((v) => v.pair === "ink.muted/card_surface")).toBe(true);
    expect(report.violations.some((v) => v.pair === "telegram.headline/canvas_bg")).toBe(true);
    for (const v of report.violations) {
      expect(v.actualRatio).toBeLessThan(v.requiredRatio);
    }
  });

  it("selects luminance-matched sponsor SVG variants and enforces >= 4.5:1 lockup label contrast", () => {
    const darkResult = selectHarmonizedSponsorSvg("#0B0F17", SAMPLE_KIT);
    expect(darkResult.variant).toBe("logo_on_dark_svg");
    expect(darkResult.logoUrl).toBe(SAMPLE_KIT.logo_on_dark_svg_url);
    expect(darkResult.labelContrastRatio).toBeGreaterThanOrEqual(4.5);

    const lightKit: AdCreativeKit = { ...SAMPLE_KIT, surface_tint_hex: "#F8FAFC" };
    const lightResult = selectHarmonizedSponsorSvg("#FFFFFF", lightKit);
    expect(lightResult.variant).toBe("logo_on_light_svg");
    expect(lightResult.logoUrl).toBe(SAMPLE_KIT.logo_on_light_svg_url);
    expect(lightResult.labelContrastRatio).toBeGreaterThanOrEqual(4.5);

    const monoResult = selectHarmonizedSponsorSvg("#111827", SAMPLE_KIT, {
      inventoryFormat: "HEADER_PILL",
    });
    expect(monoResult.variant).toBe("logo_mono_svg");
    expect(monoResult.logoUrl).toBe(SAMPLE_KIT.logo_mono_svg_url);
    expect(monoResult.labelContrastRatio).toBeGreaterThanOrEqual(4.5);
  });
});
