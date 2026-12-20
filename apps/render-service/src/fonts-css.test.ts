import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  BANGLA_BODY_FALLBACK_STACK,
  BANGLA_DISPLAY_FALLBACK_STACK,
  DEFAULT_FONTS_DIR,
  buildLocalFontsCss,
  loadFontManifest,
} from "./fonts-css.js";

describe("Local bundled Bangla & Latin fonts", () => {
  it("contains all 18 checksum-verified font files on disk", () => {
    const manifest = loadFontManifest(DEFAULT_FONTS_DIR);
    expect(manifest.fontCount).toBe(18);
    expect(manifest.fonts).toHaveLength(18);

    for (const entry of manifest.fonts) {
      const absPath = path.join(DEFAULT_FONTS_DIR, entry.file);
      expect(fs.existsSync(absPath), `Missing font file: ${entry.file}`).toBe(true);
      const bytes = fs.readFileSync(absPath);
      const hash = createHash("sha256").update(bytes).digest("hex");
      expect(hash).toBe(entry.sha256);
    }

    const families = new Set(manifest.fonts.map((f) => f.family));
    for (const required of [
      "Hind Siliguri",
      "Noto Sans Bengali",
      "Anek Bangla",
      "Plus Jakarta Sans",
      "Newsreader",
      "Space Grotesk",
    ]) {
      expect(families.has(required)).toBe(true);
    }
  });

  it("emits strictly offline @font-face CSS with zero Google Fonts CDN references", () => {
    const fileCss = buildLocalFontsCss();
    expect(fileCss).not.toContain("fonts.googleapis.com");
    expect(fileCss).not.toContain("fonts.gstatic.com");
    expect(fileCss).toContain("file://");
    expect(fileCss).toContain("font-display: block;");
    expect(fileCss).toContain("letter-spacing: 0;");

    const httpCss = buildLocalFontsCss({ httpBaseUrl: "http://127.0.0.1:4010/fonts" });
    expect(httpCss).toContain(
      'url("http://127.0.0.1:4010/fonts/hind-siliguri/hind-siliguri-400.ttf")',
    );
    expect(httpCss).not.toContain("fonts.googleapis.com");
  });

  it("exposes deterministic fallback chains for licensed Li Ador Noirrit", () => {
    expect(BANGLA_DISPLAY_FALLBACK_STACK).toContain("Li Ador Noirrit");
    expect(BANGLA_DISPLAY_FALLBACK_STACK).toContain("Hind Siliguri");
    expect(BANGLA_BODY_FALLBACK_STACK).toContain("Noto Sans Bengali");
  });
});
