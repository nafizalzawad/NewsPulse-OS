import { z } from "zod";
import {
  AdDecisionResultSchema,
  BrandDesignTokensSchema,
  EditorialPayloadSchema,
  VisualAssetSchema,
} from "@newspulse/shared-contracts";

export const REEL_WIDTH_PX = 1080;
export const REEL_HEIGHT_PX = 1920;
export const REEL_FPS = 30;

/**
 * Non-negotiable Stories / Reels / Shorts UI dead zones (matches `story_vertical_9_16_v2`).
 */
export const REEL_SAFE_TOP_PX = 250;
export const REEL_SAFE_BOTTOM_PX = 340;
export const REEL_SAFE_HORIZONTAL_PX = 72;

export const DEFAULT_REEL_DURATION_SECONDS = 20;
export const DEFAULT_REEL_DURATION_FRAMES = DEFAULT_REEL_DURATION_SECONDS * REEL_FPS; // 600
export const SAMPLE_REEL_DURATION_SECONDS = 10;
export const SAMPLE_REEL_DURATION_FRAMES = SAMPLE_REEL_DURATION_SECONDS * REEL_FPS; // 300

export const NewsPulseBriefReelPropsSchema = z
  .object({
    brand_tokens: BrandDesignTokensSchema,
    editorial_payload: EditorialPayloadSchema,
    visual_asset: VisualAssetSchema.nullable(),
    ad_payload: AdDecisionResultSchema,
    brand_display_name: z.string().trim().min(1).max(80).default("Business Pulse BD"),
    sponsor_tagline: z.string().trim().max(120).optional(),
    duration_in_frames: z.number().int().min(150).max(900).default(DEFAULT_REEL_DURATION_FRAMES),
  })
  .strict();

export type NewsPulseBriefReelProps = z.infer<typeof NewsPulseBriefReelPropsSchema>;

export interface ReelActBoundaries {
  totalFrames: number;
  hookStart: number;
  hookEnd: number;
  dataStart: number;
  dataEnd: number;
  outroStart: number;
  outroEnd: number;
}

/**
 * Compute deterministic 3-act boundaries preserving the canonical 0-4s / 4-16s / 16-20s
 * ratio (20% Hook / 60% Data & Context / 20% Dynamic PR Outro) for any duration (10s-25s).
 */
export function computeReelActBoundaries(
  totalFrames = DEFAULT_REEL_DURATION_FRAMES,
): ReelActBoundaries {
  const hookEnd = Math.round(totalFrames * 0.2);
  const outroStart = Math.round(totalFrames * 0.8);
  return {
    totalFrames,
    hookStart: 0,
    hookEnd,
    dataStart: hookEnd,
    dataEnd: outroStart,
    outroStart,
    outroEnd: totalFrames,
  };
}

export interface ParsedHighlightToken {
  prefix: string;
  targetNumber: number | null;
  suffix: string;
  decimals: number;
  useBanglaDigits: boolean;
}

const BN_TO_ASCII_MAP: Readonly<Record<string, string>> = {
  "০": "0",
  "১": "1",
  "২": "2",
  "৩": "3",
  "৪": "4",
  "৫": "5",
  "৬": "6",
  "৭": "7",
  "৮": "8",
  "৯": "9",
};

const ASCII_TO_BN_DIGITS = ["০", "১", "২", "৩", "৪", "৫", "৬", "৭", "৮", "৯"] as const;

export function toAsciiDigits(text: string): string {
  return text.replace(/[০-৯]/g, (ch) => BN_TO_ASCII_MAP[ch] ?? ch);
}

export function toBanglaDigits(text: string): string {
  return text.replace(/[0-9]/g, (ch) => ASCII_TO_BN_DIGITS[Number(ch)] ?? ch);
}

/**
 * Parse a numeric anchor like `"+50 bps"`, `"১০% রেপো রেট"`, or `"৳১২২.৫০"` so Act 2
 * animates smoothly from 0 -> target while preserving exact script & units.
 */
export function parseHighlightToken(token: string): ParsedHighlightToken {
  const match = /^([^0-9০-৯]*)([0-9০-৯]+(?:[.,][0-9০-৯]+)?)(.*)$/u.exec(token.trim());
  if (!match) {
    return {
      prefix: "",
      targetNumber: null,
      suffix: token.trim(),
      decimals: 0,
      useBanglaDigits: false,
    };
  }
  const prefix = match[1] ?? "";
  const rawNum = match[2] ?? "";
  const suffix = match[3] ?? "";
  const useBanglaDigits = /[০-৯]/.test(rawNum);
  const ascii = toAsciiDigits(rawNum).replace(/,/g, "");
  const parsed = Number.parseFloat(ascii);
  if (!Number.isFinite(parsed)) {
    return {
      prefix: "",
      targetNumber: null,
      suffix: token.trim(),
      decimals: 0,
      useBanglaDigits: false,
    };
  }
  const dotIdx = ascii.indexOf(".");
  const decimals = dotIdx >= 0 ? ascii.length - dotIdx - 1 : 0;
  return { prefix, targetNumber: parsed, suffix, decimals, useBanglaDigits };
}

export function formatAnimatedHighlight(parsed: ParsedHighlightToken, progress: number): string {
  if (parsed.targetNumber === null) {
    return parsed.suffix;
  }
  const clamped = Math.min(1, Math.max(0, progress));
  const current = parsed.targetNumber * clamped;
  const formattedAscii = current.toFixed(parsed.decimals);
  const formatted = parsed.useBanglaDigits ? toBanglaDigits(formattedAscii) : formattedAscii;
  return `${parsed.prefix}${formatted}${parsed.suffix}`;
}

export interface WordCaptionWindow {
  word: string;
  startFrame: number;
  endFrame: number;
}

/**
 * Split Bangla/English narration caption text into deterministic word windows across Act 2.
 */
export function buildWordCaptionWindows(
  captionText: string,
  startFrame: number,
  endFrame: number,
): WordCaptionWindow[] {
  const words = captionText
    .trim()
    .split(/\s+/)
    .filter((w) => w.length > 0);
  if (words.length === 0 || endFrame <= startFrame) return [];
  const totalSpan = endFrame - startFrame;
  const framesPerWord = totalSpan / words.length;
  return words.map((word, index) => ({
    word,
    startFrame: Math.floor(startFrame + index * framesPerWord),
    endFrame: Math.floor(startFrame + (index + 1) * framesPerWord),
  }));
}

export function getActiveCaptionChunk(
  windows: readonly WordCaptionWindow[],
  currentFrame: number,
  chunkSize = 5,
): { words: readonly WordCaptionWindow[]; activeIndex: number } {
  const activeGlobalIndex = windows.findIndex(
    (w) => currentFrame >= w.startFrame && currentFrame < w.endFrame,
  );
  if (activeGlobalIndex < 0) {
    return { words: [], activeIndex: -1 };
  }
  const chunkStart = Math.floor(activeGlobalIndex / chunkSize) * chunkSize;
  const slice = windows.slice(chunkStart, chunkStart + chunkSize);
  return { words: slice, activeIndex: activeGlobalIndex - chunkStart };
}
