import type {
  AdDecisionResult,
  BrandDesignTokens,
  EditorialPayload,
  VisualAsset,
} from "@newspulse/shared-contracts";
import { getContrastRatio } from "../contrast.js";
import {
  LUCIDE_ICONS,
  escapeHtml,
  formatBstDisplayTimestamp,
  pickReadableInk,
  renderBaseCardDocument,
} from "./base-shell.js";

export interface XSplitPaneInput {
  tokens: BrandDesignTokens;
  localFontsCss: string;
  brandWordmark: string;
  editorial: EditorialPayload;
  visualAsset: VisualAsset | null;
  adDecision: AdDecisionResult;
  debugSafeZones?: boolean;
}

export const X_SPLIT_CANVAS_WIDTH_PX = 1600;
export const X_SPLIT_CANVAS_HEIGHT_PX = 900;
export const X_SPLIT_LEFT_PANE_WIDTH_PX = 960;
export const X_SPLIT_RIGHT_PANE_WIDTH_PX = 640;
export const X_SPLIT_AD_SLOT_HEIGHT_PX = 84;

function renderXLeftSponsorFooter(
  adDecision: Extract<AdDecisionResult, { active: true }>,
  language: "BN" | "EN" | "BILINGUAL",
): string {
  const ink = pickReadableInk(adDecision.surface_tint_hex);
  const labelColor = ink === "#F8FAFC" ? "rgba(248, 250, 252, 0.78)" : "rgba(10, 12, 16, 0.74)";
  const bnSub = language === "EN" ? "" : "পরিবেশনায়";
  const showDual = bnSub && !adDecision.lockup_label.includes("পরিবেশ");
  const borderColor = ink === "#F8FAFC" ? "rgba(255, 255, 255, 0.16)" : "rgba(10, 12, 16, 0.14)";
  const safeMaxLogoH = Math.min(40, adDecision.max_logo_height_px);
  const safePad = Math.min(14, adDecision.clearspace_px);

  return `
    <aside
      class="x-left-ad-track"
      data-ad-track="x-left"
      aria-label="Sponsored lockup"
      style="background:${escapeHtml(adDecision.surface_tint_hex)};color:${ink};border-top:1px solid ${borderColor};"
    >
      <div class="x-ad-copy">
        <span class="x-ad-dot" style="background:${escapeHtml(adDecision.brand_accent_hex)};"></span>
        <span class="x-ad-label" style="color:${labelColor};">
          ${escapeHtml(adDecision.lockup_label)}${showDual ? ` <span class="pr-ad-sep">·</span> <span data-lang="BN" class="bn-inline">${bnSub}</span>` : ""}
        </span>
      </div>
      <div class="x-ad-logo" style="padding:${safePad}px 0;">
        <img
          data-sponsor-variant="logo_on_dark_svg"
          src="${escapeHtml(adDecision.resolved_logo_svg_url)}"
          alt="${escapeHtml(adDecision.lockup_label)}"
          style="max-height:${safeMaxLogoH}px;width:auto;display:block;object-fit:contain;"
        />
      </div>
    </aside>
  `;
}

function buildXSplitCss(tokens: BrandDesignTokens, adActive: boolean): string {
  const isDarkBg = getContrastRatio("#F8FAFC", tokens.surfaces.canvas_bg) >= 4.5;
  const panelBg = isDarkBg ? "#0B0F17" : tokens.surfaces.canvas_bg;
  const inkPrimary = isDarkBg ? "#F8FAFC" : "#0F172A";
  const inkMuted = isDarkBg ? "rgba(248, 250, 252, 0.76)" : "rgba(15, 23, 42, 0.72)";
  const hairline = isDarkBg ? "rgba(255, 255, 255, 0.16)" : "rgba(15, 23, 42, 0.16)";
  const statBg = isDarkBg ? "rgba(255, 255, 255, 0.06)" : "rgba(15, 23, 42, 0.05)";
  const statBorder = isDarkBg ? "rgba(255, 255, 255, 0.18)" : "rgba(15, 23, 42, 0.16)";

  return `
  /* Keep outer base-shell bottom track collapsed so sponsor stays ONLY inside left 960px panel */
  .card-shell[data-ad-active="true"] {
    --ad-slot-h: 0px;
  }
  .card-shell .pr-ad-track {
    display: none;
  }

  .x-split-shell {
    position: relative;
    width: ${X_SPLIT_CANVAS_WIDTH_PX}px;
    height: ${X_SPLIT_CANVAS_HEIGHT_PX}px;
    display: grid;
    grid-template-columns: ${X_SPLIT_LEFT_PANE_WIDTH_PX}px ${X_SPLIT_RIGHT_PANE_WIDTH_PX}px;
    overflow: hidden;
    background: ${panelBg};
  }

  /* Left 60% (960px) editorial column with internal CSS Grid reflow for 84px ad track */
  .x-left-pane {
    --x-ad-slot-h: ${adActive ? `${X_SPLIT_AD_SLOT_HEIGHT_PX}px` : "0px"};
    position: relative;
    width: ${X_SPLIT_LEFT_PANE_WIDTH_PX}px;
    height: ${X_SPLIT_CANVAS_HEIGHT_PX}px;
    display: grid;
    grid-template-rows: 1fr var(--x-ad-slot-h);
    overflow: hidden;
    background: ${panelBg};
    border-right: 1px solid ${hairline};
    z-index: 4;
  }

  .x-left-editorial {
    position: relative;
    min-height: 0;
    padding: 52px 64px 40px 64px;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    gap: 24px;
    overflow: hidden;
  }
  .x-split-shell[data-ad-active="true"] .x-left-editorial {
    padding: 44px 64px 30px 64px;
    gap: 18px;
  }

  .x-top-bar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 16px;
    padding-bottom: 18px;
    border-bottom: 1px solid ${hairline};
  }
  .x-brand-mark {
    display: flex;
    align-items: center;
    gap: 12px;
  }
  .x-brand-square {
    width: 10px;
    height: 24px;
    background: var(--brand-accent);
  }
  .x-brand-text {
    font-family: var(--font-en-display);
    font-size: 20px;
    font-weight: 800;
    letter-spacing: 0.02em;
    text-transform: uppercase;
    color: ${inkPrimary};
  }
  .x-kicker-pill {
    font-family: var(--font-bn-body);
    font-size: 16px;
    font-weight: 700;
    padding: 6px 14px;
    border-radius: 3px;
    background: var(--kicker-bg);
    color: var(--kicker-text);
    line-height: 1.1;
  }

  .x-main-copy {
    flex: 1;
    min-height: 0;
    display: flex;
    flex-direction: column;
    justify-content: center;
    gap: 26px;
  }
  .x-split-shell[data-ad-active="true"] .x-main-copy {
    gap: 20px;
  }

  .x-stat-row {
    display: inline-flex;
    align-items: center;
    gap: 14px;
    align-self: flex-start;
  }
  .x-stat-pill {
    font-family: var(--font-mono);
    font-size: 24px;
    font-weight: 700;
    color: ${inkPrimary};
    background: ${statBg};
    border: 1px solid ${statBorder};
    padding: 8px 18px;
    border-radius: 3px;
    font-variant-numeric: tabular-nums;
  }
  .x-stat-pill[data-lang="BN"] {
    font-family: var(--font-bn-display);
    font-size: 26px;
    letter-spacing: 0;
  }
  .x-category-tag {
    font-family: var(--font-mono);
    font-size: 13px;
    font-weight: 700;
    letter-spacing: 0.14em;
    text-transform: uppercase;
    color: ${inkMuted};
  }

  .x-headline-wrap {
    display: flex;
    align-items: stretch;
    gap: 22px;
  }
  .x-accent-bar {
    width: 5px;
    flex-shrink: 0;
    background: var(--brand-accent);
  }
  .x-headline-bounds {
    flex: 1;
    min-width: 0;
    max-height: 264px;
    display: flex;
    align-items: center;
  }
  .x-headline {
    font-family: var(--font-bn-display);
    font-size: 54px;
    font-weight: 700;
    line-height: 1.24;
    letter-spacing: 0;
    color: ${inkPrimary};
    word-break: break-word;
    padding-bottom: 6px;
  }
  .x-headline[data-lang="EN"] {
    font-family: var(--font-en-serif);
    font-size: 56px;
    line-height: 1.12;
    letter-spacing: -0.02em;
  }

  .x-meta-footer {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 20px;
    padding-top: 16px;
    border-top: 1px solid ${hairline};
    font-family: var(--font-mono);
    font-size: 15px;
    font-weight: 600;
    color: ${inkMuted};
  }
  .x-meta-item {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    white-space: nowrap;
  }

  /* 84px sponsor track confined strictly inside left 60% column */
  .x-left-ad-track {
    width: 100%;
    height: var(--x-ad-slot-h);
    padding: 0 64px;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 20px;
    overflow: hidden;
  }
  .x-ad-copy {
    display: flex;
    align-items: center;
    gap: 10px;
    min-width: 0;
  }
  .x-ad-dot {
    width: 8px;
    height: 8px;
    border-radius: 2px;
    flex-shrink: 0;
  }
  .x-ad-label {
    font-family: var(--font-mono);
    font-size: 14px;
    font-weight: 700;
    letter-spacing: 0.1em;
    text-transform: uppercase;
    white-space: nowrap;
  }
  .x-ad-label .bn-inline {
    font-family: var(--font-bn-body);
    font-size: 17px;
    font-weight: 600;
    letter-spacing: 0;
    text-transform: none;
  }
  .x-ad-logo {
    display: flex;
    align-items: center;
    justify-content: flex-end;
    height: 100%;
    flex-shrink: 0;
  }

  /* Right 40% (640px) crisp full-bleed photograph — zero text overlays */
  .x-right-photo-pane {
    position: relative;
    width: ${X_SPLIT_RIGHT_PANE_WIDTH_PX}px;
    height: ${X_SPLIT_CANVAS_HEIGHT_PX}px;
    overflow: hidden;
    background: #111827;
    z-index: 2;
  }
  .x-right-photo {
    width: 100%;
    height: 100%;
    object-fit: cover;
    display: block;
    filter: contrast(1.03) saturate(0.98);
  }
  .x-right-fallback {
    width: 100%;
    height: 100%;
    background:
      linear-gradient(to right, rgba(255, 255, 255, 0.05) 1px, transparent 1px),
      linear-gradient(to bottom, rgba(255, 255, 255, 0.05) 1px, transparent 1px),
      linear-gradient(155deg, #1E293B 0%, #0B0F17 100%);
    background-size: 64px 64px, 64px 64px, 100% 100%;
  }
`;
}

/**
 * Render `x_split_pane_16_9_v2` (`1600x900`, 16:9 Landscape) — asymmetric 60/40 editorial
 * split-pane where ALL text and the optional 84px PR sponsor footer stay strictly inside
 * the left 960px column so X timeline crops never slice copy.
 */
export function renderXSplitPane16x9Html(input: XSplitPaneInput): string {
  const { tokens, localFontsCss, brandWordmark, editorial, visualAsset, adDecision } = input;
  const langAttr = editorial.language === "EN" ? "EN" : "BN";
  const bstFormatted = formatBstDisplayTimestamp(editorial.published_timestamp_bst);

  const rightPaneContent = visualAsset
    ? `<img
        class="x-right-photo"
        src="${escapeHtml(visualAsset.asset_url)}"
        alt="${escapeHtml(visualAsset.alt_text)}"
        style="object-position:${(visualAsset.focal_point.x * 100).toFixed(1)}% ${(visualAsset.focal_point.y * 100).toFixed(1)}%;"
      />`
    : `<div class="x-right-fallback" aria-hidden="true"></div>`;

  const bodyHtml = `
    <div class="x-split-shell" data-ad-active="${adDecision.active ? "true" : "false"}">
      <section class="x-left-pane" data-x-pane="editorial-left">
        <div class="x-left-editorial">
          <header class="x-top-bar" data-x-text="true">
            <div class="x-brand-mark">
              <span class="x-brand-square" aria-hidden="true"></span>
              <span class="x-brand-text">${escapeHtml(brandWordmark)}</span>
            </div>
            <span class="x-kicker-pill" data-lang="${langAttr}">${escapeHtml(editorial.kicker)}</span>
          </header>

          <div class="x-main-copy">
            <div class="x-stat-row" data-x-text="true">
              <span class="x-stat-pill tabular" data-lang="${langAttr}">${escapeHtml(editorial.highlight_token)}</span>
              <span class="x-category-tag">${escapeHtml(editorial.category)}</span>
            </div>
            <div class="x-headline-wrap" data-x-text="true">
              <div class="x-accent-bar" aria-hidden="true"></div>
              <div class="x-headline-bounds">
                <h1
                  id="headline"
                  class="x-headline"
                  data-fit-text="headline"
                  data-lang="${langAttr}"
                  data-max-font-px="${langAttr === "BN" ? 54 : 56}"
                  data-min-font-px="36"
                  data-max-height-px="264"
                >${escapeHtml(editorial.headline)}</h1>
              </div>
            </div>
          </div>

          <footer class="x-meta-footer" data-x-text="true">
            <span class="x-meta-item">${LUCIDE_ICONS.source}<span>${escapeHtml(editorial.source_credit)}</span></span>
            <span class="x-meta-item tabular">${LUCIDE_ICONS.clock}<span>${escapeHtml(bstFormatted)}</span></span>
          </footer>
        </div>
        ${adDecision.active ? renderXLeftSponsorFooter(adDecision, editorial.language) : ""}
      </section>

      <div class="x-right-photo-pane" data-x-pane="photo-right">
        ${rightPaneContent}
      </div>
    </div>
  `;

  return renderBaseCardDocument({
    tokens,
    platformSurfaceKey: "x_split_pane_16_9_v2",
    localFontsCss,
    language: editorial.language,
    bodyHtml,
    extraCss: buildXSplitCss(tokens, adDecision.active),
    adDecision,
    // Keep outer grid track at 0px; left-pane grid manages the 84px slot exclusively
    adSlotHeightPx: adDecision.active ? X_SPLIT_AD_SLOT_HEIGHT_PX : 0,
    ...(input.debugSafeZones !== undefined ? { debugSafeZones: input.debugSafeZones } : {}),
    safeZoneGuides: { leftPx: 0, rightPx: X_SPLIT_RIGHT_PANE_WIDTH_PX },
    title: `${brandWordmark} · x_split_pane_16_9_v2`,
  });
}
