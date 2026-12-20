import type {
  AdCreativeKit,
  AdDecisionResult,
  BrandDesignTokens,
  EditorialPayload,
  VisualAsset,
} from "@newspulse/shared-contracts";
import { getContrastRatio, selectHarmonizedSponsorSvg } from "../contrast.js";
import {
  LUCIDE_ICONS,
  escapeHtml,
  formatBstDisplayTimestamp,
  renderBaseCardDocument,
} from "./base-shell.js";

export type LiSponsorPlacement = "HEADER_PILL" | "FOOTER_LOCKUP";

export interface LiResolvedSponsorLockup {
  variant: "logo_on_light_svg" | "logo_on_dark_svg" | "logo_mono_svg";
  logoUrl: string;
  surfaceMode: "light" | "dark";
  labelText: string;
  labelColor: string;
  labelContrastRatio: number;
  clearspacePx: number;
  maxLogoHeightPx: number;
  placement: LiSponsorPlacement;
}

export interface LiEditorialPaperInput {
  tokens: BrandDesignTokens;
  localFontsCss: string;
  brandWordmark: string;
  editionLabel?: string;
  editorial: EditorialPayload;
  visualAsset: VisualAsset | null;
  adDecision: AdDecisionResult;
  creativeKit?: AdCreativeKit;
  sponsorPlacement?: LiSponsorPlacement;
  debugSafeZones?: boolean;
  pageNumber?: number;
  totalPages?: number;
}

export interface LiPdfDeckSlide {
  slideNumber: number;
  totalSlides: number;
  kind: "BRIEFING_COVER" | "KEY_INSIGHT" | "EXECUTIVE_SUMMARY";
  html: string;
}

export const LI_PAPER_CANVAS_WIDTH_PX = 1200;
export const LI_PAPER_CANVAS_HEIGHT_PX = 1500;
export const LI_HEADER_PILL_HEIGHT_PX = 72;
export const LI_FOOTER_AD_SLOT_HEIGHT_PX = 92;
export const LI_LIGHT_PAPER_HEX = "#F7F6F2";
export const LI_HAIRLINE_LIGHT_HEX = "rgba(15, 23, 42, 0.14)";
export const LI_INK_PRIMARY_HEX = "#0F172A";
export const LI_INK_SECONDARY_HEX = "#334155";
export const LI_INK_MUTED_HEX = "#475569";
export const LI_HEADER_SPONSOR_LABEL = "MARKET BRIEF POWERED BY";

function resolvePaperAccentTextHex(brandAccentHex: string): string {
  if (getContrastRatio(brandAccentHex, LI_LIGHT_PAPER_HEX) >= 4.5) {
    return brandAccentHex;
  }
  return "#9A3412";
}

/**
 * Automatically selects the light-surface SVG variant (`logo_on_light_svg_url`) on LinkedIn's
 * warm ivory `#F7F6F2` paper canvas and enforces WCAG AA (>= 4.5:1) label contrast.
 */
export function resolveLinkedInSponsorLockup(
  creativeKit: AdCreativeKit | undefined,
  adDecision: AdDecisionResult,
  placement: LiSponsorPlacement = "HEADER_PILL",
): LiResolvedSponsorLockup | null {
  if (!adDecision.active) return null;

  if (creativeKit) {
    // Deliberately omit inventoryFormat="HEADER_PILL" so LinkedIn always selects
    // the full luminance-matched `logo_on_light_svg_url` for `#F7F6F2` ivory paper.
    const selected = selectHarmonizedSponsorSvg(LI_LIGHT_PAPER_HEX, {
      ...creativeKit,
      surface_tint_hex: LI_LIGHT_PAPER_HEX,
    });
    const labelColor = LI_INK_SECONDARY_HEX;
    const labelContrastRatio = Number(getContrastRatio(labelColor, LI_LIGHT_PAPER_HEX).toFixed(2));
    if (labelContrastRatio < 4.5) {
      throw new Error(
        `LinkedIn sponsor label fails WCAG AA (${labelContrastRatio}:1 < 4.5:1) on ${LI_LIGHT_PAPER_HEX}`,
      );
    }
    return {
      variant: selected.variant,
      logoUrl: selected.logoUrl,
      surfaceMode: selected.surfaceMode,
      labelText: placement === "HEADER_PILL" ? LI_HEADER_SPONSOR_LABEL : adDecision.lockup_label,
      labelColor,
      labelContrastRatio,
      clearspacePx: Math.max(8, creativeKit.clearspace_px),
      maxLogoHeightPx: Math.min(44, creativeKit.max_logo_height_px),
      placement,
    };
  }

  const labelContrastRatio = Number(
    getContrastRatio(LI_INK_SECONDARY_HEX, LI_LIGHT_PAPER_HEX).toFixed(2),
  );
  if (labelContrastRatio < 4.5) {
    throw new Error(
      `LinkedIn sponsor label fails WCAG AA (${labelContrastRatio}:1 < 4.5:1) on ${LI_LIGHT_PAPER_HEX}`,
    );
  }
  return {
    variant: "logo_on_light_svg",
    logoUrl: adDecision.resolved_logo_svg_url,
    surfaceMode: "light",
    labelText: placement === "HEADER_PILL" ? LI_HEADER_SPONSOR_LABEL : adDecision.lockup_label,
    labelColor: LI_INK_SECONDARY_HEX,
    labelContrastRatio,
    clearspacePx: Math.max(8, adDecision.clearspace_px),
    maxLogoHeightPx: Math.min(44, adDecision.max_logo_height_px),
    placement,
  };
}

function renderLiFooterAdTrack(lockup: LiResolvedSponsorLockup, accentHex: string): string {
  return `
    <div
      class="li-ad-footer"
      data-surface-mode="${lockup.surfaceMode}"
      data-surface-bg="${LI_LIGHT_PAPER_HEX}"
      data-wcag-ratio="${lockup.labelContrastRatio}"
    >
      <div class="li-ad-footer-left">
        <span class="li-ad-footer-dot" style="background:${escapeHtml(accentHex)};"></span>
        <span class="li-ad-footer-label" style="color:${lockup.labelColor};">${escapeHtml(lockup.labelText)}</span>
      </div>
      <div class="li-ad-footer-logo" style="padding:${Math.min(lockup.clearspacePx, 16)}px 0;">
        <img
          data-sponsor-variant="${lockup.variant}"
          data-surface-mode="${lockup.surfaceMode}"
          src="${escapeHtml(lockup.logoUrl)}"
          alt="${escapeHtml(lockup.labelText)}"
          style="max-height:${lockup.maxLogoHeightPx}px;width:auto;display:block;object-fit:contain;"
        />
      </div>
    </div>
  `;
}

function buildLiCss(accentTextHex: string): string {
  return `
  html, body {
    background: ${LI_LIGHT_PAPER_HEX};
    color: ${LI_INK_PRIMARY_HEX};
  }
  .card-shell {
    background: ${LI_LIGHT_PAPER_HEX};
  }
  /* Warm paper subtle grain — multiply prevents milky wash on light ivory */
  .grain-overlay {
    mix-blend-mode: multiply;
    opacity: 0.72;
  }
  .li-paper-grid {
    position: absolute;
    inset: 0;
    z-index: 0;
    background:
      linear-gradient(to right, rgba(15, 23, 42, 0.045) 1px, transparent 1px),
      linear-gradient(to bottom, rgba(15, 23, 42, 0.045) 1px, transparent 1px),
      ${LI_LIGHT_PAPER_HEX};
    background-size: 120px 120px, 120px 120px, 100% 100%;
  }
  .li-top-rule {
    position: absolute;
    top: 0;
    left: 0;
    right: 0;
    height: 6px;
    background: ${LI_INK_PRIMARY_HEX};
    z-index: 12;
  }
  .li-canvas-pad {
    position: relative;
    z-index: 5;
    height: 100%;
    padding: 56px 76px 48px 76px;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    gap: 28px;
  }
  .card-shell[data-ad-active="true"] .li-canvas-pad {
    padding-bottom: 34px;
    gap: 22px;
  }

  /* Header row + optional 72px HEADER_PILL sponsor slot */
  .li-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 24px;
    min-height: ${LI_HEADER_PILL_HEIGHT_PX}px;
    padding-bottom: 20px;
    border-bottom: 1px solid ${LI_HAIRLINE_LIGHT_HEX};
  }
  .li-brand-stack {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
  .li-brand-line {
    display: flex;
    align-items: center;
    gap: 12px;
  }
  .li-brand-bar {
    width: 10px;
    height: 22px;
    background: var(--brand-accent);
  }
  .li-brand-word {
    font-family: var(--font-en-display);
    font-size: 20px;
    font-weight: 800;
    letter-spacing: 0.04em;
    text-transform: uppercase;
    color: ${LI_INK_PRIMARY_HEX};
  }
  .li-edition-tag {
    font-family: var(--font-mono);
    font-size: 13px;
    font-weight: 600;
    letter-spacing: 0.14em;
    text-transform: uppercase;
    color: ${LI_INK_MUTED_HEX};
  }
  .li-header-pill {
    height: ${LI_HEADER_PILL_HEIGHT_PX}px;
    display: inline-flex;
    align-items: center;
    gap: 16px;
    padding: 0 20px;
    border: 1px solid ${LI_HAIRLINE_LIGHT_HEX};
    background: rgba(255, 255, 255, 0.72);
    border-radius: 3px;
    flex-shrink: 0;
  }
  .li-header-pill-label {
    font-family: var(--font-mono);
    font-size: 11px;
    font-weight: 700;
    letter-spacing: 0.12em;
    text-transform: uppercase;
    color: ${LI_INK_SECONDARY_HEX};
    white-space: nowrap;
  }
  .li-header-pill-sep {
    width: 1px;
    height: 28px;
    background: ${LI_HAIRLINE_LIGHT_HEX};
  }

  /* Main editorial paper flow */
  .li-body {
    flex: 1;
    min-height: 0;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    gap: 28px;
  }
  .li-lead-block {
    display: flex;
    flex-direction: column;
    gap: 20px;
  }
  .li-category-eyebrow {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 16px;
    font-family: var(--font-mono);
    font-size: 14px;
    font-weight: 700;
    letter-spacing: 0.14em;
    text-transform: uppercase;
    color: ${accentTextHex};
  }
  .li-headline-bounds {
    min-height: 150px;
    max-height: 230px;
    display: flex;
    align-items: flex-start;
  }
  .li-headline {
    font-family: var(--font-en-serif);
    font-size: 56px;
    font-weight: 600;
    line-height: 1.12;
    letter-spacing: -0.025em;
    color: ${LI_INK_PRIMARY_HEX};
    word-break: break-word;
  }
  .li-headline[data-lang="BN"] {
    font-family: var(--font-bn-display);
    font-size: 54px;
    font-weight: 700;
    line-height: 1.24;
    letter-spacing: 0;
    padding-bottom: 6px;
  }

  /* Stat callout + framed inset visual row */
  .li-insight-grid {
    display: grid;
    grid-template-columns: 1fr 1.15fr;
    gap: 32px;
    align-items: stretch;
    padding: 26px 0;
    border-top: 1px solid ${LI_HAIRLINE_LIGHT_HEX};
    border-bottom: 1px solid ${LI_HAIRLINE_LIGHT_HEX};
  }
  .li-insight-grid[data-has-photo="false"] {
    grid-template-columns: 1fr;
  }
  .li-stat-panel {
    display: flex;
    flex-direction: column;
    justify-content: center;
    gap: 12px;
  }
  .li-stat-label {
    font-family: var(--font-mono);
    font-size: 13px;
    font-weight: 700;
    letter-spacing: 0.14em;
    text-transform: uppercase;
    color: ${LI_INK_MUTED_HEX};
  }
  .li-stat-value {
    font-family: var(--font-en-serif);
    font-size: 84px;
    font-weight: 700;
    line-height: 0.98;
    letter-spacing: -0.03em;
    color: ${LI_INK_PRIMARY_HEX};
    font-variant-numeric: tabular-nums;
  }
  .li-stat-value[data-lang="BN"] {
    font-family: var(--font-bn-display);
    font-size: 72px;
    line-height: 1.16;
    letter-spacing: 0;
  }
  .li-stat-note {
    font-family: var(--font-en-display);
    font-size: 17px;
    line-height: 1.45;
    color: ${LI_INK_SECONDARY_HEX};
  }
  .li-stat-note[data-lang="BN"] {
    font-family: var(--font-bn-body);
    font-size: 20px;
    line-height: 1.3;
    letter-spacing: 0;
  }
  .li-photo-frame {
    border: 1px solid ${LI_HAIRLINE_LIGHT_HEX};
    padding: 8px;
    background: #FFFFFF;
    height: 310px;
    overflow: hidden;
  }
  .li-photo-img {
    width: 100%;
    height: 100%;
    object-fit: cover;
    display: block;
  }

  /* 2-bullet executive takeaway block */
  .li-takeaways {
    display: flex;
    flex-direction: column;
    gap: 16px;
  }
  .li-takeaways-head {
    font-family: var(--font-mono);
    font-size: 13px;
    font-weight: 700;
    letter-spacing: 0.14em;
    text-transform: uppercase;
    color: ${LI_INK_MUTED_HEX};
  }
  .li-bullet-list {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 28px;
  }
  .li-bullet-item {
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding-top: 14px;
    border-top: 2px solid ${LI_INK_PRIMARY_HEX};
  }
  .li-bullet-num {
    font-family: var(--font-mono);
    font-size: 14px;
    font-weight: 700;
    color: ${accentTextHex};
    font-variant-numeric: tabular-nums;
  }
  .li-bullet-copy {
    font-family: var(--font-en-display);
    font-size: 20px;
    font-weight: 500;
    line-height: 1.4;
    color: ${LI_INK_PRIMARY_HEX};
  }
  .li-bullet-copy[data-lang="BN"] {
    font-family: var(--font-bn-body);
    font-size: 22px;
    line-height: 1.3;
    letter-spacing: 0;
  }

  /* Bottom editorial metadata bar */
  .li-meta-footer {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 24px;
    padding-top: 18px;
    border-top: 1px solid ${LI_HAIRLINE_LIGHT_HEX};
    font-family: var(--font-mono);
    font-size: 14px;
    font-weight: 600;
    color: ${LI_INK_SECONDARY_HEX};
  }
  .li-meta-item {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    white-space: nowrap;
  }
  .li-page-chip {
    font-family: var(--font-mono);
    font-size: 13px;
    font-weight: 700;
    letter-spacing: 0.1em;
    color: ${LI_INK_PRIMARY_HEX};
    border: 1px solid ${LI_HAIRLINE_LIGHT_HEX};
    padding: 5px 12px;
    border-radius: 3px;
    font-variant-numeric: tabular-nums;
  }

  /* 92px LinkedIn minimalist footer sponsor track */
  .li-ad-footer {
    width: 100%;
    height: 100%;
    background: ${LI_LIGHT_PAPER_HEX};
    border-top: 1px solid ${LI_HAIRLINE_LIGHT_HEX};
    padding: 0 76px;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 24px;
  }
  .li-ad-footer-left {
    display: flex;
    align-items: center;
    gap: 12px;
  }
  .li-ad-footer-dot {
    width: 7px;
    height: 7px;
    border-radius: 2px;
    flex-shrink: 0;
  }
  .li-ad-footer-label {
    font-family: var(--font-mono);
    font-size: 13px;
    font-weight: 700;
    letter-spacing: 0.12em;
    text-transform: uppercase;
    white-space: nowrap;
  }
  .li-ad-footer-logo {
    display: flex;
    align-items: center;
    justify-content: flex-end;
    height: 100%;
  }

  /* Multi-page PDF Deck Insight Slide */
  .li-slide-panel {
    flex: 1;
    display: flex;
    flex-direction: column;
    justify-content: center;
    gap: 32px;
  }
  .li-slide-index {
    font-family: var(--font-en-serif);
    font-size: 108px;
    font-weight: 700;
    line-height: 0.92;
    color: ${accentTextHex};
    font-variant-numeric: tabular-nums;
  }
  .li-slide-title {
    font-family: var(--font-en-serif);
    font-size: 58px;
    font-weight: 600;
    line-height: 1.12;
    color: ${LI_INK_PRIMARY_HEX};
  }
  .li-slide-title[data-lang="BN"] {
    font-family: var(--font-bn-display);
    font-size: 54px;
    font-weight: 700;
    line-height: 1.24;
    letter-spacing: 0;
  }
  .li-slide-body {
    font-family: var(--font-en-display);
    font-size: 28px;
    line-height: 1.48;
    color: ${LI_INK_SECONDARY_HEX};
    max-width: 900px;
  }
  .li-slide-body[data-lang="BN"] {
    font-family: var(--font-bn-body);
    font-size: 30px;
    line-height: 1.32;
    letter-spacing: 0;
  }
`;
}

function renderLiHeader(
  brandWordmark: string,
  editionLabel: string,
  headerLockup: LiResolvedSponsorLockup | null,
): string {
  const pillHtml = headerLockup
    ? `
      <div
        class="li-header-pill"
        data-sponsor-placement="HEADER_PILL"
        data-surface-mode="${headerLockup.surfaceMode}"
        data-wcag-ratio="${headerLockup.labelContrastRatio}"
      >
        <span class="li-header-pill-label" style="color:${headerLockup.labelColor};">${escapeHtml(headerLockup.labelText)}</span>
        <span class="li-header-pill-sep" aria-hidden="true"></span>
        <img
          data-sponsor-variant="${headerLockup.variant}"
          data-surface-mode="${headerLockup.surfaceMode}"
          src="${escapeHtml(headerLockup.logoUrl)}"
          alt="${escapeHtml(headerLockup.labelText)}"
          style="max-height:${headerLockup.maxLogoHeightPx}px;width:auto;display:block;object-fit:contain;"
        />
      </div>
    `
    : "";

  return `
    <header class="li-header">
      <div class="li-brand-stack">
        <div class="li-brand-line">
          <span class="li-brand-bar" aria-hidden="true"></span>
          <span class="li-brand-word">${escapeHtml(brandWordmark)}</span>
        </div>
        <span class="li-edition-tag">${escapeHtml(editionLabel)}</span>
      </div>
      ${pillHtml}
    </header>
  `;
}

/**
 * Render `li_editorial_paper_4_5_v2` (`1200x1500`, 4:5 Portrait) — warm ivory editorial
 * briefing inspired by The Economist / FT / Morning Brew Executive with zero dark full-bleed
 * overlays, zero sensationalist badges, and automatic `logo_on_light_svg_url` switching.
 */
export function renderLiEditorialPaper4x5Html(input: LiEditorialPaperInput): string {
  const { tokens, localFontsCss, brandWordmark, editorial, visualAsset, adDecision } = input;
  const placement: LiSponsorPlacement =
    input.sponsorPlacement ??
    (adDecision.active && adDecision.inventory_format === "HEADER_STRIPE"
      ? "HEADER_PILL"
      : "FOOTER_LOCKUP");

  const lockup = resolveLinkedInSponsorLockup(input.creativeKit, adDecision, placement);
  const useFooterAdTrack = lockup !== null && placement === "FOOTER_LOCKUP";
  const headerLockup = lockup !== null && placement === "HEADER_PILL" ? lockup : null;

  const langAttr = editorial.language === "EN" ? "EN" : "BN";
  const bstFormatted = formatBstDisplayTimestamp(editorial.published_timestamp_bst);
  const editionLabel = input.editionLabel ?? "Executive Market Briefing";
  const accentTextHex = resolvePaperAccentTextHex(tokens.brand_accent.primary);
  const pageTag =
    input.pageNumber && input.totalPages
      ? `<span class="li-page-chip">${String(input.pageNumber).padStart(2, "0")} / ${String(input.totalPages).padStart(2, "0")}</span>`
      : "";

  const photoHtml = visualAsset
    ? `
      <div class="li-photo-frame">
        <img
          class="li-photo-img"
          src="${escapeHtml(visualAsset.asset_url)}"
          alt="${escapeHtml(visualAsset.alt_text)}"
          style="object-position:${(visualAsset.focal_point.x * 100).toFixed(1)}% ${(visualAsset.focal_point.y * 100).toFixed(1)}%;"
        />
      </div>
    `
    : "";

  const bullets = editorial.executive_bullets.slice(0, 2);

  const bodyHtml = `
    <div class="li-paper-grid" data-surface-bg="${LI_LIGHT_PAPER_HEX}"></div>
    <div class="li-top-rule" aria-hidden="true"></div>
    <div class="li-canvas-pad">
      ${renderLiHeader(brandWordmark, editionLabel, headerLockup)}

      <div class="li-body">
        <div class="li-lead-block">
          <div class="li-category-eyebrow">
            <span>${escapeHtml(editorial.category)} · ${escapeHtml(editorial.kicker)}</span>
            ${pageTag}
          </div>
          <div class="li-headline-bounds">
            <h1
              id="headline"
              class="li-headline"
              data-fit-text="headline"
              data-lang="${langAttr}"
              data-max-font-px="${langAttr === "BN" ? 54 : 56}"
              data-min-font-px="36"
              data-max-height-px="230"
            >${escapeHtml(editorial.headline)}</h1>
          </div>
        </div>

        <div class="li-insight-grid" data-has-photo="${visualAsset ? "true" : "false"}">
          <div class="li-stat-panel">
            <span class="li-stat-label">KEY METRIC</span>
            <div class="li-stat-value tabular" data-lang="${langAttr}">${escapeHtml(editorial.highlight_token)}</div>
            <p class="li-stat-note" data-lang="${langAttr}">${escapeHtml(editorial.executive_bullets[2] ?? editorial.caption_text)}</p>
          </div>
          ${photoHtml}
        </div>

        <section class="li-takeaways" aria-label="Executive takeaways">
          <span class="li-takeaways-head">EXECUTIVE TAKEAWAYS</span>
          <div class="li-bullet-list">
            ${bullets
              .map(
                (item, idx) => `
              <div class="li-bullet-item">
                <span class="li-bullet-num">0${idx + 1}</span>
                <p class="li-bullet-copy" data-lang="${langAttr}">${escapeHtml(item)}</p>
              </div>`,
              )
              .join("")}
          </div>
        </section>
      </div>

      <footer class="li-meta-footer">
        <span class="li-meta-item">${LUCIDE_ICONS.source}<span>Source: ${escapeHtml(editorial.source_credit)}</span></span>
        <span class="li-meta-item tabular">${LUCIDE_ICONS.clock}<span>${escapeHtml(bstFormatted)}</span></span>
      </footer>
    </div>
  `;

  // Only engage the bottom CSS Grid ad slot when footer lockup is selected;
  // HEADER_PILL keeps bottom --ad-slot-h at 0px so whitespace stays balanced.
  const shellAdDecision: AdDecisionResult = useFooterAdTrack
    ? adDecision
    : { active: false, reason: "NO_ELIGIBLE_FLIGHT" };

  return renderBaseCardDocument({
    tokens,
    platformSurfaceKey: "li_editorial_paper_4_5_v2",
    localFontsCss,
    language: editorial.language,
    bodyHtml,
    extraCss: buildLiCss(accentTextHex),
    adDecision: shellAdDecision,
    adSlotHeightPx: useFooterAdTrack ? LI_FOOTER_AD_SLOT_HEIGHT_PX : 0,
    ...(useFooterAdTrack && lockup
      ? { adTrackHtml: renderLiFooterAdTrack(lockup, tokens.brand_accent.primary) }
      : {}),
    ...(input.debugSafeZones !== undefined ? { debugSafeZones: input.debugSafeZones } : {}),
    safeZoneGuides: { topPx: 56, bottomPx: 48, leftPx: 76, rightPx: 76 },
    title: `${brandWordmark} · li_editorial_paper_4_5_v2`,
  });
}

/**
 * Multi-page LinkedIn PDF Slide Deck builder (`1200x1500` each):
 * - Slide 1: Editorial Briefing Cover
 * - Slides 2..(N-1): Clean architectural insight slides (from `carousel_slides` or bullets)
 * - Final Slide: Executive Summary & Source Attribution
 */
export function renderLiPdfDeckSlides(input: LiEditorialPaperInput): LiPdfDeckSlide[] {
  const { tokens, localFontsCss, brandWordmark, editorial, adDecision } = input;
  const placement: LiSponsorPlacement = input.sponsorPlacement ?? "HEADER_PILL";
  const lockup = resolveLinkedInSponsorLockup(input.creativeKit, adDecision, placement);
  const useFooterAdTrack = lockup !== null && placement === "FOOTER_LOCKUP";
  const headerLockup = lockup !== null && placement === "HEADER_PILL" ? lockup : null;
  const langAttr = editorial.language === "EN" ? "EN" : "BN";
  const accentTextHex = resolvePaperAccentTextHex(tokens.brand_accent.primary);
  const editionLabel = input.editionLabel ?? "Executive PDF Briefing";
  const bstFormatted = formatBstDisplayTimestamp(editorial.published_timestamp_bst);

  const rawPoints =
    editorial.carousel_slides && editorial.carousel_slides.length > 0
      ? editorial.carousel_slides.map((s) => ({ title: s.title, body: s.body }))
      : editorial.executive_bullets.map((b, i) => ({
          title: `Key Takeaway 0${i + 1}`,
          body: b,
        }));

  const totalSlides = rawPoints.length + 2;
  const slides: LiPdfDeckSlide[] = [];

  // Slide 1 — Briefing Cover
  slides.push({
    slideNumber: 1,
    totalSlides,
    kind: "BRIEFING_COVER",
    html: renderLiEditorialPaper4x5Html({
      ...input,
      pageNumber: 1,
      totalPages: totalSlides,
    }),
  });

  const shellAdDecision: AdDecisionResult = useFooterAdTrack
    ? adDecision
    : { active: false, reason: "NO_ELIGIBLE_FLIGHT" };

  // Middle slides — Structured Insight Cards
  rawPoints.forEach((point, idx) => {
    const slideNumber = idx + 2;
    const bodyHtml = `
      <div class="li-paper-grid" data-surface-bg="${LI_LIGHT_PAPER_HEX}"></div>
      <div class="li-top-rule" aria-hidden="true"></div>
      <div class="li-canvas-pad">
        ${renderLiHeader(brandWordmark, editionLabel, headerLockup)}
        <div class="li-slide-panel">
          <div class="li-category-eyebrow">
            <span>${escapeHtml(editorial.category)} · ANALYSIS</span>
            <span class="li-page-chip">${String(slideNumber).padStart(2, "0")} / ${String(totalSlides).padStart(2, "0")}</span>
          </div>
          <div class="li-slide-index tabular">0${slideNumber}</div>
          <h2 class="li-slide-title" data-lang="${langAttr}">${escapeHtml(point.title)}</h2>
          <div style="height:1px;width:100%;background:${LI_HAIRLINE_LIGHT_HEX};"></div>
          <p class="li-slide-body" data-lang="${langAttr}">${escapeHtml(point.body)}</p>
        </div>
        <footer class="li-meta-footer">
          <span class="li-meta-item">${LUCIDE_ICONS.source}<span>Source: ${escapeHtml(editorial.source_credit)}</span></span>
          <span class="li-meta-item tabular">Swipe for next insight ${LUCIDE_ICONS.chevronRight}</span>
        </footer>
      </div>
    `;

    slides.push({
      slideNumber,
      totalSlides,
      kind: "KEY_INSIGHT",
      html: renderBaseCardDocument({
        tokens,
        platformSurfaceKey: "li_editorial_paper_4_5_v2",
        localFontsCss,
        language: editorial.language,
        bodyHtml,
        extraCss: buildLiCss(accentTextHex),
        adDecision: shellAdDecision,
        adSlotHeightPx: useFooterAdTrack ? LI_FOOTER_AD_SLOT_HEIGHT_PX : 0,
        ...(useFooterAdTrack && lockup
          ? { adTrackHtml: renderLiFooterAdTrack(lockup, tokens.brand_accent.primary) }
          : {}),
        title: `${brandWordmark} · li_pdf_slide_${slideNumber}`,
      }),
    });
  });

  // Final Slide — Executive Summary & Attribution
  const lastBodyHtml = `
    <div class="li-paper-grid" data-surface-bg="${LI_LIGHT_PAPER_HEX}"></div>
    <div class="li-top-rule" aria-hidden="true"></div>
    <div class="li-canvas-pad">
      ${renderLiHeader(brandWordmark, editionLabel, headerLockup)}
      <div class="li-slide-panel">
        <div class="li-category-eyebrow">
          <span>SUMMARY &amp; CITATION</span>
          <span class="li-page-chip">${String(totalSlides).padStart(2, "0")} / ${String(totalSlides).padStart(2, "0")}</span>
        </div>
        <h2 class="li-slide-title" data-lang="${langAttr}">${escapeHtml(editorial.highlight_token)}</h2>
        <div style="height:1px;width:100%;background:${LI_HAIRLINE_LIGHT_HEX};"></div>
        <p class="li-slide-body" data-lang="${langAttr}">${escapeHtml(editorial.caption_text)}</p>
        <div class="li-bullet-list">
          ${editorial.executive_bullets
            .slice(0, 2)
            .map(
              (b, i) => `
            <div class="li-bullet-item">
              <span class="li-bullet-num">0${i + 1}</span>
              <p class="li-bullet-copy" data-lang="${langAttr}">${escapeHtml(b)}</p>
            </div>`,
            )
            .join("")}
        </div>
      </div>
      <footer class="li-meta-footer">
        <span class="li-meta-item">${LUCIDE_ICONS.source}<span>Source: ${escapeHtml(editorial.source_credit)}</span></span>
        <span class="li-meta-item tabular">${LUCIDE_ICONS.clock}<span>${escapeHtml(bstFormatted)}</span></span>
      </footer>
    </div>
  `;

  slides.push({
    slideNumber: totalSlides,
    totalSlides,
    kind: "EXECUTIVE_SUMMARY",
    html: renderBaseCardDocument({
      tokens,
      platformSurfaceKey: "li_editorial_paper_4_5_v2",
      localFontsCss,
      language: editorial.language,
      bodyHtml: lastBodyHtml,
      extraCss: buildLiCss(accentTextHex),
      adDecision: shellAdDecision,
      adSlotHeightPx: useFooterAdTrack ? LI_FOOTER_AD_SLOT_HEIGHT_PX : 0,
      ...(useFooterAdTrack && lockup
        ? { adTrackHtml: renderLiFooterAdTrack(lockup, tokens.brand_accent.primary) }
        : {}),
      title: `${brandWordmark} · li_pdf_summary`,
    }),
  });

  return slides;
}
