import type {
  AdDecisionResult,
  BrandDesignTokens,
  EditorialPayload,
  VisualAsset,
} from "@newspulse/shared-contracts";
import { getContrastRatio, parseColorToRgb } from "../contrast.js";
import {
  LUCIDE_ICONS,
  escapeHtml,
  formatBstDisplayTimestamp,
  renderBaseCardDocument,
} from "./base-shell.js";

export type FbEditorialVariant = "BREAKING" | "EXPLAINER" | "MARKET_UPDATE";
export type FbSponsorLockupRole = "PRESENTED_BY" | "SUPPORTED_BY";

export interface FbAdapterInput {
  tokens: BrandDesignTokens;
  localFontsCss: string;
  brandWordmark: string;
  editorial: EditorialPayload;
  visualAsset: VisualAsset | null;
  adDecision: AdDecisionResult;
  variant?: FbEditorialVariant;
  sponsorLockupRole?: FbSponsorLockupRole;
  debugSafeZones?: boolean;
}

export const FB_FEED_AD_SLOT_HEIGHT_PX = 112;
export const FB_BREAKING_AD_SLOT_HEIGHT_PX = 112;
export const FB_BANGLA_MIN_FONT_PX = 44;
export const FB_FEED_BANGLA_MAX_FONT_PX = 66;
export const FB_BREAKING_BANGLA_MAX_FONT_PX = 60;

const FB_VARIANT_LABELS: Record<FbEditorialVariant, { en: string; bn: string }> = {
  BREAKING: { en: "BREAKING", bn: "ব্রেকিং" },
  EXPLAINER: { en: "EXPLAINER", bn: "বিশ্লেষণ" },
  MARKET_UPDATE: { en: "MARKET UPDATE", bn: "বাজার আপডেট" },
};

const FB_LOCKUP_BN: Record<FbSponsorLockupRole, string> = {
  PRESENTED_BY: "পরিবেশনায়",
  SUPPORTED_BY: "সহযোগিতায়",
};

const FB_LOCKUP_EN: Record<FbSponsorLockupRole, string> = {
  PRESENTED_BY: "PRESENTED BY",
  SUPPORTED_BY: "SUPPORTED BY",
};

function inferFbVariant(editorial: EditorialPayload): FbEditorialVariant {
  const probe = `${editorial.kicker} ${editorial.category}`.toLowerCase();
  if (probe.includes("breaking") || probe.includes("ব্রেকিং") || probe.includes("urgent")) {
    return "BREAKING";
  }
  if (probe.includes("market") || probe.includes("বাজার") || probe.includes("stock")) {
    return "MARKET_UPDATE";
  }
  return "EXPLAINER";
}

function buildBrandTintRgba(hexColor: string, alpha: number): string {
  const { r, g, b } = parseColorToRgb(hexColor);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function resolveRibbonStyle(
  variant: FbEditorialVariant,
  tokens: BrandDesignTokens,
): { bg: string; fg: string; border: string } {
  if (variant === "BREAKING") {
    const bg = tokens.brand_accent.breaking;
    const fg = getContrastRatio("#FFFFFF", bg) >= 4.5 ? "#FFFFFF" : "#0A0C10";
    return { bg, fg, border: "rgba(255, 255, 255, 0.24)" };
  }
  if (variant === "MARKET_UPDATE") {
    const bg = tokens.brand_accent.secondary;
    const fg =
      getContrastRatio("#0A0C10", bg) >= getContrastRatio("#FFFFFF", bg) ? "#0A0C10" : "#FFFFFF";
    return { bg, fg, border: "rgba(255, 255, 255, 0.22)" };
  }
  const bg = tokens.brand_accent.primary;
  const fg =
    getContrastRatio("#0A0C10", bg) >= getContrastRatio("#FFFFFF", bg) ? "#0A0C10" : "#FFFFFF";
  return { bg, fg, border: "rgba(255, 255, 255, 0.22)" };
}

/**
 * Custom 112px bottom sponsor strip engineered for bright daylight mobile readability:
 * subtle rgba(brandAccent, 0.12) tint over dark base, 1px hairline divider,
 * bilingual lockup (`পরিবেশনায়` / `সহযোগিতায়`), and dark-surface SVG logo.
 */
function renderFbPrAdTrack(
  adDecision: Extract<AdDecisionResult, { active: true }>,
  language: "BN" | "EN" | "BILINGUAL",
  lockupRole: FbSponsorLockupRole,
): string {
  const tintOverlay = buildBrandTintRgba(adDecision.brand_accent_hex, 0.12);
  const enLabel = FB_LOCKUP_EN[lockupRole];
  const bnLabel = FB_LOCKUP_BN[lockupRole];
  const labelHtml =
    language === "EN"
      ? `<span>${escapeHtml(enLabel)}</span>`
      : `<span data-lang="BN" class="bn-inline">${escapeHtml(bnLabel)}</span><span class="pr-ad-sep">·</span><span>${escapeHtml(enLabel)}</span>`;

  return `
    <div
      class="fb-ad-strip"
      data-sponsor-surface="dark"
      data-brand-tint="${escapeHtml(tintOverlay)}"
      style="background: linear-gradient(${tintOverlay}, ${tintOverlay}), #0A0C10; color: #F8FAFC; border-top: 1px solid rgba(255, 255, 255, 0.2);"
    >
      <div class="pr-ad-copy">
        <span class="fb-ad-rule" style="background:${escapeHtml(adDecision.brand_accent_hex)};"></span>
        <span class="fb-ad-lockup" style="color: rgba(248, 250, 252, 0.88);">${labelHtml}</span>
      </div>
      <div class="pr-ad-logo-box" style="padding:${adDecision.clearspace_px}px 0;">
        <img
          data-sponsor-variant="logo_on_dark_svg"
          src="${escapeHtml(adDecision.resolved_logo_svg_url)}"
          alt="${escapeHtml(adDecision.lockup_label)}"
          style="max-height:${adDecision.max_logo_height_px}px;width:auto;display:block;object-fit:contain;"
        />
      </div>
    </div>
  `;
}

function buildFbCss(isBreaking: boolean): string {
  const padX = isBreaking ? 52 : 56;
  const topBarTop = isBreaking ? 40 : 44;
  const copyBottomOff = isBreaking ? 44 : 52;
  const copyBottomOn = isBreaking ? 28 : 34;
  const photoHeight = isBreaking ? "64%" : "60%";
  const headlineBoundsH = isBreaking ? 288 : 332;
  const headlineMaxPx = isBreaking ? FB_BREAKING_BANGLA_MAX_FONT_PX : FB_FEED_BANGLA_MAX_FONT_PX;

  return `
  .fb-bg {
    position: absolute;
    inset: 0;
    z-index: 0;
    background: #070A0F;
  }
  .fb-photo-wrap {
    position: absolute;
    top: 0;
    left: 0;
    right: 0;
    height: ${photoHeight};
    overflow: hidden;
    z-index: 1;
  }
  .fb-photo {
    width: 100%;
    height: 100%;
    object-fit: cover;
    display: block;
    /* Crisp contrast tuned for budget Android LCDs in bright daylight */
    filter: contrast(1.06) saturate(1.02);
  }
  .fb-scrim-daylight {
    position: absolute;
    inset: 0;
    pointer-events: none;
    z-index: 2;
    background: linear-gradient(
      180deg,
      rgba(7, 10, 15, 0.00) 0%,
      rgba(7, 10, 15, 0.22) 30%,
      rgba(7, 10, 15, 0.56) 54%,
      rgba(7, 10, 15, 0.86) 76%,
      rgba(7, 10, 15, 0.98) 100%
    );
  }
  .fb-top-vignette {
    position: absolute;
    top: 0;
    left: 0;
    right: 0;
    height: 196px;
    z-index: 3;
    background: linear-gradient(180deg, rgba(7, 10, 15, 0.86) 0%, rgba(7, 10, 15, 0.38) 58%, rgba(7, 10, 15, 0) 100%);
  }
  .fb-top-ribbon {
    position: absolute;
    top: ${topBarTop}px;
    left: ${padX}px;
    right: ${padX}px;
    z-index: 10;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 18px;
  }
  .fb-ribbon-pill {
    display: inline-flex;
    align-items: center;
    gap: 10px;
    padding: 9px 18px;
    border-radius: 3px;
    font-family: var(--font-mono);
    font-size: 16px;
    font-weight: 800;
    letter-spacing: 0.1em;
    text-transform: uppercase;
    line-height: 1.1;
  }
  .fb-ribbon-dot {
    width: 9px;
    height: 9px;
    border-radius: 50%;
    background: currentColor;
    flex-shrink: 0;
  }
  .fb-ribbon-bn {
    font-family: var(--font-bn-body);
    font-size: 19px;
    font-weight: 700;
    letter-spacing: 0;
    text-transform: none;
  }
  .fb-brand-chip {
    display: inline-flex;
    align-items: center;
    gap: 10px;
    padding: 8px 14px;
    background: rgba(7, 10, 15, 0.82);
    border: 1px solid rgba(255, 255, 255, 0.24);
    border-radius: 3px;
  }
  .fb-brand-bar {
    width: 4px;
    height: 20px;
    background: var(--brand-accent);
  }
  .fb-brand-word {
    font-family: var(--font-en-display);
    font-size: 18px;
    font-weight: 800;
    letter-spacing: 0.02em;
    text-transform: uppercase;
    color: #FFFFFF;
  }
  .fb-breaking-stripe {
    position: absolute;
    top: 0;
    left: 0;
    right: 0;
    height: 8px;
    z-index: 12;
  }

  /* Pure typographic high-contrast fallback (when visualAsset is null) */
  .fb-typo-canvas {
    position: absolute;
    inset: 0;
    z-index: 1;
    background:
      linear-gradient(to right, rgba(255, 255, 255, 0.05) 1px, transparent 1px),
      linear-gradient(to bottom, rgba(255, 255, 255, 0.05) 1px, transparent 1px),
      linear-gradient(165deg, #0D131F 0%, #070A0F 72%);
    background-size: 84px 84px, 84px 84px, 100% 100%;
  }
  .fb-typo-stat {
    position: absolute;
    top: ${isBreaking ? 156 : 186}px;
    left: ${padX}px;
    right: ${padX}px;
    z-index: 5;
    padding-bottom: 24px;
    border-bottom: 1px solid rgba(255, 255, 255, 0.22);
  }
  .fb-typo-stat-val {
    font-family: var(--font-en-serif);
    font-size: ${isBreaking ? 92 : 112}px;
    font-weight: 700;
    line-height: 1.02;
    color: #FFFFFF;
    font-variant-numeric: tabular-nums;
  }
  .fb-typo-stat-val[data-lang="BN"] {
    font-family: var(--font-bn-display);
    font-size: ${isBreaking ? 80 : 96}px;
    line-height: 1.18;
    letter-spacing: 0;
  }

  /* Main editorial stack */
  .fb-copy-stack {
    position: absolute;
    left: ${padX}px;
    right: ${padX}px;
    bottom: ${copyBottomOff}px;
    z-index: 10;
    display: flex;
    flex-direction: column;
    gap: ${isBreaking ? 16 : 20}px;
  }
  .card-shell[data-ad-active="true"] .fb-copy-stack {
    bottom: ${copyBottomOn}px;
  }
  .fb-kicker-row {
    display: flex;
    align-items: center;
    gap: 14px;
  }
  .fb-highlight-chip {
    font-family: var(--font-mono);
    font-size: 20px;
    font-weight: 800;
    color: #FFFFFF;
    background: rgba(255, 255, 255, 0.14);
    border: 1px solid rgba(255, 255, 255, 0.3);
    padding: 6px 14px;
    border-radius: 3px;
    font-variant-numeric: tabular-nums;
  }
  .fb-highlight-chip[data-lang="BN"] {
    font-family: var(--font-bn-display);
    font-size: 22px;
    letter-spacing: 0;
  }
  .fb-kicker-text {
    font-family: var(--font-bn-body);
    font-size: 21px;
    font-weight: 700;
    color: #E2E8F0;
    letter-spacing: 0;
  }
  .fb-headline-wrap {
    display: flex;
    align-items: stretch;
    gap: 20px;
  }
  .fb-accent-rule {
    width: 6px;
    flex-shrink: 0;
  }
  .fb-headline-bounds {
    flex: 1;
    min-width: 0;
    height: ${headlineBoundsH}px;
    display: flex;
    align-items: flex-end;
  }
  .fb-headline {
    font-family: var(--font-bn-display);
    font-size: ${headlineMaxPx}px;
    font-weight: 800;
    line-height: 1.24;
    letter-spacing: 0;
    color: #FFFFFF;
    word-break: break-word;
    padding-bottom: 6px;
  }
  .fb-headline[data-lang="EN"] {
    font-family: var(--font-en-serif);
    line-height: 1.12;
    letter-spacing: -0.02em;
  }
  .fb-footer-rule {
    height: 1px;
    width: 100%;
    background: rgba(255, 255, 255, 0.28);
  }
  .fb-footer-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 18px;
    font-size: 19px;
    font-weight: 600;
    color: #F1F5F9;
  }
  .fb-source-label {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    font-family: var(--font-bn-body);
    white-space: nowrap;
  }
  .fb-source-label strong {
    color: #FFFFFF;
    font-weight: 700;
  }
  .fb-time-label {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    font-family: var(--font-mono);
    font-size: 16px;
    font-weight: 700;
    color: #E2E8F0;
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }

  /* 112px Facebook Dynamic PR Ad Track */
  .fb-ad-strip {
    width: 100%;
    height: 100%;
    padding: 0 ${padX}px;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 24px;
  }
  .fb-ad-rule {
    width: 4px;
    height: 28px;
    border-radius: 2px;
    flex-shrink: 0;
  }
  .fb-ad-lockup {
    font-family: var(--font-mono);
    font-size: 16px;
    font-weight: 700;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    white-space: nowrap;
  }
  .fb-ad-lockup .bn-inline {
    font-family: var(--font-bn-body);
    font-size: 20px;
    font-weight: 700;
    letter-spacing: 0;
    text-transform: none;
  }
`;
}

function renderFbCardHtml(
  input: FbAdapterInput,
  platformSurfaceKey: "fb_feed_4_5_v2" | "fb_breaking_1_1_v2",
): string {
  const { tokens, localFontsCss, brandWordmark, editorial, visualAsset, adDecision } = input;
  const isBreakingCard = platformSurfaceKey === "fb_breaking_1_1_v2";
  const variant: FbEditorialVariant =
    input.variant ?? (isBreakingCard ? "BREAKING" : inferFbVariant(editorial));
  const ribbonText = FB_VARIANT_LABELS[variant];
  const ribbonColors = resolveRibbonStyle(variant, tokens);
  const lockupRole: FbSponsorLockupRole = input.sponsorLockupRole ?? "PRESENTED_BY";
  const langAttr = editorial.language === "EN" ? "EN" : "BN";
  const bstFormatted = formatBstDisplayTimestamp(editorial.published_timestamp_bst);

  const headlineMaxPx = isBreakingCard
    ? FB_BREAKING_BANGLA_MAX_FONT_PX
    : FB_FEED_BANGLA_MAX_FONT_PX;
  const headlineBoundsH = isBreakingCard ? 288 : 332;
  const sourcePrefix = editorial.language === "EN" ? "Source:" : "সূত্র:";

  const photoLayer = visualAsset
    ? `
      <div class="fb-photo-wrap">
        <img
          class="fb-photo"
          src="${escapeHtml(visualAsset.asset_url)}"
          alt="${escapeHtml(visualAsset.alt_text)}"
          style="object-position:${(visualAsset.focal_point.x * 100).toFixed(1)}% ${(visualAsset.focal_point.y * 100).toFixed(1)}%;"
        />
      </div>
      <div class="fb-scrim-daylight"></div>
      <div class="fb-top-vignette"></div>
    `
    : `
      <div class="fb-typo-canvas"></div>
      <div class="fb-typo-stat">
        <div class="fb-typo-stat-val tabular" data-lang="${langAttr}">${escapeHtml(editorial.highlight_token)}</div>
      </div>
    `;

  const accentBarColor =
    variant === "BREAKING" ? tokens.brand_accent.breaking : tokens.brand_accent.primary;

  const bodyHtml = `
    <div class="fb-bg" data-mode="${visualAsset ? "photo" : "typographic"}" data-variant="${variant}"></div>
    ${variant === "BREAKING" ? `<div class="fb-breaking-stripe" style="background:${tokens.brand_accent.breaking};" aria-hidden="true"></div>` : ""}
    ${photoLayer}

    <header class="fb-top-ribbon">
      <div
        class="fb-ribbon-pill"
        data-ribbon-variant="${variant}"
        style="background:${ribbonColors.bg};color:${ribbonColors.fg};border:1px solid ${ribbonColors.border};"
      >
        <span class="fb-ribbon-dot" aria-hidden="true"></span>
        <span>${escapeHtml(ribbonText.en)}</span>
        ${editorial.language === "EN" ? "" : `<span>·</span><span class="fb-ribbon-bn" data-lang="BN">${escapeHtml(ribbonText.bn)}</span>`}
      </div>
      <div class="fb-brand-chip">
        <span class="fb-brand-bar" aria-hidden="true"></span>
        <span class="fb-brand-word">${escapeHtml(brandWordmark)}</span>
      </div>
    </header>

    <section class="fb-copy-stack">
      <div class="fb-kicker-row">
        ${visualAsset ? `<span class="fb-highlight-chip tabular" data-lang="${langAttr}">${escapeHtml(editorial.highlight_token)}</span>` : ""}
        <span class="fb-kicker-text" data-lang="${langAttr}">${escapeHtml(editorial.kicker)}</span>
      </div>
      <div class="fb-headline-wrap">
        <div class="fb-accent-rule" style="background:${accentBarColor};" aria-hidden="true"></div>
        <div class="fb-headline-bounds">
          <h1
            id="headline"
            class="fb-headline"
            data-fit-text="headline"
            data-lang="${langAttr}"
            data-max-font-px="${headlineMaxPx}"
            data-min-font-px="${FB_BANGLA_MIN_FONT_PX}"
            data-max-height-px="${headlineBoundsH}"
          >${escapeHtml(editorial.headline)}</h1>
        </div>
      </div>
      <div class="fb-footer-rule" aria-hidden="true"></div>
      <footer class="fb-footer-row">
        <span class="fb-source-label" data-lang="${langAttr}">
          ${LUCIDE_ICONS.source}
          <span>${sourcePrefix} <strong>${escapeHtml(editorial.source_credit)}</strong></span>
        </span>
        <span class="fb-time-label tabular">${LUCIDE_ICONS.clock}<span>${escapeHtml(bstFormatted)}</span></span>
      </footer>
    </section>
  `;

  const adTrackHtml = adDecision.active
    ? renderFbPrAdTrack(adDecision, editorial.language, lockupRole)
    : undefined;

  return renderBaseCardDocument({
    tokens,
    platformSurfaceKey,
    localFontsCss,
    language: editorial.language,
    bodyHtml,
    extraCss: buildFbCss(isBreakingCard),
    adDecision,
    adSlotHeightPx: adDecision.active
      ? isBreakingCard
        ? FB_BREAKING_AD_SLOT_HEIGHT_PX
        : FB_FEED_AD_SLOT_HEIGHT_PX
      : 0,
    ...(adTrackHtml !== undefined ? { adTrackHtml } : {}),
    ...(input.debugSafeZones !== undefined ? { debugSafeZones: input.debugSafeZones } : {}),
    safeZoneGuides: isBreakingCard
      ? { topPx: 40, bottomPx: 40, leftPx: 52, rightPx: 52 }
      : { topPx: 44, bottomPx: 48, leftPx: 56, rightPx: 56 },
    title: `${brandWordmark} · ${platformSurfaceKey}`,
  });
}

/**
 * Render `fb_feed_4_5_v2` (`1080x1350`) — daylight-legible high-velocity Bangladeshi
 * mobile newsfeed card with 44px Bangla minimum floor and 112px PR Ad Track.
 */
export function renderFbFeed4x5Html(input: FbAdapterInput): string {
  return renderFbCardHtml(input, "fb_feed_4_5_v2");
}

/**
 * Render `fb_breaking_1_1_v2` (`1080x1080`) — square high-contrast breaking alert card
 * with 44px Bangla minimum floor and 112px PR Ad Track.
 */
export function renderFbBreaking1x1Html(input: FbAdapterInput): string {
  return renderFbCardHtml(input, "fb_breaking_1_1_v2");
}
