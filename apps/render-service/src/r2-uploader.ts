import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import type { PlatformAdapterId } from "@newspulse/shared-contracts";

export type StorageDriver = "r2" | "local";
export type RenderMimeType = "image/jpeg" | "image/png" | "application/pdf";

export interface BuildRenderKeyInput {
  orgId: string;
  brandSlug: string;
  dateUtc?: Date;
  clusterId: string;
  platform: string;
  adapterId: PlatformAdapterId | string;
  contentHash: string;
  ext: "jpg" | "png" | "pdf";
}

export interface UploadRenderAssetInput {
  orgId: string;
  brandSlug: string;
  clusterId: string;
  adapterId: PlatformAdapterId;
  buffer: Buffer;
  contentType: RenderMimeType;
  width: number;
  height: number;
  dateUtc?: Date;
  slideSuffix?: string;
}

export interface UploadedRenderAsset {
  r2Key: string;
  publicUrl: string;
  sha256Hash: string;
  byteSize: number;
  width: number;
  height: number;
  contentType: RenderMimeType;
}

export interface S3LikeClient {
  send(command: PutObjectCommand): Promise<unknown>;
}

export interface R2UploaderOptions {
  driver?: StorageDriver;
  accountId?: string;
  accessKeyId?: string;
  secretAccessKey?: string;
  bucketName?: string;
  publicBaseUrl?: string;
  localStorageDir?: string;
  localPublicBaseUrl?: string;
  s3Client?: S3LikeClient;
}

export interface RenderUploader {
  readonly driver: StorageDriver;
  upload(input: UploadRenderAssetInput): Promise<UploadedRenderAsset>;
}

const IMMUTABLE_CACHE_CONTROL = "public, max-age=31536000, immutable";
const SEGMENT_SANITIZE_RE = /[^a-zA-Z0-9._-]+/g;

function sanitizeSegment(raw: string, fallback: string): string {
  const cleaned = raw
    .trim()
    .replace(SEGMENT_SANITIZE_RE, "-")
    .replace(/^-+|-+$/g, "");
  return cleaned || fallback;
}

/**
 * Full 64-char SHA-256 hex digest for content addressing and immutable ledger verification.
 */
export function computeSha256Hex(buffer: Buffer): string {
  return crypto.createHash("sha256").update(buffer).digest("hex");
}

/**
 * Map a canonical `PlatformAdapterId` to its concise platform prefix for R2 object keys.
 */
export function mapAdapterToPlatform(adapterId: PlatformAdapterId | string): string {
  if (adapterId.startsWith("ig_")) return "instagram";
  if (adapterId.startsWith("fb_")) return "facebook";
  if (adapterId.startsWith("li_")) return "linkedin";
  if (adapterId.startsWith("x_")) return "x";
  if (adapterId.startsWith("story_")) return "stories";
  if (adapterId.startsWith("telegram_")) return "telegram";
  return sanitizeSegment(adapterId.split("_")[0] ?? "render", "render");
}

function extFromContentType(contentType: RenderMimeType): "jpg" | "png" | "pdf" {
  if (contentType === "image/png") return "png";
  if (contentType === "application/pdf") return "pdf";
  return "jpg";
}

/**
 * Build deterministic content-addressed Cloudflare R2 object key:
 * `renders/{org_id}/{brand_slug}/{yyyy}/{mm}/{cluster_id}/{platform}_{adapter_id}_{content_hash}.{ext}`
 */
export function buildRenderObjectKey(input: BuildRenderKeyInput): string {
  const date = input.dateUtc ?? new Date();
  const yyyy = String(date.getUTCFullYear());
  const mm = String(date.getUTCMonth() + 1).padStart(2, "0");
  const orgId = sanitizeSegment(input.orgId, "default-org");
  const brandSlug = sanitizeSegment(input.brandSlug, "default-brand");
  const clusterId = sanitizeSegment(input.clusterId, "cluster");
  const platform = sanitizeSegment(input.platform, "render");
  const adapterId = sanitizeSegment(input.adapterId, "adapter");
  const shortHash = sanitizeSegment(input.contentHash.slice(0, 16), "0000000000000000");

  return `renders/${orgId}/${brandSlug}/${yyyy}/${mm}/${clusterId}/${platform}_${adapterId}_${shortHash}.${input.ext}`;
}

function joinBaseUrl(baseUrl: string, key: string): string {
  return `${baseUrl.replace(/\/+$/, "")}/${key.replace(/^\/+/, "")}`;
}

/**
 * Create a content-addressed Cloudflare R2 uploader (S3-compatible API) or an
 * offline local filesystem adapter (`STORAGE_DRIVER=local`) for CI & unit tests.
 */
export function createR2Uploader(options: R2UploaderOptions = {}): RenderUploader {
  const envDriver = (process.env["STORAGE_DRIVER"] ?? "").toLowerCase();
  const driver: StorageDriver =
    options.driver ?? (envDriver === "r2" || envDriver === "local" ? envDriver : "local");

  if (driver === "local") {
    const localDir = path.resolve(
      options.localStorageDir ?? process.env["LOCAL_STORAGE_DIR"] ?? "/tmp/newspulse-renders",
    );
    const localPublicBase = (
      options.localPublicBaseUrl ??
      process.env["LOCAL_PUBLIC_BASE_URL"] ??
      `http://127.0.0.1:${process.env["PORT"] ?? "4010"}/artifacts`
    ).replace(/\/+$/, "");

    return {
      driver: "local",
      async upload(input: UploadRenderAssetInput): Promise<UploadedRenderAsset> {
        const sha256Hash = computeSha256Hex(input.buffer);
        const adapterToken = input.slideSuffix
          ? `${input.adapterId}_${sanitizeSegment(input.slideSuffix, "s")}`
          : input.adapterId;
        const r2Key = buildRenderObjectKey({
          orgId: input.orgId,
          brandSlug: input.brandSlug,
          ...(input.dateUtc ? { dateUtc: input.dateUtc } : {}),
          clusterId: input.clusterId,
          platform: mapAdapterToPlatform(input.adapterId),
          adapterId: adapterToken,
          contentHash: sha256Hash,
          ext: extFromContentType(input.contentType),
        });

        const destination = path.resolve(localDir, r2Key);
        if (!destination.startsWith(localDir + path.sep)) {
          throw new Error(`Refusing unsafe local storage path for key "${r2Key}"`);
        }

        fs.mkdirSync(path.dirname(destination), { recursive: true });
        if (!fs.existsSync(destination)) {
          fs.writeFileSync(destination, input.buffer);
        }

        return {
          r2Key,
          publicUrl: joinBaseUrl(localPublicBase, r2Key),
          sha256Hash,
          byteSize: input.buffer.byteLength,
          width: input.width,
          height: input.height,
          contentType: input.contentType,
        };
      },
    };
  }

  const accountId = options.accountId ?? process.env["R2_ACCOUNT_ID"] ?? "";
  const accessKeyId = options.accessKeyId ?? process.env["R2_ACCESS_KEY_ID"] ?? "";
  const secretAccessKey = options.secretAccessKey ?? process.env["R2_SECRET_ACCESS_KEY"] ?? "";
  const bucketName = options.bucketName ?? process.env["R2_BUCKET_NAME"] ?? "";
  const publicBaseUrl = options.publicBaseUrl ?? process.env["R2_PUBLIC_BASE_URL"] ?? "";

  if (!bucketName || !publicBaseUrl) {
    throw new Error("R2 uploader requires R2_BUCKET_NAME and R2_PUBLIC_BASE_URL");
  }
  if (!options.s3Client && (!accountId || !accessKeyId || !secretAccessKey)) {
    throw new Error(
      "R2 uploader requires R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, and R2_SECRET_ACCESS_KEY",
    );
  }

  const client: S3LikeClient =
    options.s3Client ??
    new S3Client({
      region: "auto",
      endpoint: `https://${accountId}.r2.cloudflarestorage.com`,
      credentials: { accessKeyId, secretAccessKey },
    });

  return {
    driver: "r2",
    async upload(input: UploadRenderAssetInput): Promise<UploadedRenderAsset> {
      const sha256Hash = computeSha256Hex(input.buffer);
      const adapterToken = input.slideSuffix
        ? `${input.adapterId}_${sanitizeSegment(input.slideSuffix, "s")}`
        : input.adapterId;
      const r2Key = buildRenderObjectKey({
        orgId: input.orgId,
        brandSlug: input.brandSlug,
        ...(input.dateUtc ? { dateUtc: input.dateUtc } : {}),
        clusterId: input.clusterId,
        platform: mapAdapterToPlatform(input.adapterId),
        adapterId: adapterToken,
        contentHash: sha256Hash,
        ext: extFromContentType(input.contentType),
      });

      const cmd = new PutObjectCommand({
        Bucket: bucketName,
        Key: r2Key,
        Body: input.buffer,
        ContentType: input.contentType,
        CacheControl: IMMUTABLE_CACHE_CONTROL,
      });

      await client.send(cmd);

      return {
        r2Key,
        publicUrl: joinBaseUrl(publicBaseUrl, r2Key),
        sha256Hash,
        byteSize: input.buffer.byteLength,
        width: input.width,
        height: input.height,
        contentType: input.contentType,
      };
    },
  };
}
