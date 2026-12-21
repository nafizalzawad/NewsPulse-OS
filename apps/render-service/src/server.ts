import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  AdCreativeKitSchema,
  BrandDesignTokensSchema,
  RenderBatchV2Schema,
  captureErrorEvent,
  type AdCreativeKit,
  type BrandDesignTokens,
  type RenderBatchV2,
} from "@newspulse/shared-contracts";
import Fastify, { type FastifyInstance, type FastifyReply, type FastifyRequest } from "fastify";
import { chromium } from "playwright-core";
import { z } from "zod";
import { ChromiumBrowserPool } from "./browser-pool.js";
import { DEFAULT_FONTS_DIR, buildLocalFontsCss, loadFontManifest } from "./fonts-css.js";
import { createR2Uploader, type RenderUploader } from "./r2-uploader.js";
import { renderBatchV2, renderPreviewMatrix } from "./render-batch.js";
import { TypographyOverflowError } from "./text-fitter.js";

const RenderBatchEnvelopeSchema = z
  .object({
    batch: RenderBatchV2Schema,
    org_id: z.string().min(1).max(120).optional(),
    brand_slug: z.string().min(1).max(120).optional(),
    brand_wordmark: z.string().min(1).max(120).optional(),
    tokens: BrandDesignTokensSchema.optional(),
    creative_kits: z.record(AdCreativeKitSchema).optional(),
    generate_pdf: z.boolean().optional(),
    image_quality: z.number().int().min(50).max(100).optional(),
  })
  .strict();

export interface RenderServerOptions {
  internalServiceKey?: string;
  fontsDir?: string;
  fontsHttpBaseUrl?: string;
  pool?: ChromiumBrowserPool;
  uploader?: RenderUploader;
  localStorageDir?: string;
  logger?: boolean;
}

interface ParsedRequestPayload {
  batch: RenderBatchV2;
  orgId?: string;
  brandSlug?: string;
  brandWordmark?: string;
  tokens?: BrandDesignTokens;
  creativeKits?: Record<string, AdCreativeKit>;
  generatePdf?: boolean;
  imageQuality?: number;
}

function constantTimeKeyMatch(provided: string | undefined, expected: string): boolean {
  if (!provided || !expected) return false;
  const a = Buffer.from(provided, "utf8");
  const b = Buffer.from(expected, "utf8");
  if (a.byteLength !== b.byteLength) return false;
  return crypto.timingSafeEqual(a, b);
}

function parseBatchOrEnvelope(rawBody: unknown): ParsedRequestPayload {
  if (typeof rawBody === "object" && rawBody !== null && "batch" in rawBody) {
    const env = RenderBatchEnvelopeSchema.parse(rawBody);
    return {
      batch: env.batch,
      ...(env.org_id !== undefined ? { orgId: env.org_id } : {}),
      ...(env.brand_slug !== undefined ? { brandSlug: env.brand_slug } : {}),
      ...(env.brand_wordmark !== undefined ? { brandWordmark: env.brand_wordmark } : {}),
      ...(env.tokens !== undefined ? { tokens: env.tokens } : {}),
      ...(env.creative_kits !== undefined ? { creativeKits: env.creative_kits } : {}),
      ...(env.generate_pdf !== undefined ? { generatePdf: env.generate_pdf } : {}),
      ...(env.image_quality !== undefined ? { imageQuality: env.image_quality } : {}),
    };
  }
  return { batch: RenderBatchV2Schema.parse(rawBody) };
}

function getFontMimeType(filePath: string): string {
  const ext = path.extname(filePath).toLowerCase();
  if (ext === ".woff2") return "font/woff2";
  if (ext === ".otf") return "font/otf";
  if (ext === ".ttf") return "font/ttf";
  if (ext === ".jpg" || ext === ".jpeg") return "image/jpeg";
  if (ext === ".png") return "image/png";
  if (ext === ".pdf") return "application/pdf";
  return "application/octet-stream";
}

/**
 * Construct the Fastify internal HTTP server secured by `X-Internal-Service-Key`.
 */
export function buildRenderServer(options: RenderServerOptions = {}): FastifyInstance {
  const fontsDir = options.fontsDir ?? process.env["NEWSPULSE_FONTS_DIR"] ?? DEFAULT_FONTS_DIR;
  const internalKey =
    options.internalServiceKey ?? process.env["RENDER_INTERNAL_SERVICE_KEY"] ?? "";
  const localStorageDir = path.resolve(
    options.localStorageDir ?? process.env["LOCAL_STORAGE_DIR"] ?? "/tmp/newspulse-renders",
  );
  const pool =
    options.pool ??
    new ChromiumBrowserPool({
      maxConcurrentRenders: Number.parseInt(process.env["MAX_CONCURRENT_RENDERS"] ?? "2", 10),
      noSandbox: process.env["RENDER_NO_SANDBOX"] === "1",
    });
  const uploader = options.uploader ?? createR2Uploader({ localStorageDir });

  const fontsHttpBaseUrl =
    options.fontsHttpBaseUrl ?? `http://127.0.0.1:${process.env["PORT"] ?? "4010"}/fonts`;
  let cachedFontsCss: string | null = null;
  const getLocalFontsCss = (): string => {
    if (cachedFontsCss === null) {
      try {
        cachedFontsCss = buildLocalFontsCss({ fontsDir, httpBaseUrl: fontsHttpBaseUrl });
      } catch {
        cachedFontsCss = "";
      }
    }
    return cachedFontsCss;
  };

  const app = Fastify({
    logger: options.logger ?? false,
    bodyLimit: 10 * 1024 * 1024,
  });

  const requireServiceKey = async (req: FastifyRequest, reply: FastifyReply): Promise<void> => {
    const headerVal = req.headers["x-internal-service-key"];
    const provided = Array.isArray(headerVal) ? headerVal[0] : headerVal;
    if (!internalKey || !constantTimeKeyMatch(provided, internalKey)) {
      await reply
        .code(401)
        .send({ error: "UNAUTHORIZED", message: "Invalid X-Internal-Service-Key" });
    }
  };

  app.get("/health", async (_req, reply) => {
    let fontCount = 0;
    let banglaFamilies: string[] = [];
    let fontsReady: boolean;
    try {
      const manifest = loadFontManifest(fontsDir);
      fontCount = manifest.fontCount;
      banglaFamilies = [...new Set(manifest.fonts.filter((f) => f.isBangla).map((f) => f.family))];
      fontsReady = fontCount > 0 && banglaFamilies.length >= 3;
    } catch {
      fontsReady = false;
    }

    let chromiumReady: boolean;
    try {
      chromiumReady = fs.existsSync(chromium.executablePath());
    } catch {
      chromiumReady = false;
    }

    const poolStats = pool.getStats();
    const ok = fontsReady && chromiumReady;
    return reply.code(ok ? 200 : 503).send({
      status: ok ? "ok" : "degraded",
      service: "@newspulse/render-service",
      engine: "playwright-chromium-harfbuzz",
      fontsReady,
      fontCount,
      banglaFamilies,
      chromiumReady,
      rssMb: poolStats.rssMb,
      pool: poolStats,
      storageDriver: uploader.driver,
      timestampUtc: new Date().toISOString(),
    });
  });

  app.get("/fonts/*", async (req, reply) => {
    const params = req.params as { "*": string };
    const safePath = path.resolve(fontsDir, params["*"]);
    if (!safePath.startsWith(path.resolve(fontsDir) + path.sep) || !fs.existsSync(safePath)) {
      return reply.code(404).send({ error: "Font not found" });
    }
    return reply
      .header("Content-Type", getFontMimeType(safePath))
      .header("Access-Control-Allow-Origin", "*")
      .header("Cache-Control", "public, max-age=31536000, immutable")
      .send(fs.createReadStream(safePath));
  });

  if (uploader.driver === "local") {
    app.get("/artifacts/*", async (req, reply) => {
      const params = req.params as { "*": string };
      const safePath = path.resolve(localStorageDir, params["*"]);
      if (!safePath.startsWith(localStorageDir + path.sep) || !fs.existsSync(safePath)) {
        return reply.code(404).send({ error: "Artifact not found" });
      }
      return reply
        .header("Content-Type", getFontMimeType(safePath))
        .header("Cache-Control", "public, max-age=31536000, immutable")
        .send(fs.createReadStream(safePath));
    });
  }

  app.post("/v2/render-batch", { preHandler: requireServiceKey }, async (req, reply) => {
    let parsed: ParsedRequestPayload;
    try {
      parsed = parseBatchOrEnvelope(req.body);
    } catch (err: unknown) {
      if (err instanceof z.ZodError) {
        return reply.code(400).send({
          error: "INVALID_RENDER_BATCH_PAYLOAD",
          issues: err.issues,
        });
      }
      throw err;
    }

    try {
      const result = await renderBatchV2({
        batch: parsed.batch,
        pool,
        uploader,
        localFontsCss: getLocalFontsCss(),
        ...(parsed.orgId !== undefined ? { orgId: parsed.orgId } : {}),
        ...(parsed.brandSlug !== undefined ? { brandSlug: parsed.brandSlug } : {}),
        ...(parsed.brandWordmark !== undefined ? { brandWordmark: parsed.brandWordmark } : {}),
        ...(parsed.tokens !== undefined ? { tokens: parsed.tokens } : {}),
        ...(parsed.creativeKits !== undefined ? { creativeKits: parsed.creativeKits } : {}),
        ...(parsed.generatePdf !== undefined ? { generatePdf: parsed.generatePdf } : {}),
        ...(parsed.imageQuality !== undefined ? { imageQuality: parsed.imageQuality } : {}),
      });
      return reply.code(200).send(result);
    } catch (err: unknown) {
      if (err instanceof TypographyOverflowError) {
        return reply.code(422).send({
          error: "TEXT_OVERFLOW_AT_MIN_FONT",
          elementId: err.elementId,
          overflowPx: err.overflowPx,
          finalFontSizePx: err.finalFontSizePx,
          message: err.message,
        });
      }
      throw err;
    }
  });

  app.post("/v2/preview", { preHandler: requireServiceKey }, async (req, reply) => {
    let parsed: ParsedRequestPayload;
    try {
      parsed = parseBatchOrEnvelope(req.body);
    } catch (err: unknown) {
      if (err instanceof z.ZodError) {
        return reply.code(400).send({
          error: "INVALID_PREVIEW_PAYLOAD",
          issues: err.issues,
        });
      }
      throw err;
    }

    try {
      const result = await renderPreviewMatrix({
        batch: parsed.batch,
        pool,
        localFontsCss: getLocalFontsCss(),
        ...(parsed.brandWordmark !== undefined ? { brandWordmark: parsed.brandWordmark } : {}),
        ...(parsed.tokens !== undefined ? { tokens: parsed.tokens } : {}),
        ...(parsed.creativeKits !== undefined ? { creativeKits: parsed.creativeKits } : {}),
        ...(parsed.imageQuality !== undefined ? { imageQuality: parsed.imageQuality } : {}),
      });
      return reply.code(200).send(result);
    } catch (err: unknown) {
      if (err instanceof TypographyOverflowError) {
        return reply.code(422).send({
          error: "TEXT_OVERFLOW_AT_MIN_FONT",
          elementId: err.elementId,
          overflowPx: err.overflowPx,
          finalFontSizePx: err.finalFontSizePx,
          message: err.message,
        });
      }
      throw err;
    }
  });

  const RenderPdfBodySchema = z
    .object({
      html: z
        .string()
        .min(20)
        .max(8 * 1024 * 1024),
      landscape: z.boolean().optional(),
    })
    .strict();

  app.post("/v2/render-pdf", { preHandler: requireServiceKey }, async (req, reply) => {
    let parsedPdf;
    try {
      parsedPdf = RenderPdfBodySchema.parse(req.body);
    } catch (err: unknown) {
      if (err instanceof z.ZodError) {
        return reply.code(400).send({ error: "INVALID_PDF_PAYLOAD", issues: err.issues });
      }
      throw err;
    }

    const fontsCss = getLocalFontsCss();
    const htmlWithFonts = parsedPdf.html.includes("</head>")
      ? parsedPdf.html.replace("</head>", `<style>${fontsCss}</style></head>`)
      : `<style>${fontsCss}</style>${parsedPdf.html}`;

    const pdfBuffer = await pool.withContext(async ({ page }) => {
      await page.setContent(htmlWithFonts, { waitUntil: "domcontentloaded" });
      await page.evaluate("document.fonts.ready");
      const raw = await page.pdf({
        format: "A4",
        landscape: parsedPdf.landscape ?? true,
        printBackground: true,
        margin: { top: "10mm", right: "10mm", bottom: "10mm", left: "10mm" },
      });
      return Buffer.isBuffer(raw) ? raw : Buffer.from(raw);
    });

    return reply
      .code(200)
      .header("Content-Type", "application/pdf")
      .header("Cache-Control", "no-store")
      .send(pdfBuffer);
  });

  app.addHook("onError", async (req, _reply, error) => {
    await captureErrorEvent({
      service: "@newspulse/render-service",
      severity: "ERROR",
      error,
      tags: { method: req.method, route: req.url },
    });
  });

  app.addHook("onClose", async () => {
    if (!options.pool) {
      await pool.close();
    }
  });

  return app;
}

const isDirectEntry =
  process.argv[1] !== undefined &&
  path.resolve(fileURLToPath(import.meta.url)) === path.resolve(process.argv[1]);

if (isDirectEntry) {
  const port = Number.parseInt(process.env["PORT"] ?? "4010", 10);
  const host = process.env["HOST"] ?? "0.0.0.0";
  const server = buildRenderServer({ logger: false });
  server
    .listen({ port, host })
    .then(() => {
      console.warn(`[render-service] Fastify listening on http://${host}:${port}`);
    })
    .catch((err: unknown) => {
      console.error("[render-service] Failed to start server:", err);
      process.exit(1);
    });
}
