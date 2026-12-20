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
  pickReadableInk,
  renderBaseCardDocument,
} from "./base-shell.js";

export interface StoryVerticalInput {
  tokens: BrandDesignTokens;
  localFontsCss: string;
  brandWordmark: string;
  editorial: EditorialPayload;
  visualAsset: VisualAsset | null;
  adDecision: AdDecisionResult;
  debugSafeZones?: boolean;
}

export const STORY_CANVAS_WIDTH_PX = 1080;
export const STORY_CANVAS_HEIGHT_PX = 1920;
export const STORY_SAFE_TOP_PX = 250;
export const STORY_SAFE_BOTTOM_PX = 340;
export const STORY_AD_PILL_HEIGHT_PX = 88;
export const STORY_AD_PILL_BOTTOM_OFFSET_PX = 360;
export const STORY_AD_PILL_GAP_ABOVE_DEAD_ZONE_PX =
  STORY_AD_PILL_BOTTOM_OFFSET_PX - STORY_SAFE_BOTTOM_PX; // 20px

function renderStorySponsorPill(
  adDecision: Extract<AdDecisionResult, { active: true }>,
  language: "BN" | "EN" | "BILINGUAL",
): string {
  const ink = pickReadableInk(adDecision.surface_tint_hex);
  const labelMuted = ink === "#F8FAFC" ? "rgba(248, 250, 252, 0.78)" : "rgba(10, 12, 16, 0.74)";
  const bnSub = language === "EN" ? "" : "পরিবেশনায়";
  const showDual = bnSub && !adDecision.lockup_label.includes("পরিবেশ");

  return `
    <aside
      class="story-sponsor-pill"
      data-story-safe-element="true"
      data-ad-track="story-pill"
      aria-label="Sponsored lockup"
      style="color:${ink};"
    >
      <div class="story-pill-copy">
        <span class="story-pill-dot" style="background:${escapeHtml(adDecision.brand_accent_hex)};"></span>
        <span class="story-pill-label" style="color:${labelMuted};">
          ${escapeHtml(adDecision.lockup_label)}${showDual ? ` <span class="pr-ad-sep">·</span> <span data-lang="BN" class="bn-inline">${bnSub}</span>` : ""}
        </span>
      </div>
      <div class="story-pill-logo" style="padding:${Math.min(12, adDecision.clearspace_px)}px 0;">
        <img
          data-sponsor-variant="logo_on_dark_svg"
          src="${escapeHtml(adDecision.resolved_logo_svg_url)}"
          alt="${escapeHtml(adDecision.lockup_label)}"
          style="max-height:${Math.min(44, adDecision.max_logo_height_px)}px;width:auto;display:block;object-fit:contain;"
        />
      </div>
    </aside>
  `;
}

function buildStoryCss(adActive: boolean): string {
  return `
  /* Keep outer full-bleed track collapsed; sponsor pill lives strictly inside the safe viewport grid */
  .card-shell[data-ad-active="true"] {
    --ad-slot-h: 0px;
  }
  .card-shell .pr-ad-track {
    display: none;
  }

  .story-backdrop {
    position: absolute;
    inset: 0;
    z-index: 0;
    overflow: hidden;
    background: linear-gradient(170deg, #0F172A 0%, #070A0F 55%, #111827 100%);
  }
  .story-backdrop-img {
    width: 100%;
    height: 100%;
    object-fit: cover;
    transform: scale(1.12);
    filter: blur(28px) brightness(0.36) saturate(0.88);
  }
  .story-backdrop-scrim {
    position: absolute;
    inset: 0;
    background: linear-gradient(
      180deg,
      rgba(7, 10, 15, 0.72) 0%,
      rgba(7, 10, 15, 0.42) 32%,
      rgba(7, 10, 15, 0.48) 64%,
      rgba(7, 10, 15, 0.88) 100%
    );
  }

  /* STRICT NON-NEGOTIABLE DEAD-ZONE SAFE CONTAINER: top 250px, bottom 340px clear */
  .story-safe-viewport {
    position: absolute;
    top: ${STORY_SAFE_TOP_PX}px;
    bottom: ${STORY_SAFE_BOTTOM_PX}px;
    left: 56px;
    right: 56px;
    z-index: 10;
    display: grid;
    grid-template-rows: ${
      adActive
        ? `1fr ${STORY_AD_PILL_HEIGHT_PX}px ${STORY_AD_PILL_GAP_ABOVE_DEAD_ZONE_PX}px`
        : "1fr 0px 0px"
    };
    row-gap: ${adActive ? "16px" : "0px"};
    overflow: hidden;
  }

  /* Floating crisp editorial card frame */
  .story-editorial-frame {
    position: relative;
    min-height: 0;
    width: 100%;
    height: 100%;
    display: flex;
    flex-direction: column;
    overflow: hidden;
    border-radius: 12px;
    background: #0B0F17;
    border: 1px solid rgba(255, 255, 255, 0.16);
  }

  .story-frame-photo-wrap {
    position: relative;
    flex: 0 0 46%;
    min-height: 0;
    overflow: hidden;
    border-bottom: 1px solid rgba(255, 255, 255, 0.12);
  }
  .story-frame-photo {
    width: 100%;
    height: 100%;
    object-fit: cover;
    display: block;
    filter: contrast(1.04) saturate(0.98);
  }
  .story-frame-photo-fallback {
    width: 100%;
    height: 100%;
    display: flex;
    flex-direction: column;
    justify-content: flex-end;
    padding: 40px 48px;
    background:
      linear-gradient(to right, rgba(255, 255, 255, 0.05) 1px, transparent 1px),
      linear-gradient(to bottom, rgba(255, 255, 255, 0.05) 1px, transparent 1px),
      linear-gradient(155deg, #162032 0%, #0B0F17 100%);
    background-size: 72px 72px, 72px 72px, 100% 100%;
  }
  .story-fallback-stat {
    font-family: var(--font-en-serif);
    font-size: 98px;
    font-weight: 700;
    line-height: 1;
    color: #F8FAFC;
    font-variant-numeric: tabular-nums;
  }
  .story-fallback-stat[data-lang="BN"] {
    font-family: var(--font-bn-display);
    font-size: 84px;
    line-height: 1.18;
    letter-spacing: 0;
  }

  .story-top-bar {
    position: absolute;
    top: 28px;
    left: 36px;
    right: 36px;
    z-index: 6;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 14px;
  }
  .story-brand-chip {
    display: inline-flex;
    align-items: center;
    gap: 10px;
    padding: 8px 14px;
    border-radius: 3px;
    background: rgba(11, 15, 23, 0.84);
    border: 1px solid rgba(255, 255, 255, 0.22);
  }
  .story-brand-square {
    width: 8px;
    height: 18px;
    background: var(--brand-accent);
  }
  .story-brand-word {
    font-family: var(--font-en-display);
    font-size: 16px;
    font-weight: 800;
    letter-spacing: 0.03em;
    text-transform: uppercase;
    color: #F8FAFC;
  }
  .story-kicker-pill {
    font-family: var(--font-bn-body);
    font-size: 16px;
    font-weight: 700;
    padding: 7px 14px;
    border-radius: 3px;
    background: var(--kicker-bg);
    color: var(--kicker-text);
    line-height: 1.1;
  }

  .story-frame-body {
    flex: 1;
    min-height: 0;
    padding: 40px 44px 36px 44px;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    gap: 20px;
    background: #0B0F17;
  }
  .story-stat-row {
    display: flex;
    align-items: center;
    gap: 14px;
  }
  .story-stat-pill {
    font-family: var(--font-mono);
    font-size: 20px;
    font-weight: 700;
    color: #F8FAFC;
    background: rgba(255, 255, 255, 0.08);
    border: 1px solid rgba(255, 255, 255, 0.2);
    padding: 6px 14px;
    border-radius: 3px;
    font-variant-numeric: tabular-nums;
  }
  .story-stat-pill[data-lang="BN"] {
    font-family: var(--font-bn-display);
    font-size: 22px;
    letter-spacing: 0;
  }
  .story-category {
    font-family: var(--font-mono);
    font-size: 13px;
    font-weight: 700;
    letter-spacing: 0.14em;
    text-transform: uppercase;
    color: rgba(248, 250, 252, 0.72);
  }
  .story-headline-wrap {
    display: flex;
    align-items: stretch;
    gap: 20px;
    min-height: 0;
  }
  .story-accent-bar {
    width: 4px;
    flex-shrink: 0;
    background: var(--brand-accent);
  }
  .story-headline-bounds {
    flex: 1;
    min-width: 0;
    max-height: 290px;
    display: flex;
    align-items: center;
  }
  .story-headline {
    font-family: var(--font-bn-display);
    font-size: 56px;
    font-weight: 700;
    line-height: 1.24;
    letter-spacing: 0;
    color: #F8FAFC;
    word-break: break-word;
    padding-bottom: 6px;
  }
  .story-headline[data-lang="EN"] {
    font-family: var(--font-en-serif);
    font-size: 58px;
    line-height: 1.12;
    letter-spacing: -0.02em;
  }
  .story-lead-summary {
    font-family: var(--font-bn-body);
    font-size: 23px;
    line-height: 1.32;
    color: rgba(248, 250, 252, 0.8);
    letter-spacing: 0;
  }
  .story-meta-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 18px;
    padding-top: 16px;
    border-top: 1px solid rgba(255, 255, 255, 0.16);
    font-family: var(--font-mono);
    font-size: 15px;
    font-weight: 600;
    color: rgba(248, 250, 252, 0.78);
  }
  .story-meta-item {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    white-space: nowrap;
  }

  /* 88px floating glassmorphic sponsor pill anchored precisely at bottom: 360px */
  .story-sponsor-pill {
    width: 100%;
    height: ${STORY_AD_PILL_HEIGHT_PX}px;
    padding: 0 32px;
    border-radius: 12px;
    background: rgba(17, 24, 39, 0.74);
    backdrop-filter: blur(18px);
    -webkit-backdrop-filter: blur(18px);
    border: 1px solid rgba(255, 255, 255, 0.2);
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 20px;
    overflow: hidden;
  }
  .story-pill-copy {
    display: flex;
    align-items: center;
    gap: 12px;
    min-width: 0;
  }
  .story-pill-dot {
    width: 8px;
    height: 8px;
    border-radius: 2px;
    flex-shrink: 0;
  }
  .story-pill-label {
    font-family: var(--font-mono);
    font-size: 15px;
    font-weight: 700;
    letter-spacing: 0.1em;
    text-transform: uppercase;
    white-space: nowrap;
  }
  .story-pill-label .bn-inline {
    font-family: var(--font-bn-body);
    font-size: 18px;
    font-weight: 600;
    letter-spacing: 0;
    text-transform: none;
  }
  .story-pill-logo {
    display: flex;
    align-items: center;
    justify-content: flex-end;
    height: 100%;
    flex-shrink: 0;
  }
  .story-bottom-spacer {
    height: ${STORY_AD_PILL_GAP_ABOVE_DEAD_ZONE_PX}px;
  }
`;
}

/**
 * Render `story_vertical_9_16_v2` (`1080x1920`, 9:16 Vertical) with non-negotiable
 * top `250px` / bottom `340px` dead-zone guards and optional `88px` floating sponsor pill
 * anchored cleanly at `bottom: 360px`.
 */
export function renderStoryVertical9x16Html(input: StoryVerticalInput): string {
  const { tokens, localFontsCss, brandWordmark, editorial, visualAsset, adDecision } = input;
  const langAttr = editorial.language === "EN" ? "EN" : "BN";
  const bstFormatted = formatBstDisplayTimestamp(editorial.published_timestamp_bst);

  const backdropLayer = visualAsset
    ? `
      <div class="story-backdrop" aria-hidden="true">
        <img class="story-backdrop-img" src="${escapeHtml(visualAsset.asset_url)}" alt="" />
        <div class="story-backdrop-scrim"></div>
      </div>
    `
    : `<div class="story-backdrop" aria-hidden="true"><div class="story-backdrop-scrim"></div></div>`;

  const frameMedia = visualAsset
    ? `<img
        class="story-frame-photo"
        src="${escapeHtml(visualAsset.asset_url)}"
        alt="${escapeHtml(visualAsset.alt_text)}"
        style="object-position:${(visualAsset.focal_point.x * 100).toFixed(1)}% ${(visualAsset.focal_point.y * 100).toFixed(1)}%;"
      />`
    : `<div class="story-frame-photo-fallback">
        <div class="story-fallback-stat tabular" data-lang="${langAttr}">${escapeHtml(editorial.highlight_token)}</div>
      </div>`;

  const bodyHtml = `
    ${backdropLayer}
    <div
      class="story-safe-viewport"
      data-safe-top="${STORY_SAFE_TOP_PX}"
      data-safe-bottom="${STORY_SAFE_BOTTOM_PX}"
      data-story-ad-active="${adDecision.active ? "true" : "false"}"
    >
      <article class="story-editorial-frame" data-story-safe-element="true">
        <div class="story-frame-photo-wrap">
          ${frameMedia}
          <header class="story-top-bar">
            <div class="story-brand-chip">
              <span class="story-brand-square" aria-hidden="true"></span>
              <span class="story-brand-word">${escapeHtml(brandWordmark)}</span>
            </div>
            <span class="story-kicker-pill" data-lang="${langAttr}">${escapeHtml(editorial.kicker)}</span>
          </header>
        </div>

        <div class="story-frame-body">
          <div class="story-stat-row">
            ${visualAsset ? `<span class="story-stat-pill tabular" data-lang="${langAttr}">${escapeHtml(editorial.highlight_token)}</span>` : ""}
            <span class="story-category">${escapeHtml(editorial.category)}</span>
          </div>

          <div class="story-headline-wrap">
            <div class="story-accent-bar" aria-hidden="true"></div>
            <div class="story-headline-bounds">
              <h1
                id="headline"
                class="story-headline"
                data-fit-text="headline"
                data-lang="${langAttr}"
                data-max-font-px="${langAttr === "BN" ? 56 : 58}"
                data-min-font-px="38"
                data-max-height-px="290"
              >${escapeHtml(editorial.headline)}</h1>
            </div>
          </div>

          <p class="story-lead-summary" data-lang="${langAttr}">${escapeHtml(editorial.executive_bullets[0] ?? editorial.caption_text)}</p>

          <footer class="story-meta-row">
            <span class="story-meta-item">${LUCIDE_ICONS.source}<span>${escapeHtml(editorial.source_credit)}</span></span>
            <span class="story-meta-item tabular">${LUCIDE_ICONS.clock}<span>${escapeHtml(bstFormatted)}</span></span>
          </footer>
        </div>
      </article>
      ${adDecision.active ? renderStorySponsorPill(adDecision, editorial.language) : ""}
      ${adDecision.active ? '<div class="story-bottom-spacer" aria-hidden="true"></div>' : ""}
    </div>
  `;

  return renderBaseCardDocument({
    tokens,
    platformSurfaceKey: "story_vertical_9_16_v2",
    localFontsCss,
    language: editorial.language,
    bodyHtml,
    extraCss: buildStoryCss(adDecision.active),
    adDecision,
    adSlotHeightPx: 0,
    ...(input.debugSafeZones !== undefined ? { debugSafeZones: input.debugSafeZones } : {}),
    safeZoneGuides: {
      topPx: STORY_SAFE_TOP_PX,
      bottomPx: STORY_SAFE_BOTTOM_PX,
      leftPx: 0,
      rightPx: 0,
    },
    title: `${brandWordmark} · story_vertical_9_16_v2`,
  });
}
