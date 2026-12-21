import { getContrastRatio } from "@newspulse/design-tokens";

export interface SvgValidationResult {
  ok: boolean;
  rejectedSecurity: boolean;
  sanitizedSvg: string | null;
  viewBox: string | null;
  width: number | null;
  height: number | null;
  aspectRatio: number | null;
  darkSurfaceContrast: number | null;
  lightSurfaceContrast: number | null;
  wcagVerified: boolean;
  errors: string[];
}

const DARK_SURFACE_HEX = "#0B0E14";
const LIGHT_SURFACE_HEX = "#F7F6F2";
const MIN_WCAG_RATIO = 4.5;

const DANGEROUS_SVG_PATTERNS: ReadonlyArray<{ pattern: RegExp; reason: string }> = [
  { pattern: /<script\b/i, reason: "Rejected: <script> tag is strictly forbidden in SVGs." },
  { pattern: /<\/script>/i, reason: "Rejected: </script> tag is strictly forbidden in SVGs." },
  { pattern: /\bon[a-z]+\s*=/i, reason: "Rejected: inline event handler attribute detected." },
  { pattern: /javascript\s*:/i, reason: "Rejected: javascript: URI protocol detected." },
  { pattern: /vbscript\s*:/i, reason: "Rejected: vbscript: URI protocol detected." },
  { pattern: /data\s*:\s*text\/html/i, reason: "Rejected: data:text/html URI detected." },
  {
    pattern: /<!(?:DOCTYPE|ENTITY)\b/i,
    reason: "Rejected: XML DOCTYPE/ENTITY (XXE) declaration forbidden.",
  },
  { pattern: /<foreignObject\b/i, reason: "Rejected: <foreignObject> tag is forbidden in SVGs." },
  {
    pattern: /<(?:iframe|embed|object|feImage|animate|set)\b/i,
    reason: "Rejected: active/animation/embedded fetch element detected in SVG.",
  },
  {
    pattern: /(?:xlink:)?href\s*=\s*["']?\s*(?:https?:|ftp:|file:|\/\/)/i,
    reason: "Rejected: external/protocol-relative href SSRF reference detected.",
  },
  {
    pattern: /url\s*\(\s*["']?\s*(?:https?:|ftp:|file:|\/\/)/i,
    reason: "Rejected: external CSS url() SSRF reference detected.",
  },
  {
    pattern: /@import\b/i,
    reason: "Rejected: CSS @import directive is forbidden in SVGs.",
  },
];

const VIEWBOX_RE =
  /viewBox\s*=\s*["']\s*(-?\d+(?:\.\d+)?)\s+(-?\d+(?:\.\d+)?)\s+(\d+(?:\.\d+)?)\s+(\d+(?:\.\d+)?)\s*["']/i;

/**
 * Pure server-side SVG Security & Quality Validator:
 * 1. Hard-rejects `<script>`, inline event handlers (`onload=`), `javascript:`, `<foreignObject>`,
 *    and external `<image>/<use>` SSRF URLs.
 * 2. Requires valid `<svg>` root and positive `viewBox` with safe aspect ratio `[0.25, 10]`.
 * 3. Verifies WCAG AA `>= 4.5:1` lockup contrast on both dark (`#0B0E14`) and light (`#F7F6F2`) surfaces.
 */
export function validateAndSanitizeSvg(params: {
  svgContent: string;
  lockupOnDarkHex?: string;
  lockupOnLightHex?: string;
}): SvgValidationResult {
  const raw = params.svgContent.trim();
  const errors: string[] = [];
  let rejectedSecurity = false;

  if (!raw.toLowerCase().includes("<svg")) {
    return {
      ok: false,
      rejectedSecurity: false,
      sanitizedSvg: null,
      viewBox: null,
      width: null,
      height: null,
      aspectRatio: null,
      darkSurfaceContrast: null,
      lightSurfaceContrast: null,
      wcagVerified: false,
      errors: ["Invalid SVG: missing <svg> root element."],
    };
  }

  for (const rule of DANGEROUS_SVG_PATTERNS) {
    if (rule.pattern.test(raw)) {
      rejectedSecurity = true;
      errors.push(rule.reason);
    }
  }

  const vbMatch = VIEWBOX_RE.exec(raw);
  let viewBox: string | null = null;
  let width: number | null = null;
  let height: number | null = null;
  let aspectRatio: number | null = null;

  if (!vbMatch?.[3] || !vbMatch[4]) {
    errors.push("Missing or malformed viewBox attribute (expected 'minX minY width height').");
  } else {
    width = Number.parseFloat(vbMatch[3]);
    height = Number.parseFloat(vbMatch[4]);
    viewBox = `${vbMatch[1] ?? "0"} ${vbMatch[2] ?? "0"} ${width} ${height}`;
    if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
      errors.push("SVG viewBox width and height must be strictly positive.");
    } else {
      aspectRatio = Number((width / height).toFixed(3));
      if (aspectRatio < 0.25 || aspectRatio > 10) {
        errors.push(`SVG aspect ratio (${aspectRatio}) outside safe lockup bounds [0.25, 10].`);
      }
    }
  }

  const onDarkHex = params.lockupOnDarkHex ?? "#F4F4F5";
  const onLightHex = params.lockupOnLightHex ?? "#111318";
  let darkSurfaceContrast: number | null = null;
  let lightSurfaceContrast: number | null = null;
  let wcagVerified = false;

  try {
    darkSurfaceContrast = Number(getContrastRatio(onDarkHex, DARK_SURFACE_HEX).toFixed(2));
    lightSurfaceContrast = Number(getContrastRatio(onLightHex, LIGHT_SURFACE_HEX).toFixed(2));
    wcagVerified = darkSurfaceContrast >= MIN_WCAG_RATIO && lightSurfaceContrast >= MIN_WCAG_RATIO;
    if (!wcagVerified) {
      errors.push(
        `WCAG contrast below 4.5:1 (dark=${darkSurfaceContrast}:1, light=${lightSurfaceContrast}:1).`,
      );
    }
  } catch {
    errors.push("Invalid lockup hex color supplied for WCAG verification.");
  }

  // Strip XML comments & redundant metadata whitespace when clean.
  const sanitizedSvg = rejectedSecurity ? null : raw.replace(/<!--[\s\S]*?-->/g, "").trim();

  return {
    ok: errors.length === 0 && !rejectedSecurity && wcagVerified,
    rejectedSecurity,
    sanitizedSvg,
    viewBox,
    width,
    height,
    aspectRatio,
    darkSurfaceContrast,
    lightSurfaceContrast,
    wcagVerified,
    errors,
  };
}
