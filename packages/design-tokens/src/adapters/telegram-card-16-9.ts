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

export interface TelegramCardInput {
  tokens: BrandDesignTokens;
  localFontsCss: string;
  brandWordmark: string;
  editorial: EditorialPayload;
  visualAsset: VisualAsset | null;
  adDecision: AdDecisionResult;
  debugSafeZones?: boolean;
}

export const TELEGRAM_CANVAS_WIDTH_PX = 1280;
export const TELEGRAM_CANVAS_HEIGHT_PX = 720;
export const TELEGRAM_AD_SLOT_HEIGHT_PX = 80;
export const TELEGRAM_AAA_MIN_CONTRAST = 7.0;
export const TELEGRAM_DARK_ELEVATED_BG = "#0E1420";
export const TELEGRAM_HEADLINE_INK = "#FFFFFF";
export const TELEGRAM_STAT_INK = "#FDE68A";
export const TELEGRAM_META_INK = "#E2E8F0";

/**
 * Enforce WCAG AAA (>= 7.0:1) contrast for compressed Telegram chat previews.
 */
export function assertTelegramAaaContrast(fgHex: string, bgHex: string, label: string): number {
  const ratio = Number(getContrastRatio(fgHex, bgHex).toFixed(2));
  if (ratio < TELEGRAM_AAA_MIN_CONTRAST) {
    throw new Error(
      `Telegram ${label} fails WCAG AAA contrast (${ratio}:1 < ${TELEGRAM_AAA_MIN_CONTRAST}:1) for ${fgHex} on ${bgHex}`,
    );
  }
  return ratio;
}

function renderTelegramSponsorStrip(
  adDecision: Extract<AdDecisionResult, { active: true }>,
  language: "BN" | "EN" | "BILINGUAL",
): string {
  const ink = pickReadableInk(adDecision.surface_tint_hex);
  const labelInk = ink === "#F8FAFC" ? "#E2E8F0" : "#0A0C10";
  const bnSub = language === "EN" ? "" : "পরিবেশনায়";
  const showDual = bnSub && !adDecision.lockup_label.includes("পরিবেশ");
  const borderColor = ink === "#F8FAFC" ? "rgba(255, 255, 255, 0.2)" : "rgba(10, 12, 16, 0.18)";

  return `
    <div
      class="tg-ad-strip"
      style="background:${escapeHtml(adDecision.surface_tint_hex)};color:${ink};border-top:1px solid ${borderColor};"
    >
      <div class="tg-ad-copy">
        <span class="tg-ad-dot" style="background:${escapeHtml(adDecision.brand_accent_hex)};"></span>
        <span class="tg-ad-label" style="color:${labelInk};">
          ${escapeHtml(adDecision.lockup_label)}${showDual ? ` <span class="pr-ad-sep">·</span> <span data-lang="BN" class="bn-inline">${bnSub}</span>` : ""}
        </span>
      </div>
      <div class="tg-ad-logo" style="padding:${Math.min(12, adDecision.clearspace_px)}px 0;">
        <img
          data-sponsor-variant="logo_on_dark_svg"
          src="${escapeHtml(adDecision.resolved_logo_svg_url)}"
          alt="${escapeHtml(adDecision.lockup_label)}"
          style="max-height:${Math.min(38, adDecision.max_logo_height_px)}px;width:auto;display:block;object-fit:contain;"
        />
      </div>
    </div>
  `;
}

function buildTelegramCss(tokens: BrandDesignTokens): string {
  const kickerBg =
    getContrastRatio("#0A0C10", tokens.brand_accent.primary) >= 7.0
      ? tokens.brand_accent.primary
      : "#F59E0B";

  return `
  html, body {
    background: ${TELEGRAM_DARK_ELEVATED_BG};
    color: ${TELEGRAM_HEADLINE_INK};
  }
  .card-shell {
    background: ${TELEGRAM_DARK_ELEVATED_BG};
  }
  .tg-stage {
    position: relative;
    height: 100%;
    padding: 40px 56px 34px 56px;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    gap: 20px;
    background:
      linear-gradient(to right, rgba(255, 255, 255, 0.03) 1px, transparent 1px),
      linear-gradient(to bottom, rgba(255, 255, 255, 0.03) 1px, transparent 1px),
      ${TELEGRAM_DARK_ELEVATED_BG};
    background-size: 80px 80px, 80px 80px, 100% 100%;
  }
  .card-shell[data-ad-active="true"] .tg-stage {
    padding: 32px 56px 26px 56px;
    gap: 14px;
  }

  .tg-top-rule {
    position: absolute;
    top: 0;
    left: 0;
    right: 0;
    height: 6px;
    background: var(--brand-accent);
  }

  .tg-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 20px;
    padding-bottom: 14px;
    border-bottom: 1px solid rgba(255, 255, 255, 0.18);
  }
  .tg-brand {
    display: flex;
    align-items: center;
    gap: 12px;
  }
  .tg-brand-square {
    width: 10px;
    height: 22px;
    background: var(--brand-accent);
  }
  .tg-brand-text {
    font-family: var(--font-en-display);
    font-size: 20px;
    font-weight: 800;
    letter-spacing: 0.03em;
    text-transform: uppercase;
    color: ${TELEGRAM_HEADLINE_INK};
  }
  .tg-badges {
    display: flex;
    align-items: center;
    gap: 12px;
  }
  .tg-kicker-pill {
    font-family: var(--font-bn-body);
    font-size: 16px;
    font-weight: 800;
    padding: 6px 14px;
    border-radius: 3px;
    background: ${kickerBg};
    color: #0A0C10;
    line-height: 1.1;
  }
  .tg-category-tag {
    font-family: var(--font-mono);
    font-size: 14px;
    font-weight: 700;
    letter-spacing: 0.12em;
    text-transform: uppercase;
    color: ${TELEGRAM_META_INK};
  }

  .tg-body-grid {
    flex: 1;
    min-height: 0;
    display: grid;
    grid-template-columns: 1fr 380px;
    gap: 40px;
    align-items: center;
  }
  .tg-body-grid[data-has-photo="false"] {
    grid-template-columns: 1fr;
  }

  .tg-copy-col {
    display: flex;
    flex-direction: column;
    gap: 20px;
    min-width: 0;
  }
  .tg-stat-callout {
    display: inline-flex;
    align-items: baseline;
    gap: 12px;
    align-self: flex-start;
    padding: 7px 16px;
    border-radius: 3px;
    background: rgba(253, 230, 138, 0.1);
    border: 1px solid rgba(253, 230, 138, 0.48);
    color: ${TELEGRAM_STAT_INK};
    font-family: var(--font-mono);
    font-size: 26px;
    font-weight: 800;
    font-variant-numeric: tabular-nums;
  }
  .tg-stat-callout[data-lang="BN"] {
    font-family: var(--font-bn-display);
    font-size: 28px;
    letter-spacing: 0;
  }

  .tg-headline-wrap {
    display: flex;
    align-items: stretch;
    gap: 20px;
  }
  .tg-accent-bar {
    width: 6px;
    flex-shrink: 0;
    background: var(--brand-accent);
  }
  .tg-headline-bounds {
    flex: 1;
    min-width: 0;
    max-height: 268px;
    display: flex;
    align-items: center;
  }
  .tg-headline {
    font-family: var(--font-bn-display);
    font-size: 52px;
    font-weight: 800;
    line-height: 1.24;
    letter-spacing: 0;
    color: ${TELEGRAM_HEADLINE_INK};
    word-break: break-word;
    padding-bottom: 6px;
  }
  .tg-headline[data-lang="EN"] {
    font-family: var(--font-en-serif);
    font-size: 52px;
    line-height: 1.12;
    letter-spacing: -0.02em;
  }

  .tg-photo-frame {
    width: 380px;
    height: 332px;
    border-radius: 6px;
    overflow: hidden;
    border: 1px solid rgba(255, 255, 255, 0.22);
    background: #161F30;
  }
  .card-shell[data-ad-active="true"] .tg-photo-frame {
    height: 292px;
  }
  .tg-photo-img {
    width: 100%;
    height: 100%;
    object-fit: cover;
    display: block;
    filter: contrast(1.06) saturate(1.02);
  }

  .tg-footer {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 20px;
    padding-top: 14px;
    border-top: 1px solid rgba(255, 255, 255, 0.18);
    font-family: var(--font-mono);
    font-size: 16px;
    font-weight: 700;
    color: ${TELEGRAM_META_INK};
  }
  .tg-meta-item {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    white-space: nowrap;
  }

  /* 80px hairline bottom sponsor strip */
  .tg-ad-strip {
    width: 100%;
    height: 100%;
    padding: 0 56px;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 20px;
  }
  .tg-ad-copy {
    display: flex;
    align-items: center;
    gap: 10px;
  }
  .tg-ad-dot {
    width: 8px;
    height: 8px;
    border-radius: 2px;
    flex-shrink: 0;
  }
  .tg-ad-label {
    font-family: var(--font-mono);
    font-size: 14px;
    font-weight: 700;
    letter-spacing: 0.1em;
    text-transform: uppercase;
    white-space: nowrap;
  }
  .tg-ad-label .bn-inline {
    font-family: var(--font-bn-body);
    font-size: 17px;
    font-weight: 700;
    letter-spacing: 0;
    text-transform: none;
  }
  .tg-ad-logo {
    display: flex;
    align-items: center;
    justify-content: flex-end;
    height: 100%;
    flex-shrink: 0;
  }
`;
}

/**
 * Render `telegram_card_16_9_v2` (`1280x720`, 16:9 Dark-Mode Native) — high-legibility
 * preview card enforcing WCAG AAA (>= 7.0:1) contrast on headlines & numeric callouts
 * with an optional `80px` hairline bottom sponsor strip.
 */
export function renderTelegramCard16x9Html(input: TelegramCardInput): string {
  const { tokens, localFontsCss, brandWordmark, editorial, visualAsset, adDecision } = input;
  const headlineContrast = assertTelegramAaaContrast(
    TELEGRAM_HEADLINE_INK,
    TELEGRAM_DARK_ELEVATED_BG,
    "headline",
  );
  const statContrast = assertTelegramAaaContrast(
    TELEGRAM_STAT_INK,
    TELEGRAM_DARK_ELEVATED_BG,
    "stat_callout",
  );
  const metaContrast = assertTelegramAaaContrast(
    TELEGRAM_META_INK,
    TELEGRAM_DARK_ELEVATED_BG,
    "metadata",
  );

  const langAttr = editorial.language === "EN" ? "EN" : "BN";
  const bstFormatted = formatBstDisplayTimestamp(editorial.published_timestamp_bst);

  const photoHtml = visualAsset
    ? `
      <div class="tg-photo-frame">
        <img
          class="tg-photo-img"
          src="${escapeHtml(visualAsset.asset_url)}"
          alt="${escapeHtml(visualAsset.alt_text)}"
          style="object-position:${(visualAsset.focal_point.x * 100).toFixed(1)}% ${(visualAsset.focal_point.y * 100).toFixed(1)}%;"
        />
      </div>
    `
    : "";

  const bodyHtml = `
    <div class="tg-top-rule" aria-hidden="true"></div>
    <div
      class="tg-stage"
      data-surface-bg="${TELEGRAM_DARK_ELEVATED_BG}"
      data-headline-contrast="${headlineContrast}"
      data-stat-contrast="${statContrast}"
      data-meta-contrast="${metaContrast}"
    >
      <header class="tg-header">
        <div class="tg-brand">
          <span class="tg-brand-square" aria-hidden="true"></span>
          <span class="tg-brand-text">${escapeHtml(brandWordmark)}</span>
        </div>
        <div class="tg-badges">
          <span class="tg-category-tag">${escapeHtml(editorial.category)}</span>
          <span class="tg-kicker-pill" data-lang="${langAttr}">${escapeHtml(editorial.kicker)}</span>
        </div>
      </header>

      <div class="tg-body-grid" data-has-photo="${visualAsset ? "true" : "false"}">
        <div class="tg-copy-col">
          <span class="tg-stat-callout tabular" data-lang="${langAttr}">${escapeHtml(editorial.highlight_token)}</span>
          <div class="tg-headline-wrap">
            <div class="tg-accent-bar" aria-hidden="true"></div>
            <div class="tg-headline-bounds">
              <h1
                id="headline"
                class="tg-headline"
                data-fit-text="headline"
                data-lang="${langAttr}"
                data-max-font-px="52"
                data-min-font-px="34"
                data-max-height-px="268"
              >${escapeHtml(editorial.headline)}</h1>
            </div>
          </div>
        </div>
        ${photoHtml}
      </div>

      <footer class="tg-footer">
        <span class="tg-meta-item">${LUCIDE_ICONS.source}<span>${escapeHtml(editorial.source_credit)}</span></span>
        <span class="tg-meta-item tabular">${LUCIDE_ICONS.clock}<span>${escapeHtml(bstFormatted)}</span></span>
      </footer>
    </div>
  `;

  const adTrackHtml = adDecision.active
    ? renderTelegramSponsorStrip(adDecision, editorial.language)
    : undefined;

  return renderBaseCardDocument({
    tokens,
    platformSurfaceKey: "telegram_card_16_9_v2",
    localFontsCss,
    language: editorial.language,
    bodyHtml,
    extraCss: buildTelegramCss(tokens),
    adDecision,
    adSlotHeightPx: adDecision.active ? TELEGRAM_AD_SLOT_HEIGHT_PX : 0,
    ...(adTrackHtml !== undefined ? { adTrackHtml } : {}),
    ...(input.debugSafeZones !== undefined ? { debugSafeZones: input.debugSafeZones } : {}),
    safeZoneGuides: { topPx: 36, bottomPx: 36, leftPx: 56, rightPx: 56 },
    title: `${brandWordmark} · telegram_card_16_9_v2`,
  });
}
