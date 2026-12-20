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

export interface CarouselOutroCreative {
  clientName: string;
  tagline: string;
  ctaLabel: string;
  productArtworkUrl?: string;
}

export interface IgCarouselAdapterInput {
  tokens: BrandDesignTokens;
  localFontsCss: string;
  brandWordmark: string;
  editorial: EditorialPayload;
  visualAsset: VisualAsset | null;
  adDecision: AdDecisionResult;
  outroCreative?: CarouselOutroCreative;
  debugSafeZones?: boolean;
}

export interface RenderedCarouselSlide {
  slideNumber: number;
  totalSlides: number;
  kind: "COVER" | "BODY" | "CONTEXT_OUTRO" | "PR_OUTRO";
  html: string;
}

const IG_CAROUSEL_CSS = `
  .car-bg {
    position: absolute;
    inset: 0;
    background: linear-gradient(165deg, #0E1420 0%, #0A0C10 70%, #121826 100%);
    z-index: 0;
  }
  .car-bg-alt {
    position: absolute;
    inset: 0;
    background:
      linear-gradient(to right, rgba(255,255,255,0.04) 1px, transparent 1px),
      linear-gradient(to bottom, rgba(255,255,255,0.04) 1px, transparent 1px),
      #101521;
    background-size: 90px 90px, 90px 90px, 100% 100%;
    z-index: 0;
  }
  .car-photo-wrap {
    position: absolute;
    inset: 0;
    height: 62%;
    overflow: hidden;
    z-index: 1;
  }
  .car-photo {
    width: 100%;
    height: 100%;
    object-fit: cover;
    display: block;
  }
  .car-top-bar {
    position: absolute;
    top: 52px;
    left: 64px;
    right: 64px;
    z-index: 10;
    display: flex;
    align-items: center;
    justify-content: space-between;
  }
  .car-brand {
    display: flex;
    align-items: center;
    gap: 12px;
    font-family: var(--font-en-display);
    font-size: 20px;
    font-weight: 800;
    letter-spacing: -0.02em;
    color: #F8FAFC;
    text-transform: uppercase;
  }
  .car-brand-bar {
    width: 10px;
    height: 24px;
    background: var(--brand-accent);
  }
  .car-counter {
    font-family: var(--font-mono);
    font-size: 18px;
    font-weight: 700;
    color: #F8FAFC;
    background: rgba(10, 12, 16, 0.72);
    border: 1px solid rgba(255, 255, 255, 0.22);
    padding: 7px 14px;
    border-radius: 3px;
    font-variant-numeric: tabular-nums;
  }
  .car-cover-copy {
    position: absolute;
    left: 64px;
    right: 64px;
    bottom: 96px;
    z-index: 10;
    display: flex;
    flex-direction: column;
    gap: 22px;
  }
  .car-kicker {
    display: inline-flex;
    align-self: flex-start;
    font-family: var(--font-bn-body);
    font-size: 19px;
    font-weight: 700;
    background: var(--kicker-bg);
    color: var(--kicker-text);
    padding: 7px 14px;
    border-radius: 3px;
  }
  .car-headline-bounds {
    height: 270px;
    display: flex;
    align-items: flex-end;
    border-left: 4px solid var(--brand-accent);
    padding-left: 22px;
  }
  .car-headline {
    font-family: var(--font-bn-display);
    font-weight: 700;
    font-size: 62px;
    line-height: 1.24;
    letter-spacing: 0;
    color: #F8FAFC;
  }
  .car-headline[data-lang="EN"] {
    font-family: var(--font-en-serif);
    line-height: 1.12;
  }
  .car-swipe-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding-top: 18px;
    border-top: 1px solid rgba(255, 255, 255, 0.18);
    font-family: var(--font-mono);
    font-size: 15px;
    letter-spacing: 0.12em;
    text-transform: uppercase;
    color: rgba(248, 250, 252, 0.84);
  }
  .car-swipe-cta {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    color: var(--brand-accent);
    font-weight: 700;
  }

  /* Middle slide content */
  .car-body-stage {
    position: absolute;
    top: 170px;
    left: 64px;
    right: 64px;
    bottom: 140px;
    z-index: 10;
    display: flex;
    flex-direction: column;
    justify-content: center;
    gap: 28px;
  }
  .car-slide-index-big {
    font-family: var(--font-en-serif);
    font-size: 108px;
    font-weight: 700;
    line-height: 1;
    color: var(--brand-accent);
    font-variant-numeric: tabular-nums;
  }
  .car-slide-title-bounds {
    height: 170px;
    display: flex;
    align-items: flex-end;
  }
  .car-slide-title {
    font-family: var(--font-bn-display);
    font-size: 56px;
    line-height: 1.24;
    letter-spacing: 0;
    font-weight: 700;
    color: #F8FAFC;
  }
  .car-slide-title[data-lang="EN"] {
    font-family: var(--font-en-serif);
    line-height: 1.14;
  }
  .car-body-rule {
    width: 100%;
    height: 1px;
    background: rgba(255, 255, 255, 0.18);
  }
  .car-slide-body {
    font-family: var(--font-bn-body);
    font-size: 32px;
    line-height: 1.32;
    letter-spacing: 0;
    color: rgba(248, 250, 252, 0.90);
  }
  .car-progress-bar {
    position: absolute;
    left: 64px;
    right: 64px;
    bottom: 92px;
    z-index: 10;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 16px;
  }
  .car-dots {
    display: flex;
    align-items: center;
    gap: 8px;
  }
  .car-dot {
    width: 24px;
    height: 4px;
    background: rgba(255, 255, 255, 0.22);
  }
  .car-dot-active {
    width: 44px;
    background: var(--brand-accent);
  }

  /* Final PR Outro slide */
  .car-pr-outro {
    position: absolute;
    inset: 0;
    z-index: 5;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    padding: 72px 64px 96px 64px;
  }
  .car-pr-top {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding-bottom: 24px;
    border-bottom: 1px solid rgba(255, 255, 255, 0.18);
  }
  .car-pr-center {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 28px;
  }
  .car-pr-logo {
    max-height: 68px;
    width: auto;
    display: block;
  }
  .car-pr-artwork {
    width: 100%;
    height: 420px;
    border-radius: 6px;
    object-fit: cover;
    border: 1px solid rgba(255, 255, 255, 0.18);
    display: block;
  }
  .car-pr-tagline {
    font-family: var(--font-bn-display);
    font-size: 46px;
    line-height: 1.24;
    letter-spacing: 0;
    font-weight: 700;
  }
  .car-pr-cta {
    display: inline-flex;
    align-items: center;
    gap: 10px;
    font-family: var(--font-mono);
    font-size: 18px;
    font-weight: 700;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    padding: 16px 26px;
    border-radius: 4px;
  }
`;

function padTwo(n: number): string {
  return String(n).padStart(2, "0");
}

function renderProgressDots(current: number, total: number): string {
  return Array.from({ length: total }, (_, idx) => {
    const active = idx + 1 === current ? " car-dot-active" : "";
    return `<span class="car-dot${active}"></span>`;
  }).join("");
}

/**
 * Render `ig_carousel_4_5_v2` (4 to 6 1080x1350 slides).
 * Slide 1: Magazine Hook Cover + swipe chevron + 01 / 0N counter
 * Slides 2..N-1: Alternating typographic data-bite & key-takeaway slides
 * Final Slide: Source/Context wrap-up OR Full-Canvas PR Sponsored Native Outro Slide
 */
export function renderIgCarousel4x5Slides(input: IgCarouselAdapterInput): RenderedCarouselSlide[] {
  const { tokens, localFontsCss, brandWordmark, editorial, visualAsset, adDecision } = input;
  const langAttr = editorial.language === "EN" ? "EN" : "BN";
  const bstFormatted = formatBstDisplayTimestamp(editorial.published_timestamp_bst);

  const sourceSlides = editorial.carousel_slides ?? [];
  const middleSlides =
    sourceSlides.length >= 2
      ? sourceSlides.slice(0, Math.min(4, sourceSlides.length))
      : editorial.executive_bullets.map((body, idx) => ({
          index: idx + 1,
          title: idx === 0 ? "মূল বিশ্লেষণ" : "গুরুত্বপূর্ণ তথ্য",
          body,
        }));

  // Total slides clamped cleanly between 4 and 6
  const bodySlides = middleSlides.slice(0, 4);
  const totalSlides = Math.max(4, Math.min(6, bodySlides.length + 2));
  const usePrOutro =
    adDecision.active &&
    adDecision.inventory_format === "CAROUSEL_OUTRO" &&
    input.outroCreative !== undefined;

  const noAdDecision: AdDecisionResult = { active: false, reason: "NO_ELIGIBLE_FLIGHT" };
  const rendered: RenderedCarouselSlide[] = [];

  // Slide 1: Hook Cover
  const slide1Body = `
    <div class="car-bg"></div>
    ${
      visualAsset
        ? `<div class="car-photo-wrap"><img class="car-photo" src="${escapeHtml(visualAsset.asset_url)}" alt="${escapeHtml(visualAsset.alt_text)}" style="object-position:${(visualAsset.focal_point.x * 100).toFixed(1)}% ${(visualAsset.focal_point.y * 100).toFixed(1)}%;" /></div><div class="photo-scrim-5stop"></div>`
        : `<div class="car-bg-alt"></div>`
    }
    <header class="car-top-bar">
      <div class="car-brand"><span class="car-brand-bar"></span><span>${escapeHtml(brandWordmark)}</span></div>
      <span class="car-counter tabular">01 / ${padTwo(totalSlides)}</span>
    </header>
    <section class="car-cover-copy">
      <span class="car-kicker" data-lang="${langAttr}">${escapeHtml(editorial.kicker)}</span>
      <div class="car-headline-bounds">
        <h1
          id="headline-s1"
          class="car-headline"
          data-fit-text="headline-s1"
          data-lang="${langAttr}"
          data-max-font-px="60"
          data-min-font-px="38"
          data-max-height-px="270"
        >${escapeHtml(editorial.headline)}</h1>
      </div>
      <div class="car-swipe-row">
        <span>${escapeHtml(editorial.category)}</span>
        <span class="car-swipe-cta"><span>SWIPE</span>${LUCIDE_ICONS.chevronRight}</span>
      </div>
    </section>
  `;
  rendered.push({
    slideNumber: 1,
    totalSlides,
    kind: "COVER",
    html: renderBaseCardDocument({
      tokens,
      platformSurfaceKey: "ig_carousel_4_5_v2",
      localFontsCss,
      language: editorial.language,
      bodyHtml: slide1Body,
      extraCss: IG_CAROUSEL_CSS,
      adDecision: noAdDecision,
      ...(input.debugSafeZones !== undefined ? { debugSafeZones: input.debugSafeZones } : {}),
      title: `${brandWordmark} · Slide 01`,
    }),
  });

  // Slides 2..N-1: Alternating typographic data-bite & key-takeaway cards
  const middleCount = totalSlides - 2;
  for (let i = 0; i < middleCount; i += 1) {
    const slideNum = i + 2;
    const item = bodySlides[i] ?? {
      index: slideNum,
      title: editorial.kicker,
      body:
        editorial.executive_bullets[i % editorial.executive_bullets.length] ?? editorial.headline,
    };
    const isAlt = i % 2 === 1;
    const bodyHtml = `
      <div class="${isAlt ? "car-bg-alt" : "car-bg"}"></div>
      <header class="car-top-bar">
        <div class="car-brand"><span class="car-brand-bar"></span><span>${escapeHtml(brandWordmark)}</span></div>
        <span class="car-counter tabular">${padTwo(slideNum)} / ${padTwo(totalSlides)}</span>
      </header>
      <section class="car-body-stage">
        <div class="car-slide-index-big tabular">${padTwo(slideNum)}</div>
        <div class="car-slide-title-bounds">
          <h2
            id="slide-title-${slideNum}"
            class="car-slide-title"
            data-fit-text="slide-title-${slideNum}"
            data-lang="${langAttr}"
            data-max-font-px="56"
            data-min-font-px="36"
            data-max-height-px="170"
          >${escapeHtml(item.title)}</h2>
        </div>
        <div class="car-body-rule"></div>
        <p class="car-slide-body" data-lang="${langAttr}">${escapeHtml(item.body)}</p>
      </section>
      <footer class="car-progress-bar">
        <div class="car-dots">${renderProgressDots(slideNum, totalSlides)}</div>
        <span class="car-swipe-cta"><span>NEXT</span>${LUCIDE_ICONS.chevronRight}</span>
      </footer>
    `;
    rendered.push({
      slideNumber: slideNum,
      totalSlides,
      kind: "BODY",
      html: renderBaseCardDocument({
        tokens,
        platformSurfaceKey: "ig_carousel_4_5_v2",
        localFontsCss,
        language: editorial.language,
        bodyHtml,
        extraCss: IG_CAROUSEL_CSS,
        adDecision: noAdDecision,
        ...(input.debugSafeZones !== undefined ? { debugSafeZones: input.debugSafeZones } : {}),
        title: `${brandWordmark} · Slide ${padTwo(slideNum)}`,
      }),
    });
  }

  // Final Slide: Context Wrap-Up OR Full-Canvas PR Sponsored Native Outro
  if (usePrOutro && adDecision.active && input.outroCreative) {
    const outro = input.outroCreative;
    const ink = pickReadableInk(adDecision.surface_tint_hex);
    const ctaInk = pickReadableInk(adDecision.brand_accent_hex);
    const artUrl = outro.productArtworkUrl ?? adDecision.outro_slide_asset_url;
    const outroHtml = `
      <div class="car-pr-outro" style="background:${escapeHtml(adDecision.surface_tint_hex)};color:${ink};">
        <header class="car-pr-top">
          <span style="font-family:var(--font-mono);font-size:15px;font-weight:700;letter-spacing:0.12em;text-transform:uppercase;opacity:0.78;">${escapeHtml(adDecision.lockup_label)} · ${escapeHtml(outro.clientName)}</span>
          <span class="car-counter tabular">${padTwo(totalSlides)} / ${padTwo(totalSlides)}</span>
        </header>
        <div class="car-pr-center">
          <img class="car-pr-logo" src="${escapeHtml(adDecision.resolved_logo_svg_url)}" alt="${escapeHtml(outro.clientName)}" />
          ${artUrl ? `<img class="car-pr-artwork" src="${escapeHtml(artUrl)}" alt="${escapeHtml(outro.clientName)} artwork" />` : ""}
          <h2 class="car-pr-tagline" data-lang="${langAttr}" style="color:${ink};">${escapeHtml(outro.tagline)}</h2>
          <div class="car-pr-cta" style="background:${escapeHtml(adDecision.brand_accent_hex)};color:${ctaInk};">
            <span>${escapeHtml(outro.ctaLabel)}</span>${LUCIDE_ICONS.arrowUpRight}
          </div>
        </div>
        <footer class="car-dots">${renderProgressDots(totalSlides, totalSlides)}</footer>
      </div>
    `;
    rendered.push({
      slideNumber: totalSlides,
      totalSlides,
      kind: "PR_OUTRO",
      html: renderBaseCardDocument({
        tokens,
        platformSurfaceKey: "ig_carousel_4_5_v2",
        localFontsCss,
        language: editorial.language,
        bodyHtml: outroHtml,
        extraCss: IG_CAROUSEL_CSS,
        adDecision: noAdDecision, // Full-canvas outro replaces bottom strip
        ...(input.debugSafeZones !== undefined ? { debugSafeZones: input.debugSafeZones } : {}),
        title: `${brandWordmark} · Slide ${padTwo(totalSlides)} (PR Outro)`,
      }),
    });
  } else {
    const contextHtml = `
      <div class="car-bg"></div>
      <header class="car-top-bar">
        <div class="car-brand"><span class="car-brand-bar"></span><span>${escapeHtml(brandWordmark)}</span></div>
        <span class="car-counter tabular">${padTwo(totalSlides)} / ${padTwo(totalSlides)}</span>
      </header>
      <section class="car-body-stage">
        <div class="car-slide-index-big tabular" style="font-size:28px;letter-spacing:0.14em;font-family:var(--font-mono);text-transform:uppercase;">SOURCES &amp; CONTEXT</div>
        <p class="car-slide-body" data-lang="${langAttr}">${escapeHtml(editorial.caption_text)}</p>
        <div class="car-body-rule"></div>
        <div style="display:flex;flex-direction:column;gap:12px;font-family:var(--font-mono);font-size:18px;color:rgba(248,250,252,0.78);">
          <span style="display:inline-flex;align-items:center;gap:10px;">${LUCIDE_ICONS.source}<span>${escapeHtml(editorial.source_credit)}</span></span>
          <span class="tabular" style="display:inline-flex;align-items:center;gap:10px;">${LUCIDE_ICONS.clock}<span>${escapeHtml(bstFormatted)}</span></span>
        </div>
      </section>
      <footer class="car-progress-bar">
        <div class="car-dots">${renderProgressDots(totalSlides, totalSlides)}</div>
        <span style="font-family:var(--font-mono);font-size:15px;letter-spacing:0.1em;color:rgba(248,250,252,0.7);">${escapeHtml(brandWordmark)}</span>
      </footer>
    `;
    rendered.push({
      slideNumber: totalSlides,
      totalSlides,
      kind: "CONTEXT_OUTRO",
      html: renderBaseCardDocument({
        tokens,
        platformSurfaceKey: "ig_carousel_4_5_v2",
        localFontsCss,
        language: editorial.language,
        bodyHtml: contextHtml,
        extraCss: IG_CAROUSEL_CSS,
        adDecision: noAdDecision,
        ...(input.debugSafeZones !== undefined ? { debugSafeZones: input.debugSafeZones } : {}),
        title: `${brandWordmark} · Slide ${padTwo(totalSlides)} (Sources)`,
      }),
    });
  }

  return rendered;
}
