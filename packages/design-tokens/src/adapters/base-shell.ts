import type { AdDecisionResult, BrandDesignTokens } from "@newspulse/shared-contracts";
import { compileTokensToCssVariables, type PlatformSurfaceKey } from "../compiler.js";
import { getContrastRatio } from "../contrast.js";

export interface SafeZoneGuides {
  topPx?: number;
  bottomPx?: number;
  leftPx?: number;
  rightPx?: number;
}

export interface BaseShellOptions {
  tokens: BrandDesignTokens;
  platformSurfaceKey: PlatformSurfaceKey;
  localFontsCss: string;
  language: "BN" | "EN" | "BILINGUAL";
  bodyHtml: string;
  extraCss?: string;
  adDecision: AdDecisionResult;
  adSlotHeightPx?: number;
  adTrackHtml?: string;
  debugSafeZones?: boolean;
  safeZoneGuides?: SafeZoneGuides;
  title?: string;
}

/**
 * Escape untrusted/editorial strings before interpolating into HTML templates.
 */
export function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/**
 * Format an Asia/Dhaka BST ISO timestamp into a concise readable newsroom string.
 */
export function formatBstDisplayTimestamp(isoBst: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(isoBst);
  if (!match) return isoBst;
  const [, year, month, day, hour, minute] = match;
  return `${day}/${month}/${year} · ${hour}:${minute} BST`;
}

/** Crisp monochrome Lucide-style inline SVGs (zero emojis). */
export const LUCIDE_ICONS = {
  clock:
    '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>',
  source:
    '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 22h16a2 2 0 0 0 2-2V4a2 2 0 0 0-2-2H8a2 2 0 0 0-2 2v16a2 2 0 0 1-2 2Zm0 0a2 2 0 0 1-2-2v-9c0-1.1.9-2 2-2h2"/><path d="M18 14h-8"/><path d="M15 18h-5"/><path d="M10 6h8v4h-8V6Z"/></svg>',
  chevronRight:
    '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="9 18 15 12 9 6"/></svg>',
  arrowUpRight:
    '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="7" y1="17" x2="17" y2="7"/><polyline points="7 7 17 7 17 17"/></svg>',
} as const;

export function pickReadableInk(bgHex: string): string {
  const light = "#F8FAFC";
  const dark = "#0A0C10";
  return getContrastRatio(light, bgHex) >= getContrastRatio(dark, bgHex) ? light : dark;
}

/**
 * Shared dynamic PR Ad Track HTML with 1px architectural hairline top border,
 * harmonized surface tint, bilingual lockup label, and vector logo respecting
 * clearspace_px and max_logo_height_px.
 */
export function renderDefaultPrAdTrack(
  adDecision: Extract<AdDecisionResult, { active: true }>,
  language: "BN" | "EN" | "BILINGUAL",
): string {
  const inkColor = pickReadableInk(adDecision.surface_tint_hex);
  const labelMuted = inkColor === "#F8FAFC" ? "rgba(248,250,252,0.72)" : "rgba(10,12,16,0.70)";
  const bnSubLabel = language === "EN" ? "" : "পরিবেশনায়";
  const showDual = bnSubLabel && !adDecision.lockup_label.includes("পরিবেশ");
  return `
    <div class="pr-ad-inner" style="background:${escapeHtml(adDecision.surface_tint_hex)};color:${inkColor};padding:0 64px;border-top:1px solid ${inkColor === "#F8FAFC" ? "rgba(255,255,255,0.16)" : "rgba(10,12,16,0.14)"};">
      <div class="pr-ad-copy">
        <span class="pr-ad-accent-dot" style="background:${escapeHtml(adDecision.brand_accent_hex)};"></span>
        <span class="pr-ad-label" style="color:${labelMuted};">${escapeHtml(adDecision.lockup_label)}${showDual ? ` <span class="pr-ad-sep">·</span> <span data-lang="BN" class="bn-inline">${bnSubLabel}</span>` : ""}</span>
      </div>
      <div class="pr-ad-logo-box" style="padding:${adDecision.clearspace_px}px 0;">
        <img
          src="${escapeHtml(adDecision.resolved_logo_svg_url)}"
          alt="${escapeHtml(adDecision.lockup_label)}"
          style="max-height:${adDecision.max_logo_height_px}px;width:auto;display:block;object-fit:contain;"
        />
      </div>
    </div>
  `;
}

function renderSafeZoneOverlay(guides: SafeZoneGuides): string {
  const blocks: string[] = [];
  if (guides.topPx && guides.topPx > 0) {
    blocks.push(
      `<div class="debug-zone" style="top:0;left:0;right:0;height:${guides.topPx}px;"><span>SAFE TOP ${guides.topPx}px</span></div>`,
    );
  }
  if (guides.bottomPx && guides.bottomPx > 0) {
    blocks.push(
      `<div class="debug-zone" style="bottom:0;left:0;right:0;height:${guides.bottomPx}px;"><span>SAFE BOTTOM ${guides.bottomPx}px</span></div>`,
    );
  }
  if (guides.leftPx && guides.leftPx > 0) {
    blocks.push(
      `<div class="debug-zone" style="top:0;bottom:0;left:0;width:${guides.leftPx}px;"></div>`,
    );
  }
  if (guides.rightPx && guides.rightPx > 0) {
    blocks.push(
      `<div class="debug-zone" style="top:0;bottom:0;right:0;width:${guides.rightPx}px;"></div>`,
    );
  }
  return `<div class="debug-safe-zones" aria-hidden="true">${blocks.join("")}</div>`;
}

/**
 * Shared HTML5 document shell enforcing the declarative CSS Grid layout contract,
 * 2-3% SVG grain overlay, 5-stop exponential photo scrim, and Bangla letter-spacing lock.
 */
export function renderBaseCardDocument(options: BaseShellOptions): string {
  const { tokens, platformSurfaceKey, localFontsCss, language, adDecision } = options;
  const surface = tokens.platform_surface_map[platformSurfaceKey];
  const cssVars = compileTokensToCssVariables(tokens, platformSurfaceKey);
  const isAdActive = adDecision.active && options.adSlotHeightPx !== 0;
  const resolvedAdHeightPx = isAdActive
    ? (options.adSlotHeightPx ?? (adDecision.active ? adDecision.slot_height_px : 0))
    : 0;

  const htmlLang = language === "EN" ? "en" : "bn";
  const adTrackContent =
    isAdActive && adDecision.active
      ? (options.adTrackHtml ?? renderDefaultPrAdTrack(adDecision, language))
      : "";

  const debugHtml = options.debugSafeZones
    ? renderSafeZoneOverlay(
        options.safeZoneGuides ?? {
          topPx: surface.safe_top_px,
          bottomPx: surface.safe_bottom_px,
        },
      )
    : "";

  return `<!DOCTYPE html>
<html lang="${htmlLang}">
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(options.title ?? `${tokens.brand_slug} · ${platformSurfaceKey}`)}</title>
  <style>
    ${cssVars}
    ${localFontsCss}

    *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }
    html, body {
      width: ${surface.width_px}px;
      height: ${surface.height_px}px;
      overflow: hidden;
      background: #0A0C10;
      color: var(--ink-primary);
      -webkit-font-smoothing: antialiased;
      font-family: var(--font-en-display);
    }

    [data-lang="BN"], .bn-text, .bn-inline {
      letter-spacing: 0;
      font-kerning: normal;
      font-variant-ligatures: normal;
    }

    .tabular { font-variant-numeric: tabular-nums; }

    /* Declarative CSS Grid slot reflow shell */
    .card-shell {
      position: relative;
      display: grid;
      grid-template-rows: 1fr var(--ad-slot-h);
      width: ${surface.width_px}px;
      height: ${surface.height_px}px;
      overflow: hidden;
      background: var(--surface-bg);
    }
    .card-shell[data-ad-active="false"] {
      --ad-slot-h: 0px;
    }
    .card-shell[data-ad-active="true"] {
      --ad-slot-h: ${resolvedAdHeightPx}px;
    }
    .card-shell[data-ad-active="false"] .pr-ad-track {
      display: none;
    }

    .editorial-stage {
      position: relative;
      min-height: 0;
      width: 100%;
      height: 100%;
      overflow: hidden;
    }

    .pr-ad-track {
      position: relative;
      width: 100%;
      height: var(--ad-slot-h);
      z-index: 20;
      overflow: hidden;
    }
    .pr-ad-inner {
      width: 100%;
      height: 100%;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 24px;
    }
    .pr-ad-copy {
      display: flex;
      align-items: center;
      gap: 12px;
      min-width: 0;
    }
    .pr-ad-accent-dot {
      width: 8px;
      height: 8px;
      border-radius: 2px;
      flex-shrink: 0;
    }
    .pr-ad-label {
      font-family: var(--font-mono);
      font-size: 16px;
      font-weight: 700;
      letter-spacing: 0.1em;
      text-transform: uppercase;
      white-space: nowrap;
    }
    .pr-ad-sep { opacity: 0.45; margin: 0 4px; }
    .pr-ad-label .bn-inline {
      font-family: var(--font-bn-body);
      font-size: 19px;
      font-weight: 600;
      letter-spacing: 0;
      text-transform: none;
    }
    .pr-ad-logo-box {
      display: flex;
      align-items: center;
      justify-content: flex-end;
      flex-shrink: 0;
      height: 100%;
    }

    /* Offline 2-3% monochrome SVG film grain overlay */
    .grain-overlay {
      position: absolute;
      inset: 0;
      pointer-events: none;
      z-index: 15;
      background-image: var(--grain-data-uri);
      background-repeat: repeat;
      background-size: 160px 160px;
      mix-blend-mode: overlay;
    }

    /* 5-stop exponential editorial scrim */
    .photo-scrim-5stop {
      position: absolute;
      inset: 0;
      pointer-events: none;
      z-index: 2;
      background: linear-gradient(
        180deg,
        rgba(10, 12, 16, 0) 0%,
        rgba(10, 12, 16, 0.12) 32%,
        rgba(10, 12, 16, 0.42) 56%,
        rgba(10, 12, 16, 0.78) 78%,
        rgba(10, 12, 16, 0.94) 100%
      );
    }

    /* Optional safe-zone visual QA overlay */
    .debug-safe-zones {
      position: absolute;
      inset: 0;
      pointer-events: none;
      z-index: 50;
    }
    .debug-zone {
      position: absolute;
      background: rgba(220, 38, 38, 0.24);
      border: 1px dashed rgba(248, 113, 113, 0.95);
      display: flex;
      align-items: center;
      justify-content: center;
    }
    .debug-zone span {
      font-family: var(--font-mono);
      font-size: 14px;
      font-weight: 700;
      color: #FEE2E2;
      background: rgba(127, 29, 29, 0.85);
      padding: 4px 10px;
      border-radius: 3px;
      letter-spacing: 0.08em;
    }

    ${options.extraCss ?? ""}
  </style>
</head>
<body>
  <div class="card-shell" data-ad-active="${isAdActive ? "true" : "false"}" data-adapter="${escapeHtml(platformSurfaceKey)}">
    <main class="editorial-stage">
      ${options.bodyHtml}
      <div class="grain-overlay" aria-hidden="true"></div>
    </main>
    <aside class="pr-ad-track" aria-label="Sponsored lockup">
      ${adTrackContent}
    </aside>
    ${debugHtml}
  </div>
</body>
</html>`;
}
