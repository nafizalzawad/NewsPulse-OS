import type { Page } from "playwright-core";

export interface FitTextElementResult {
  ok: boolean;
  reason?: "OVERFLOW" | "BANGLA_LETTER_SPACING" | "BANGLA_LINE_HEIGHT";
  elementId: string;
  finalFontSizePx: number;
  minFontSizePx: number;
  maxFontSizePx: number;
  maxHeightPx: number;
  scrollHeightPx: number;
  overflowPx: number;
  letterSpacingPx?: number;
  lineHeightRatio?: number;
}

export interface FitTextBatchResult {
  ok: boolean;
  results: FitTextElementResult[];
}

export class TypographyOverflowError extends Error {
  public readonly elementId: string;
  public readonly overflowPx: number;
  public readonly finalFontSizePx: number;
  public readonly minFontSizePx: number;
  public readonly maxHeightPx: number;
  public readonly reason: string;

  constructor(detail: FitTextElementResult) {
    super(
      `[TypographyOverflowError] element="${detail.elementId}" reason=${detail.reason ?? "OVERFLOW"} overflowPx=${detail.overflowPx} finalFontSizePx=${detail.finalFontSizePx} maxHeightPx=${detail.maxHeightPx}`,
    );
    this.name = "TypographyOverflowError";
    this.elementId = detail.elementId;
    this.overflowPx = detail.overflowPx;
    this.finalFontSizePx = detail.finalFontSizePx;
    this.minFontSizePx = detail.minFontSizePx;
    this.maxHeightPx = detail.maxHeightPx;
    this.reason = detail.reason ?? "OVERFLOW";
  }
}

/**
 * Pure browser-injectable script executed via `page.evaluate()` strictly AFTER
 * CSS Grid `--ad-slot-h` has been applied AND `await document.fonts.ready` has resolved.
 *
 * Enforces:
 * - Zero letter-spacing on Bangla (`[data-lang="BN"]`) elements
 * - Line-height ratio within [1.18, 1.32] on Bangla elements
 * - Binary search between data-max-font-px and data-min-font-px
 * - Hard overflow failure reporting (never silent clipping)
 */
export const FIT_TEXT_SCRIPT = `(() => {
  const nodes = Array.from(document.querySelectorAll('[data-fit-text]'));
  const results = [];

  for (let i = 0; i < nodes.length; i++) {
    const el = nodes[i];
    const elementId = el.id || el.getAttribute('data-fit-text') || ('fit-el-' + i);
    const maxFontPx = Number.parseFloat(el.getAttribute('data-max-font-px') || '64');
    const minFontPx = Number.parseFloat(el.getAttribute('data-min-font-px') || '38');
    const langAttr = (el.getAttribute('data-lang') || el.closest('[data-lang]')?.getAttribute('data-lang') || '').toUpperCase();
    const isBangla = langAttr === 'BN' || langAttr === 'BILINGUAL';

    const parent = el.parentElement;
    const parentStyle = parent ? getComputedStyle(parent) : null;
    const parentPadBottom = parentStyle ? Number.parseFloat(parentStyle.paddingBottom || '0') : 0;
    const parentRect = parent ? parent.getBoundingClientRect() : null;
    const safeBottom = parentRect ? (parentRect.bottom - parentPadBottom) : Number.POSITIVE_INFINITY;

    const explicitMaxHeight = el.getAttribute('data-max-height-px');
    const parentContentHeight = parent
      ? (parent.clientHeight - Number.parseFloat(parentStyle.paddingTop || '0') - parentPadBottom)
      : Number.POSITIVE_INFINITY;
    const maxHeightPx = explicitMaxHeight
      ? Number.parseFloat(explicitMaxHeight)
      : Math.max(0, Math.min(parentContentHeight, Number.POSITIVE_INFINITY));

    const checkMetrics = (sizePx) => {
      el.style.fontSize = sizePx + 'px';
      const rect = el.getBoundingClientRect();
      const scrollH = el.scrollHeight;
      const overflowsHeight = scrollH > maxHeightPx + 0.5;
      const overflowsBottom = rect.bottom > safeBottom + 0.5;
      const overflowPx = Math.max(
        0,
        Math.ceil(Math.max(scrollH - maxHeightPx, rect.bottom - safeBottom)),
      );
      return {
        fits: !overflowsHeight && !overflowsBottom,
        scrollH,
        overflowPx,
      };
    };

    // Check Bangla typographic safety invariants BEFORE binary search
    const computed = getComputedStyle(el);
    if (isBangla) {
      const lsRaw = computed.letterSpacing;
      const lsPx = lsRaw === 'normal' ? 0 : Number.parseFloat(lsRaw);
      if (!Number.isFinite(lsPx) || Math.abs(lsPx) > 0.01) {
        results.push({
          ok: false,
          reason: 'BANGLA_LETTER_SPACING',
          elementId,
          finalFontSizePx: Number.parseFloat(computed.fontSize),
          minFontSizePx: minFontPx,
          maxFontSizePx: maxFontPx,
          maxHeightPx,
          scrollHeightPx: el.scrollHeight,
          overflowPx: 0,
          letterSpacingPx: lsPx,
        });
        continue;
      }

      const fsVal = Number.parseFloat(computed.fontSize || String(maxFontPx));
      const lhRaw = computed.lineHeight;
      const lhVal = lhRaw === 'normal' ? fsVal * 1.25 : Number.parseFloat(lhRaw);
      const ratio = fsVal > 0 ? lhVal / fsVal : 0;
      if (ratio < 1.18 - 0.005 || ratio > 1.32 + 0.005) {
        results.push({
          ok: false,
          reason: 'BANGLA_LINE_HEIGHT',
          elementId,
          finalFontSizePx: fsVal,
          minFontSizePx: minFontPx,
          maxFontSizePx: maxFontPx,
          maxHeightPx,
          scrollHeightPx: el.scrollHeight,
          overflowPx: 0,
          lineHeightRatio: Number(ratio.toFixed(3)),
        });
        continue;
      }
    }

    // Fast path: try maxFontPx first
    const atMax = checkMetrics(maxFontPx);
    if (atMax.fits) {
      results.push({
        ok: true,
        elementId,
        finalFontSizePx: maxFontPx,
        minFontSizePx: minFontPx,
        maxFontSizePx: maxFontPx,
        maxHeightPx,
        scrollHeightPx: atMax.scrollH,
        overflowPx: 0,
      });
      continue;
    }

    // Check lower bound — fail hard if still overflowing at minFontPx
    const atMin = checkMetrics(minFontPx);
    if (!atMin.fits) {
      results.push({
        ok: false,
        reason: 'OVERFLOW',
        elementId,
        finalFontSizePx: minFontPx,
        minFontSizePx: minFontPx,
        maxFontSizePx: maxFontPx,
        maxHeightPx,
        scrollHeightPx: atMin.scrollH,
        overflowPx: atMin.overflowPx,
      });
      continue;
    }

    // Binary search largest fitting fontSize with 0.5px precision
    let lo = minFontPx;
    let hi = maxFontPx;
    let best = minFontPx;
    while (hi - lo > 0.5) {
      const mid = Math.floor(((lo + hi) / 2) * 2) / 2;
      const probe = checkMetrics(mid);
      if (probe.fits) {
        best = mid;
        lo = mid;
      } else {
        hi = mid;
      }
    }
    const finalProbe = checkMetrics(best);
    results.push({
      ok: finalProbe.fits,
      elementId,
      finalFontSizePx: best,
      minFontSizePx: minFontPx,
      maxFontSizePx: maxFontPx,
      maxHeightPx,
      scrollHeightPx: finalProbe.scrollH,
      overflowPx: finalProbe.overflowPx,
    });
  }

  return {
    ok: results.every((r) => r.ok),
    results,
  };
})()`;

/**
 * Execute font readiness gate + deterministic text fitting inside Playwright Page.
 * Throws TypographyOverflowError if any element overflows at minFontSizePx or violates
 * Bangla typographic invariants.
 */
export async function fitTextInPage(page: Page): Promise<FitTextBatchResult> {
  await page.evaluate("document.fonts.ready");

  const batch = (await page.evaluate(FIT_TEXT_SCRIPT)) as FitTextBatchResult;
  const firstFailure = batch.results.find((r) => !r.ok);
  if (firstFailure) {
    throw new TypographyOverflowError(firstFailure);
  }
  return batch;
}
