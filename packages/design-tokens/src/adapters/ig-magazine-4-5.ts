import type {
  AdDecisionResult,
  BrandDesignTokens,
  EditorialPayload,
  VisualAsset,
} from "@newspulse/shared-contracts";
import {
  LUCIDE_ICONS,
  escapeHtml,
  formatBstDisplayTimestamp,
  renderBaseCardDocument,
} from "./base-shell.js";

export interface IgMagazineAdapterInput {
  tokens: BrandDesignTokens;
  localFontsCss: string;
  brandWordmark: string;
  editorial: EditorialPayload;
  visualAsset: VisualAsset | null;
  adDecision: AdDecisionResult;
  debugSafeZones?: boolean;
  coSponsorHeaderLabel?: string;
}

export const IG_MAGAZINE_AD_SLOT_HEIGHT_PX = 116;

const IG_MAGAZINE_CSS = `
  .ig-mag-bg {
    position: absolute;
    inset: 0;
    z-index: 0;
    background: var(--surface-bg);
  }
  .ig-mag-photo-wrap {
    position: absolute;
    top: 0;
    left: 0;
    right: 0;
    height: 60%;
    overflow: hidden;
    z-index: 1;
  }
  .ig-mag-photo {
    width: 100%;
    height: 100%;
    object-fit: cover;
    display: block;
    filter: contrast(1.03) saturate(0.96);
  }
  .ig-mag-top-vignette {
    position: absolute;
    top: 0;
    left: 0;
    right: 0;
    height: 220px;
    z-index: 3;
    background: linear-gradient(180deg, rgba(10, 12, 16, 0.78) 0%, rgba(10, 12, 16, 0.25) 55%, rgba(10, 12, 16, 0) 100%);
  }
  .ig-mag-top-bar {
    position: absolute;
    top: 52px;
    left: 64px;
    right: 64px;
    z-index: 10;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 16px;
  }
  .ig-brand-mark {
    display: flex;
    align-items: center;
    gap: 12px;
  }
  .ig-brand-square {
    width: 12px;
    height: 26px;
    background: var(--brand-accent);
    display: inline-block;
  }
  .ig-brand-text {
    font-family: var(--font-en-display);
    font-size: 22px;
    font-weight: 800;
    letter-spacing: -0.02em;
    color: #F8FAFC;
    text-transform: uppercase;
  }
  .ig-top-pills {
    display: flex;
    align-items: center;
    gap: 10px;
  }
  .ig-kicker-pill {
    font-family: var(--font-bn-body);
    font-size: 18px;
    font-weight: 700;
    padding: 7px 14px;
    border-radius: 3px;
    background: var(--kicker-bg);
    color: var(--kicker-text);
    line-height: 1.1;
  }
  .ig-cosponsor-pill {
    font-family: var(--font-mono);
    font-size: 13px;
    font-weight: 700;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    padding: 7px 12px;
    border-radius: 3px;
    background: rgba(10, 12, 16, 0.72);
    border: 1px solid rgba(255, 255, 255, 0.24);
    color: #F8FAFC;
  }

  /* Bottom editorial copy stack */
  .ig-mag-copy {
    position: absolute;
    left: 64px;
    right: 64px;
    bottom: 90px;
    z-index: 10;
    display: flex;
    flex-direction: column;
    gap: 20px;
  }
  .card-shell[data-ad-active="true"] .ig-mag-copy {
    bottom: 42px;
  }
  .ig-highlight-row {
    display: flex;
    align-items: center;
    gap: 14px;
  }
  .ig-highlight-pill {
    font-family: var(--font-mono);
    font-size: 20px;
    font-weight: 700;
    color: #F8FAFC;
    background: rgba(255, 255, 255, 0.10);
    border: 1px solid rgba(255, 255, 255, 0.22);
    padding: 6px 14px;
    border-radius: 3px;
    font-variant-numeric: tabular-nums;
  }
  .ig-highlight-pill[data-lang="BN"] {
    font-family: var(--font-bn-display);
    font-size: 22px;
    letter-spacing: 0;
  }
  .ig-category-tag {
    font-family: var(--font-mono);
    font-size: 14px;
    font-weight: 700;
    letter-spacing: 0.12em;
    text-transform: uppercase;
    color: rgba(248, 250, 252, 0.74);
  }
  .ig-headline-wrap {
    display: flex;
    align-items: stretch;
    gap: 22px;
  }
  .ig-accent-bar {
    width: 4px;
    flex-shrink: 0;
    background: var(--brand-accent);
  }
  .ig-headline-bounds {
    flex: 1;
    min-width: 0;
    height: 256px;
    display: flex;
    align-items: flex-end;
  }
  .ig-headline {
    font-family: var(--font-bn-display);
    font-weight: 700;
    font-size: 62px;
    line-height: 1.24;
    letter-spacing: 0;
    color: #F8FAFC;
    word-break: break-word;
    padding-bottom: 6px;
  }
  .ig-headline[data-lang="EN"] {
    font-family: var(--font-en-serif);
    letter-spacing: -0.02em;
    line-height: 1.12;
  }
  .ig-meta-rule {
    height: 1px;
    width: 100%;
    background: rgba(255, 255, 255, 0.18);
  }
  .ig-meta-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 20px;
    font-family: var(--font-mono);
    font-size: 16px;
    color: rgba(248, 250, 252, 0.78);
  }
  .ig-meta-item {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    white-space: nowrap;
  }

  /* Pure Typographic Editorial Data-Card Mode (no visual_asset) */
  .ig-typo-grid {
    position: absolute;
    inset: 0;
    z-index: 1;
    background:
      linear-gradient(to right, rgba(255, 255, 255, 0.045) 1px, transparent 1px),
      linear-gradient(to bottom, rgba(255, 255, 255, 0.045) 1px, transparent 1px),
      linear-gradient(160deg, #0D131F 0%, #0A0C10 68%, #121824 100%);
    background-size: 90px 90px, 90px 90px, 100% 100%;
  }
  .ig-typo-anchor {
    position: absolute;
    top: 176px;
    left: 64px;
    right: 64px;
    z-index: 5;
    display: flex;
    flex-direction: column;
    gap: 16px;
    padding-bottom: 32px;
    border-bottom: 1px solid rgba(255, 255, 255, 0.18);
  }
  .ig-typo-eyebrow {
    font-family: var(--font-mono);
    font-size: 15px;
    font-weight: 700;
    letter-spacing: 0.14em;
    text-transform: uppercase;
    color: var(--brand-accent);
  }
  .ig-typo-token {
    font-family: var(--font-en-serif);
    font-size: 118px;
    line-height: 0.96;
    font-weight: 700;
    color: #F8FAFC;
    font-variant-numeric: tabular-nums;
    letter-spacing: -0.03em;
  }
  .ig-typo-token[data-lang="BN"] {
    font-family: var(--font-bn-display);
    font-size: 96px;
    line-height: 1.15;
    letter-spacing: 0;
  }
  .ig-typo-bullets {
    position: absolute;
    top: 470px;
    left: 64px;
    right: 64px;
    z-index: 5;
    display: flex;
    flex-direction: column;
    gap: 16px;
  }
  .ig-typo-bullet {
    display: flex;
    align-items: flex-start;
    gap: 14px;
    font-family: var(--font-bn-body);
    font-size: 24px;
    line-height: 1.32;
    color: rgba(248, 250, 252, 0.88);
    padding-bottom: 14px;
    border-bottom: 1px solid rgba(255, 255, 255, 0.08);
  }
  .ig-typo-bullet-num {
    font-family: var(--font-mono);
    font-size: 16px;
    font-weight: 700;
    color: var(--brand-accent);
    padding-top: 5px;
    font-variant-numeric: tabular-nums;
    flex-shrink: 0;
  }
`;

/**
 * Render `ig_magazine_4_5_v2` (1080x1350) in either:
 * - Full-Bleed Modern Magazine Cover Mode (visualAsset present)
 * - Pure Typographic Editorial Data-Card Mode (visualAsset null — copyright-safe fallback)
 */
export function renderIgMagazine4x5Html(input: IgMagazineAdapterInput): string {
  const { tokens, localFontsCss, brandWordmark, editorial, visualAsset, adDecision } = input;
  const langAttr = editorial.language === "EN" ? "EN" : "BN";
  const bstFormatted = formatBstDisplayTimestamp(editorial.published_timestamp_bst);
  const coSponsorPill = input.coSponsorHeaderLabel
    ? `<span class="ig-cosponsor-pill">${escapeHtml(input.coSponsorHeaderLabel)}</span>`
    : "";

  const isTypographicMode = visualAsset === null;
  const photoLayer = visualAsset
    ? `
      <div class="ig-mag-photo-wrap">
        <img
          class="ig-mag-photo"
          src="${escapeHtml(visualAsset.asset_url)}"
          alt="${escapeHtml(visualAsset.alt_text)}"
          style="object-position:${(visualAsset.focal_point.x * 100).toFixed(1)}% ${(visualAsset.focal_point.y * 100).toFixed(1)}%;"
        />
      </div>
      <div class="photo-scrim-5stop"></div>
      <div class="ig-mag-top-vignette"></div>
    `
    : `
      <div class="ig-typo-grid"></div>
      <div class="ig-typo-anchor">
        <span class="ig-typo-eyebrow">DATA BRIEF · ${escapeHtml(editorial.category)}</span>
        <div class="ig-typo-token tabular" data-lang="${langAttr}">${escapeHtml(editorial.highlight_token)}</div>
      </div>
      <div class="ig-typo-bullets">
        ${editorial.executive_bullets
          .slice(0, 2)
          .map(
            (bullet, idx) => `
          <div class="ig-typo-bullet" data-lang="${langAttr}">
            <span class="ig-typo-bullet-num">0${idx + 1}</span>
            <span>${escapeHtml(bullet)}</span>
          </div>`,
          )
          .join("")}
      </div>
    `;

  const bodyHtml = `
    <div class="ig-mag-bg" data-mode="${isTypographicMode ? "typographic" : "photo"}"></div>
    ${photoLayer}

    <header class="ig-mag-top-bar">
      <div class="ig-brand-mark">
        <span class="ig-brand-square" aria-hidden="true"></span>
        <span class="ig-brand-text">${escapeHtml(brandWordmark)}</span>
      </div>
      <div class="ig-top-pills">
        <span class="ig-kicker-pill" data-lang="${langAttr}">${escapeHtml(editorial.kicker)}</span>
        ${coSponsorPill}
      </div>
    </header>

    <section class="ig-mag-copy">
      ${
        isTypographicMode
          ? ""
          : `<div class="ig-highlight-row">
              <span class="ig-highlight-pill tabular" data-lang="${langAttr}">${escapeHtml(editorial.highlight_token)}</span>
              <span class="ig-category-tag">${escapeHtml(editorial.category)}</span>
            </div>`
      }
      <div class="ig-headline-wrap">
        <div class="ig-accent-bar" aria-hidden="true"></div>
        <div class="ig-headline-bounds">
          <h1
            id="headline"
            class="ig-headline"
            data-fit-text="headline"
            data-lang="${langAttr}"
            data-max-font-px="62"
            data-min-font-px="38"
            data-max-height-px="256"
          >${escapeHtml(editorial.headline)}</h1>
        </div>
      </div>
      <div class="ig-meta-rule" aria-hidden="true"></div>
      <footer class="ig-meta-row">
        <span class="ig-meta-item">${LUCIDE_ICONS.source}<span>${escapeHtml(editorial.source_credit)}</span></span>
        <span class="ig-meta-item tabular">${LUCIDE_ICONS.clock}<span>${escapeHtml(bstFormatted)}</span></span>
      </footer>
    </section>
  `;

  return renderBaseCardDocument({
    tokens,
    platformSurfaceKey: "ig_magazine_4_5_v2",
    localFontsCss,
    language: editorial.language,
    bodyHtml,
    extraCss: IG_MAGAZINE_CSS,
    adDecision,
    adSlotHeightPx: adDecision.active ? IG_MAGAZINE_AD_SLOT_HEIGHT_PX : 0,
    ...(input.debugSafeZones !== undefined ? { debugSafeZones: input.debugSafeZones } : {}),
    safeZoneGuides: { topPx: 48, bottomPx: 90, leftPx: 64, rightPx: 64 },
    title: `${brandWordmark} · ig_magazine_4_5_v2`,
  });
}
