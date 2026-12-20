import { describe, expect, it } from "vitest";
import { ChromiumBrowserPool } from "./browser-pool.js";
import { FIT_TEXT_SCRIPT, TypographyOverflowError } from "./text-fitter.js";

describe("text-fitter & browser-pool unit contracts", () => {
  it("constructs TypographyOverflowError with structured diagnostics", () => {
    const err = new TypographyOverflowError({
      ok: false,
      reason: "OVERFLOW",
      elementId: "headline",
      finalFontSizePx: 44,
      minFontSizePx: 44,
      maxFontSizePx: 64,
      maxHeightPx: 220,
      scrollHeightPx: 340,
      overflowPx: 120,
    });
    expect(err).toBeInstanceOf(Error);
    expect(err.name).toBe("TypographyOverflowError");
    expect(err.overflowPx).toBe(120);
    expect(err.elementId).toBe("headline");
  });

  it("enforces Bangla letter-spacing and line-height bounds inside FIT_TEXT_SCRIPT", () => {
    expect(FIT_TEXT_SCRIPT).toContain("BANGLA_LETTER_SPACING");
    expect(FIT_TEXT_SCRIPT).toContain("BANGLA_LINE_HEIGHT");
    expect(FIT_TEXT_SCRIPT).toContain("1.18");
    expect(FIT_TEXT_SCRIPT).toContain("1.32");
    expect(FIT_TEXT_SCRIPT).toContain("OVERFLOW");
  });

  it("allowlists local/data/configured R2 origins and blocks rogue external hosts", () => {
    const pool = new ChromiumBrowserPool({
      allowedAssetOrigins: ["https://media.newspulse.example"],
    });
    expect(pool.isRequestUrlAllowed("data:image/svg+xml,<svg/>")).toBe(true);
    expect(pool.isRequestUrlAllowed("file:///usr/local/share/fonts/newspulse/a.ttf")).toBe(true);
    expect(pool.isRequestUrlAllowed("http://127.0.0.1:4010/fonts/hind-siliguri-400.ttf")).toBe(
      true,
    );
    expect(pool.isRequestUrlAllowed("https://media.newspulse.example/photo.jpg")).toBe(true);
    expect(pool.isRequestUrlAllowed("https://fonts.googleapis.com/css2?family=Inter")).toBe(false);
    expect(pool.isRequestUrlAllowed("https://fonts.gstatic.com/s/font.woff2")).toBe(false);
    expect(pool.isRequestUrlAllowed("https://rogue.example.com/tracker.png")).toBe(false);
  });
});
