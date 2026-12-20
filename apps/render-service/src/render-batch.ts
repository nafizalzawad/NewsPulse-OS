import {
  businessPulseBdTokens,
  dhakaMorningLightTokens,
  getAdapterEntry,
  renderIgCarousel4x5Slides,
  renderLiEditorialPaper4x5Html,
  renderLiPdfDeckSlides,
} from "@newspulse/design-tokens";
import type {
  AdCreativeKit,
  BrandDesignTokens,
  PlatformAdapterId,
  PlatformTarget,
  RenderBatchV2,
} from "@newspulse/shared-contracts";
import type { ChromiumBrowserPool } from "./browser-pool.js";
import type { RenderUploader, UploadedRenderAsset } from "./r2-uploader.js";
import { fitTextInPage } from "./text-fitter.js";

export interface RenderCardTelemetry {
  renderDurationMs: number;
  finalHeadlineFontSizePx: number | null;
  adActive: boolean;
  adFlightId: string | null;
  verifiedHash: string;
}

export interface RenderedSlideAsset {
  slideNumber: number;
  kind: string;
  asset: UploadedRenderAsset;
  telemetry: RenderCardTelemetry;
}

export interface RenderedPlatformResult {
  adapterId: PlatformAdapterId;
  width: number;
  height: number;
  primaryAsset: UploadedRenderAsset;
  slides?: RenderedSlideAsset[];
  pdfAsset?: UploadedRenderAsset;
  telemetry: RenderCardTelemetry;
}

export interface RenderBatchOrchestratorResult {
  renderBatchId: string;
  clusterId: string;
  brandId: string;
  brandSlug: string;
  tokenVersion: string;
  totalCardsRendered: number;
  totalDurationMs: number;
  averageDurationMsPerCard: number;
  results: RenderedPlatformResult[];
}

export interface RenderBatchOptions {
  batch: RenderBatchV2;
  pool: ChromiumBrowserPool;
  uploader: RenderUploader;
  localFontsCss: string;
  orgId?: string;
  brandSlug?: string;
  brandWordmark?: string;
  tokens?: BrandDesignTokens;
  creativeKits?: Record<string, AdCreativeKit>;
  generatePdf?: boolean;
  imageQuality?: number;
  dateUtc?: Date;
}

export interface RenderPreviewOptions {
  batch: RenderBatchV2;
  pool: ChromiumBrowserPool;
  localFontsCss: string;
  brandWordmark?: string;
  tokens?: BrandDesignTokens;
  creativeKits?: Record<string, AdCreativeKit>;
  imageQuality?: number;
}

export interface PreviewPlatformItem {
  adapterId: PlatformAdapterId;
  width: number;
  height: number;
  contentType: "image/jpeg";
  base64Data: string;
  dataUrl: string;
  telemetry: RenderCardTelemetry;
}

export interface RenderPreviewResult {
  renderBatchId: string;
  tokenVersion: string;
  totalDurationMs: number;
  previews: PreviewPlatformItem[];
}

const DEFAULT_JPEG_QUALITY = 92;

function resolveBrandTokens(
  explicitTokens: BrandDesignTokens | undefined,
  requestedVersion: string,
): BrandDesignTokens {
  if (explicitTokens) {
    return explicitTokens;
  }
  if (requestedVersion === dhakaMorningLightTokens.token_version) {
    return dhakaMorningLightTokens;
  }
  return businessPulseBdTokens;
}

function resolveCreativeKit(
  target: PlatformTarget,
  kits: Record<string, AdCreativeKit> | undefined,
): AdCreativeKit | undefined {
  if (!kits || !target.ad_decision.active) return undefined;
  return kits[target.ad_decision.creative_kit_id];
}

function extractHeadlineFontSize(
  results: Array<{ elementId: string; finalFontSizePx: number }>,
): number | null {
  const headline = results.find((r) => r.elementId === "headline");
  if (headline) return headline.finalFontSizePx;
  return results[0]?.finalFontSizePx ?? null;
}

async function renderSingleHtmlToJpeg(
  pool: ChromiumBrowserPool,
  html: string,
  width: number,
  height: number,
  quality: number,
): Promise<{ buffer: Buffer; renderDurationMs: number; finalHeadlineFontSizePx: number | null }> {
  const t0 = performance.now();
  return pool.withContext(async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.setContent(html, { waitUntil: "domcontentloaded" });
    const fit = await fitTextInPage(page);
    const raw = await page.screenshot({
      type: "jpeg",
      quality,
      scale: "css",
      clip: { x: 0, y: 0, width, height },
    });
    const buffer = Buffer.isBuffer(raw) ? raw : Buffer.from(raw);
    return {
      buffer,
      renderDurationMs: Math.round(performance.now() - t0),
      finalHeadlineFontSizePx: extractHeadlineFontSize(fit.results),
    };
  });
}

function buildMultiPagePdfDocument(
  slidesHtml: string[],
  widthPx: number,
  heightPx: number,
): string {
  const firstStyleMatch = /<style>([\s\S]*?)<\/style>/i.exec(slidesHtml[0] ?? "");
  const sharedCss = firstStyleMatch?.[1] ?? "";
  const pages = slidesHtml
    .map((html) => {
      const bodyMatch = /<body[^>]*>([\s\S]*?)<\/body>/i.exec(html);
      const inner = bodyMatch?.[1] ?? "";
      return `<section class="pdf-page">${inner}</section>`;
    })
    .join("\n");

  return `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <style>
    ${sharedCss}
    @page { size: ${widthPx}px ${heightPx}px; margin: 0; }
    html, body {
      width: ${widthPx}px;
      height: auto;
      overflow: visible;
      margin: 0;
      padding: 0;
    }
    .pdf-page {
      width: ${widthPx}px;
      height: ${heightPx}px;
      overflow: hidden;
      page-break-after: always;
      break-after: page;
    }
    .pdf-page:last-child {
      page-break-after: auto;
      break-after: auto;
    }
  </style>
</head>
<body>${pages}</body>
</html>`;
}

async function renderHtmlDeckToPdf(
  pool: ChromiumBrowserPool,
  slidesHtml: string[],
  widthPx: number,
  heightPx: number,
): Promise<Buffer> {
  const combinedHtml = buildMultiPagePdfDocument(slidesHtml, widthPx, heightPx);
  return pool.withContext(async ({ page }) => {
    await page.setViewportSize({ width: widthPx, height: heightPx });
    await page.setContent(combinedHtml, { waitUntil: "domcontentloaded" });
    await page.evaluate("document.fonts.ready");
    const pdfBytes = await page.pdf({
      width: `${widthPx}px`,
      height: `${heightPx}px`,
      printBackground: true,
      preferCSSPageSize: true,
      margin: { top: "0px", right: "0px", bottom: "0px", left: "0px" },
    });
    return Buffer.isBuffer(pdfBytes) ? pdfBytes : Buffer.from(pdfBytes);
  });
}

/**
 * Orchestrate a full v2.0 multi-platform render batch through pooled Chromium
 * and upload content-addressed JPEG (and optional LinkedIn PDF) artifacts to R2/local.
 */
export async function renderBatchV2(
  options: RenderBatchOptions,
): Promise<RenderBatchOrchestratorResult> {
  const tBatchStart = performance.now();
  const { batch, pool, uploader, localFontsCss } = options;
  const tokens = resolveBrandTokens(options.tokens, batch.brand_design_tokens_version);
  const orgId = options.orgId ?? batch.brand_id;
  const brandSlug = options.brandSlug ?? tokens.brand_slug;
  const brandWordmark = options.brandWordmark ?? tokens.brand_slug.replace(/-/g, " ").toUpperCase();
  const quality = options.imageQuality ?? DEFAULT_JPEG_QUALITY;
  const dateUtc = options.dateUtc ?? new Date();

  const results: RenderedPlatformResult[] = [];
  let totalCardsRendered = 0;

  for (const target of batch.platform_targets) {
    const entry = getAdapterEntry(target.adapter_id);
    const { widthPx, heightPx } = entry.viewport;
    const creativeKit = resolveCreativeKit(target, options.creativeKits);
    const adActive = target.ad_decision.active;
    const adFlightId = target.ad_decision.active ? target.ad_decision.flight_id : null;

    if (target.adapter_id === "ig_carousel_4_5_v2") {
      const deckSlides = renderIgCarousel4x5Slides({
        tokens,
        localFontsCss,
        brandWordmark,
        editorial: batch.editorial_payload,
        visualAsset: batch.visual_asset,
        adDecision: target.ad_decision,
      });

      const renderedSlides = await Promise.all(
        deckSlides.map(async (slide): Promise<RenderedSlideAsset> => {
          const shot = await renderSingleHtmlToJpeg(pool, slide.html, widthPx, heightPx, quality);
          const asset = await uploader.upload({
            orgId,
            brandSlug,
            clusterId: batch.cluster_id,
            adapterId: target.adapter_id,
            buffer: shot.buffer,
            contentType: "image/jpeg",
            width: widthPx,
            height: heightPx,
            dateUtc,
            slideSuffix: `s${String(slide.slideNumber).padStart(2, "0")}`,
          });
          return {
            slideNumber: slide.slideNumber,
            kind: slide.kind,
            asset,
            telemetry: {
              renderDurationMs: shot.renderDurationMs,
              finalHeadlineFontSizePx: shot.finalHeadlineFontSizePx,
              adActive,
              adFlightId,
              verifiedHash: asset.sha256Hash,
            },
          };
        }),
      );

      renderedSlides.sort((a, b) => a.slideNumber - b.slideNumber);
      const first = renderedSlides[0];
      if (!first) {
        throw new Error("ig_carousel_4_5_v2 produced zero rendered slides");
      }
      totalCardsRendered += renderedSlides.length;

      results.push({
        adapterId: target.adapter_id,
        width: widthPx,
        height: heightPx,
        primaryAsset: first.asset,
        slides: renderedSlides,
        telemetry: first.telemetry,
      });
      continue;
    }

    const html =
      target.adapter_id === "li_editorial_paper_4_5_v2"
        ? renderLiEditorialPaper4x5Html({
            tokens,
            localFontsCss,
            brandWordmark,
            editorial: batch.editorial_payload,
            visualAsset: batch.visual_asset,
            adDecision: target.ad_decision,
            ...(creativeKit ? { creativeKit } : {}),
          })
        : entry.renderHtml({
            tokens,
            localFontsCss,
            brandWordmark,
            editorial: batch.editorial_payload,
            visualAsset: batch.visual_asset,
            adDecision: target.ad_decision,
            ...(creativeKit ? { creativeKit } : {}),
          });

    const shot = await renderSingleHtmlToJpeg(pool, html, widthPx, heightPx, quality);
    const primaryAsset = await uploader.upload({
      orgId,
      brandSlug,
      clusterId: batch.cluster_id,
      adapterId: target.adapter_id,
      buffer: shot.buffer,
      contentType: "image/jpeg",
      width: widthPx,
      height: heightPx,
      dateUtc,
    });
    totalCardsRendered += 1;

    let pdfAsset: UploadedRenderAsset | undefined;
    if (target.adapter_id === "li_editorial_paper_4_5_v2" && options.generatePdf) {
      const pdfSlides = renderLiPdfDeckSlides({
        tokens,
        localFontsCss,
        brandWordmark,
        editorial: batch.editorial_payload,
        visualAsset: batch.visual_asset,
        adDecision: target.ad_decision,
        ...(creativeKit ? { creativeKit } : {}),
      });
      const pdfBuffer = await renderHtmlDeckToPdf(
        pool,
        pdfSlides.map((s) => s.html),
        widthPx,
        heightPx,
      );
      pdfAsset = await uploader.upload({
        orgId,
        brandSlug,
        clusterId: batch.cluster_id,
        adapterId: target.adapter_id,
        buffer: pdfBuffer,
        contentType: "application/pdf",
        width: widthPx,
        height: heightPx,
        dateUtc,
        slideSuffix: "deck",
      });
    }

    results.push({
      adapterId: target.adapter_id,
      width: widthPx,
      height: heightPx,
      primaryAsset,
      ...(pdfAsset ? { pdfAsset } : {}),
      telemetry: {
        renderDurationMs: shot.renderDurationMs,
        finalHeadlineFontSizePx: shot.finalHeadlineFontSizePx,
        adActive,
        adFlightId,
        verifiedHash: primaryAsset.sha256Hash,
      },
    });
  }

  const totalDurationMs = Math.round(performance.now() - tBatchStart);
  const averageDurationMsPerCard =
    totalCardsRendered > 0 ? Math.round(totalDurationMs / totalCardsRendered) : 0;

  return {
    renderBatchId: batch.render_batch_id,
    clusterId: batch.cluster_id,
    brandId: batch.brand_id,
    brandSlug,
    tokenVersion: tokens.token_version,
    totalCardsRendered,
    totalDurationMs,
    averageDurationMsPerCard,
    results,
  };
}

/**
 * Render in-memory base64 JPEG previews (ZERO R2/disk writes) for the Next.js
 * Brand Design DNA Studio's live multi-platform preview matrix.
 */
export async function renderPreviewMatrix(
  options: RenderPreviewOptions,
): Promise<RenderPreviewResult> {
  const tStart = performance.now();
  const { batch, pool, localFontsCss } = options;
  const tokens = resolveBrandTokens(options.tokens, batch.brand_design_tokens_version);
  const brandWordmark = options.brandWordmark ?? tokens.brand_slug.replace(/-/g, " ").toUpperCase();
  const quality = options.imageQuality ?? 88;

  const previews: PreviewPlatformItem[] = [];
  for (const target of batch.platform_targets) {
    const entry = getAdapterEntry(target.adapter_id);
    const { widthPx, heightPx } = entry.viewport;
    const creativeKit = resolveCreativeKit(target, options.creativeKits);
    const html = entry.renderHtml({
      tokens,
      localFontsCss,
      brandWordmark,
      editorial: batch.editorial_payload,
      visualAsset: batch.visual_asset,
      adDecision: target.ad_decision,
      ...(creativeKit ? { creativeKit } : {}),
    });

    const shot = await renderSingleHtmlToJpeg(pool, html, widthPx, heightPx, quality);
    const base64Data = shot.buffer.toString("base64");
    previews.push({
      adapterId: target.adapter_id,
      width: widthPx,
      height: heightPx,
      contentType: "image/jpeg",
      base64Data,
      dataUrl: `data:image/jpeg;base64,${base64Data}`,
      telemetry: {
        renderDurationMs: shot.renderDurationMs,
        finalHeadlineFontSizePx: shot.finalHeadlineFontSizePx,
        adActive: target.ad_decision.active,
        adFlightId: target.ad_decision.active ? target.ad_decision.flight_id : null,
        verifiedHash: "",
      },
    });
  }

  return {
    renderBatchId: batch.render_batch_id,
    tokenVersion: tokens.token_version,
    totalDurationMs: Math.round(performance.now() - tStart),
    previews,
  };
}
