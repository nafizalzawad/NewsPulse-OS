import { assertTokenAccessibility, businessPulseBdTokens } from "@newspulse/design-tokens";
import { describe, expect, it } from "vitest";
import { bumpSemver, computeTokenJsonDiff } from "./versioning";

describe("Design DNA Studio versioning & WCAG guard", () => {
  it("bumps semver versions cleanly for patch and minor publishes", () => {
    expect(bumpSemver("2.4.0", "patch")).toBe("2.4.1");
    expect(bumpSemver("2.4.9", "minor")).toBe("2.5.0");
  });

  it("computes exact JSON diffs between token versions", () => {
    const next = {
      ...businessPulseBdTokens,
      token_version: "2.4.1",
      brand_accent: {
        ...businessPulseBdTokens.brand_accent,
        primary: "#10B981",
      },
    };
    const diffs = computeTokenJsonDiff(businessPulseBdTokens, next);
    expect(diffs).toHaveLength(2);
    expect(diffs.some((d) => d.path === "brand_accent.primary")).toBe(true);
    expect(diffs.some((d) => d.path === "token_version")).toBe(true);
  });

  it("passes flagship preset WCAG checks and blocks low-contrast ink/surface pairs", () => {
    expect(assertTokenAccessibility(businessPulseBdTokens).ok).toBe(true);

    const lowContrast = {
      ...businessPulseBdTokens,
      ink: {
        ...businessPulseBdTokens.ink,
        primary: "#22252A", // way below 4.5:1 on obsidian dark surface
      },
    };
    const report = assertTokenAccessibility(lowContrast);
    expect(report.ok).toBe(false);
    expect(report.violations.length).toBeGreaterThan(0);
  });
});
