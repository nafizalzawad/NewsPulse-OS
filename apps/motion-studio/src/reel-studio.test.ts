import { describe, expect, it } from "vitest";
import {
  sampleBanglaReelProps,
  sampleSponsoredBanglaReelProps,
} from "./fixtures/sample-bangla-reel.js";
import {
  DEFAULT_REEL_DURATION_FRAMES,
  NewsPulseBriefReelPropsSchema,
  REEL_HEIGHT_PX,
  REEL_SAFE_BOTTOM_PX,
  REEL_SAFE_TOP_PX,
  REEL_WIDTH_PX,
  SAMPLE_REEL_DURATION_FRAMES,
  buildWordCaptionWindows,
  computeReelActBoundaries,
  formatAnimatedHighlight,
  getActiveCaptionChunk,
  parseHighlightToken,
} from "./lib/reel-timing.js";
import {
  buildReelR2Key,
  isMotionStudioEnabled,
  processRenderMotionReelJob,
} from "./worker/render-reel-worker.js";

describe("@newspulse/motion-studio — NewsPulseBriefReel", () => {
  it("validates shared-contracts props for both clean and sponsored Reels", () => {
    const clean = NewsPulseBriefReelPropsSchema.parse(sampleBanglaReelProps);
    const sponsored = NewsPulseBriefReelPropsSchema.parse(sampleSponsoredBanglaReelProps);

    expect(clean.ad_payload.active).toBe(false);
    expect(sponsored.ad_payload.active).toBe(true);
    expect(clean.brand_tokens.typography.letter_spacing_bn_px).toBe(0);
    expect(REEL_WIDTH_PX).toBe(1080);
    expect(REEL_HEIGHT_PX).toBe(1920);
    expect(REEL_SAFE_TOP_PX).toBeGreaterThanOrEqual(250);
    expect(REEL_SAFE_BOTTOM_PX).toBeGreaterThanOrEqual(340);
  });

  it("computes deterministic 3-act boundaries for 20s and 10s Reels", () => {
    const full = computeReelActBoundaries(DEFAULT_REEL_DURATION_FRAMES);
    expect(full).toEqual({
      totalFrames: 600,
      hookStart: 0,
      hookEnd: 120,
      dataStart: 120,
      dataEnd: 480,
      outroStart: 480,
      outroEnd: 600,
    });

    const sample = computeReelActBoundaries(SAMPLE_REEL_DURATION_FRAMES);
    expect(sample.hookEnd).toBe(60);
    expect(sample.outroStart).toBe(240);
    expect(sample.outroEnd).toBe(300);
  });

  it("animates Bangla and English numeric highlight tokens accurately", () => {
    const en = parseHighlightToken("+50 bps");
    expect(formatAnimatedHighlight(en, 0)).toBe("+0 bps");
    expect(formatAnimatedHighlight(en, 0.5)).toBe("+25 bps");
    expect(formatAnimatedHighlight(en, 1)).toBe("+50 bps");

    const bn = parseHighlightToken("১০.৫% রেপো রেট");
    expect(formatAnimatedHighlight(bn, 1)).toBe("১০.৫% রেপো রেট");
    expect(formatAnimatedHighlight(bn, 0)).toBe("০.০% রেপো রেট");
  });

  it("builds deterministic word-by-word caption chunks across Act 2", () => {
    const windows = buildWordCaptionWindows("বাংলাদেশ ব্যাংক রেপো রেট বাড়াল আজ", 120, 480);
    expect(windows).toHaveLength(6);
    expect(windows[0]?.startFrame).toBe(120);
    const active = getActiveCaptionChunk(windows, 130, 5);
    expect(active.activeIndex).toBe(0);
    expect(active.words.map((w) => w.word)).toHaveLength(5);
  });

  it("stays feature-flagged OFF by default during Solo Beta and computes immutable R2 keys", async () => {
    delete process.env["ENABLE_MOTION_STUDIO"];
    expect(isMotionStudioEnabled()).toBe(false);

    const res = await processRenderMotionReelJob({
      org_id: "org-a",
      brand_slug: "business-pulse-bd",
      cluster_id: "cluster-99",
      rendered_at_utc: "2026-12-21T15:00:00Z",
      reel_props: sampleBanglaReelProps,
    });
    expect(res.status).toBe("DISABLED");

    const key = buildReelR2Key({
      orgId: "org-a",
      brandSlug: "business-pulse-bd",
      clusterId: "cluster-99",
      renderedAtUtc: "2026-12-21T15:00:00Z",
      contentHash: "abcdef1234567890fedcba",
    });
    expect(key).toBe(
      "renders/reels/org-a/business-pulse-bd/2026/12/cluster-99/abcdef1234567890.mp4",
    );
  });
});
