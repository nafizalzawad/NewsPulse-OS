import { describe, expect, it } from "vitest";
import { validateBrandDesignTokens } from "@newspulse/shared-contracts";
import {
  businessPulseBdTokens,
  compileTokensToCssVariables,
  dhakaMorningLightTokens,
  generateNoiseSvgDataUri,
} from "./index.js";

describe("Token presets & CSS compiler", () => {
  it("exports valid presets conforming strictly to BrandDesignTokensSchema", () => {
    const bp = validateBrandDesignTokens(businessPulseBdTokens);
    expect(bp.brand_slug).toBe("business-pulse-bd");
    expect(bp.token_version).toBe("2.4.0");
    expect(bp.typography.letter_spacing_bn_px).toBe(0);

    const light = validateBrandDesignTokens(dhakaMorningLightTokens);
    expect(light.brand_slug).toBe("dhaka-morning-editorial");
    expect(light.typography.letter_spacing_bn_px).toBe(0);
  });

  it("generates an offline monochrome SVG data-URI grain texture", () => {
    const uri = generateNoiseSvgDataUri(0.025);
    expect(uri.startsWith("data:image/svg+xml,")).toBe(true);
    expect(uri).toContain("feTurbulence");
    expect(uri).toContain("0.025");
    expect(() => generateNoiseSvgDataUri(-0.01)).toThrow();
    expect(() => generateNoiseSvgDataUri(1.5)).toThrow();
  });

  it("compiles all required CSS custom properties deterministically", () => {
    const cssA = compileTokensToCssVariables(businessPulseBdTokens, "ig_magazine_4_5_v2");
    const cssB = compileTokensToCssVariables(businessPulseBdTokens, "ig_magazine_4_5_v2");
    expect(cssA).toBe(cssB);

    const requiredVars = [
      "--surface-bg",
      "--surface-elevated",
      "--hairline-color",
      "--ink-primary",
      "--ink-muted",
      "--brand-accent",
      "--breaking-alert",
      "--kicker-bg",
      "--kicker-text",
      "--font-bn-display",
      "--font-bn-body",
      "--font-en-display",
      "--font-en-serif",
      "--font-mono",
      "--pad-x",
      "--radius",
      "--hairline-w",
      "--accent-bar-w",
      "--grain-opacity",
    ];
    for (const v of requiredVars) {
      expect(cssA).toContain(`${v}:`);
    }
    expect(cssA).toMatchInlineSnapshot(`
      ":root {
        --surface-bg: #0B0F17;
        --surface-elevated: rgba(17, 24, 39, 0.94);
        --hairline-color: rgba(255, 255, 255, 0.14);
        --ink-primary: #F8FAFC;
        --ink-muted: #94A3B8;
        --brand-accent: #D97706;
        --breaking-alert: #DC2626;
        --kicker-bg: #D97706;
        --kicker-text: #0B0F17;
        --font-bn-display: "Li Ador Noirrit", "Noto Sans Bengali", sans-serif;
        --font-bn-body: "Hind Siliguri", "Noto Sans Bengali", sans-serif;
        --font-en-display: "Plus Jakarta Sans", sans-serif;
        --font-en-serif: "Newsreader", Georgia, serif;
        --font-mono: "Space Grotesk", monospace;
        --pad-x: 48px;
        --radius: 10px;
        --hairline-w: 1px;
        --accent-bar-w: 4px;
        --grain-opacity: 0.025;
        --grain-data-uri: url("data:image/svg+xml,%3Csvg%20xmlns%3D'http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg'%20width%3D'160'%20height%3D'160'%20viewBox%3D'0%200%20160%20160'%3E%3Cfilter%20id%3D'n'%3E%3CfeTurbulence%20type%3D'fractalNoise'%20baseFrequency%3D'0.85'%20numOctaves%3D'3'%20stitchTiles%3D'stitch'%2F%3E%3CfeColorMatrix%20type%3D'saturate'%20values%3D'0'%2F%3E%3C%2Ffilter%3E%3Crect%20width%3D'100%25'%20height%3D'100%25'%20filter%3D'url(%23n)'%20opacity%3D'0.025'%2F%3E%3C%2Fsvg%3E");
        --scrim-gradient: linear-gradient(180deg, rgba(11, 15, 23, 0.00) 0%, rgba(11, 15, 23, 0.16) 28%, rgba(11, 15, 23, 0.42) 56%, rgba(11, 15, 23, 0.76) 80%, rgba(11, 15, 23, 0.97) 100%);
        --letter-spacing-bn: 0px;
        --canvas-w: 1080px;
        --canvas-h: 1350px;
        --safe-top: 48px;
        --safe-bottom: 90px;
        --ad-slot-default-h: 96px;
        --min-contrast-ratio: 4.5;
      }"
    `);
  });

  it("compiles light-dominant preset for Telegram with 7.0 contrast floor", () => {
    const css = compileTokensToCssVariables(dhakaMorningLightTokens, "telegram_card_16_9_v2");
    expect(css).toContain("--surface-bg: #F8F6F1;");
    expect(css).toContain("--canvas-w: 1280px;");
    expect(css).toContain("--canvas-h: 720px;");
    expect(css).toContain("--min-contrast-ratio: 7;");
  });
});
