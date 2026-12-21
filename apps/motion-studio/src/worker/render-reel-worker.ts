import { createHash } from "node:crypto";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { bundle } from "@remotion/bundler";
import { renderMedia, selectComposition } from "@remotion/renderer";
import { NewsPulseBriefReelPropsSchema, type NewsPulseBriefReelProps } from "../lib/reel-timing.js";
import { NEWS_PULSE_REEL_COMPOSITION_ID } from "../Root.js";

export const RENDER_MOTION_REEL_QUEUE = "render-motion-reel" as const;
export const MOTION_STUDIO_FLAG_ENV = "ENABLE_MOTION_STUDIO" as const;

export interface RenderMotionReelJobPayload {
  org_id: string;
  brand_slug: string;
  cluster_id: string;
  rendered_at_utc: string;
  reel_props: NewsPulseBriefReelProps;
}

export interface RenderMotionReelResult {
  status: "DISABLED" | "RENDERED";
  reason?: string;
  r2Key?: string;
  publicUrl?: string;
  localPath?: string;
  sha256Hash?: string;
  byteSize?: number;
  width?: number;
  height?: number;
  durationFrames?: number;
}

export function isMotionStudioEnabled(explicit?: boolean): boolean {
  if (typeof explicit === "boolean") return explicit;
  return process.env[MOTION_STUDIO_FLAG_ENV]?.trim().toLowerCase() === "true";
}

/**
 * Deterministic immutable R2 object key under `renders/reels/...`.
 */
export function buildReelR2Key(params: {
  orgId: string;
  brandSlug: string;
  clusterId: string;
  renderedAtUtc: string;
  contentHash: string;
}): string {
  const date = new Date(params.renderedAtUtc);
  const yyyy = String(date.getUTCFullYear());
  const mm = String(date.getUTCMonth() + 1).padStart(2, "0");
  return `renders/reels/${params.orgId}/${params.brandSlug}/${yyyy}/${mm}/${params.clusterId}/${params.contentHash.slice(0, 16)}.mp4`;
}

async function uploadMp4ToStorage(params: {
  localMp4Path: string;
  r2Key: string;
}): Promise<{ publicUrl: string; byteSize: number; sha256Hash: string; localPath?: string }> {
  const bytes = await readFile(params.localMp4Path);
  const sha256Hash = createHash("sha256").update(bytes).digest("hex");

  const driver = (process.env["STORAGE_DRIVER"] ?? "r2").trim().toLowerCase();
  if (driver === "local") {
    const outRoot = process.env["LOCAL_STORAGE_DIR"] ?? path.join(os.tmpdir(), "newspulse-reels");
    const dest = path.join(outRoot, params.r2Key);
    await mkdir(path.dirname(dest), { recursive: true });
    await writeFile(dest, bytes);
    return {
      publicUrl: `https://local-storage.newspulse.invalid/${params.r2Key}`,
      byteSize: bytes.byteLength,
      sha256Hash,
      localPath: dest,
    };
  }

  const accountId = process.env["R2_ACCOUNT_ID"] ?? "";
  const accessKeyId = process.env["R2_ACCESS_KEY_ID"] ?? "";
  const secretAccessKey = process.env["R2_SECRET_ACCESS_KEY"] ?? "";
  const bucket = process.env["R2_BUCKET_NAME"] ?? "";
  const publicBase = (process.env["R2_PUBLIC_BASE_URL"] ?? "").replace(/\/+$/, "");

  const client = new S3Client({
    region: "auto",
    endpoint: `https://${accountId}.r2.cloudflarestorage.com`,
    credentials: { accessKeyId, secretAccessKey },
  });

  await client.send(
    new PutObjectCommand({
      Bucket: bucket,
      Key: params.r2Key,
      Body: bytes,
      ContentType: "video/mp4",
      CacheControl: "public, max-age=31536000, immutable",
    }),
  );

  return {
    publicUrl: `${publicBase}/${params.r2Key}`,
    byteSize: bytes.byteLength,
    sha256Hash,
  };
}

/**
 * BullMQ worker handler for `render-motion-reel`.
 * Feature-flagged off during Solo Beta (`ENABLE_MOTION_STUDIO=false`) so VPS RAM
 * stays dedicated to static HarfBuzz cards.
 */
export async function processRenderMotionReelJob(
  payload: RenderMotionReelJobPayload,
  options: { enabled?: boolean; entryPoint?: string; outputFile?: string } = {},
): Promise<RenderMotionReelResult> {
  if (!isMotionStudioEnabled(options.enabled)) {
    return {
      status: "DISABLED",
      reason: "ENABLE_MOTION_STUDIO is false (Phase 2 feature flag off during Solo Beta)",
    };
  }

  const validatedProps = NewsPulseBriefReelPropsSchema.parse(payload.reel_props);
  const contentHash = createHash("sha256").update(JSON.stringify(validatedProps)).digest("hex");
  const r2Key = buildReelR2Key({
    orgId: payload.org_id,
    brandSlug: payload.brand_slug,
    clusterId: payload.cluster_id,
    renderedAtUtc: payload.rendered_at_utc,
    contentHash,
  });

  const entryPoint = options.entryPoint ?? path.resolve(process.cwd(), "src/remotion-entry.ts");
  const serveUrl = await bundle({
    entryPoint,
    webpackOverride: (currentConfiguration) => ({
      ...currentConfiguration,
      resolve: {
        ...currentConfiguration.resolve,
        extensionAlias: {
          ".js": [".ts", ".tsx", ".js"],
          ".mjs": [".mts", ".mjs"],
          ".cjs": [".cts", ".cjs"],
        },
      },
    }),
  });
  const composition = await selectComposition({
    serveUrl,
    id: NEWS_PULSE_REEL_COMPOSITION_ID,
    inputProps: validatedProps,
  });

  const outputLocation =
    options.outputFile ?? path.join(os.tmpdir(), `newspulse-reel-${contentHash.slice(0, 12)}.mp4`);

  await renderMedia({
    composition,
    serveUrl,
    codec: "h264",
    pixelFormat: "yuv420p",
    outputLocation,
    inputProps: validatedProps,
  });

  const uploaded = await uploadMp4ToStorage({ localMp4Path: outputLocation, r2Key });
  return {
    status: "RENDERED",
    r2Key,
    publicUrl: uploaded.publicUrl,
    ...(uploaded.localPath !== undefined ? { localPath: uploaded.localPath } : {}),
    sha256Hash: uploaded.sha256Hash,
    byteSize: uploaded.byteSize,
    width: composition.width,
    height: composition.height,
    durationFrames: composition.durationInFrames,
  };
}
