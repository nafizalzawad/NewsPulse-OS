import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { PutObjectCommand } from "@aws-sdk/client-s3";
import { afterEach, describe, expect, it } from "vitest";
import {
  buildRenderObjectKey,
  computeSha256Hex,
  createR2Uploader,
  mapAdapterToPlatform,
} from "./r2-uploader.js";

const tempDirs: string[] = [];

function makeTempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "newspulse-r2-test-"));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir && fs.existsSync(dir)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
});

describe("r2-uploader", () => {
  it("maps every platform adapter ID to its canonical platform prefix", () => {
    expect(mapAdapterToPlatform("ig_magazine_4_5_v2")).toBe("instagram");
    expect(mapAdapterToPlatform("ig_carousel_4_5_v2")).toBe("instagram");
    expect(mapAdapterToPlatform("fb_feed_4_5_v2")).toBe("facebook");
    expect(mapAdapterToPlatform("fb_breaking_1_1_v2")).toBe("facebook");
    expect(mapAdapterToPlatform("li_editorial_paper_4_5_v2")).toBe("linkedin");
    expect(mapAdapterToPlatform("x_split_pane_16_9_v2")).toBe("x");
    expect(mapAdapterToPlatform("story_vertical_9_16_v2")).toBe("stories");
    expect(mapAdapterToPlatform("telegram_card_16_9_v2")).toBe("telegram");
  });

  it("builds deterministic content-addressed object keys", () => {
    const key = buildRenderObjectKey({
      orgId: "org-123",
      brandSlug: "business-pulse-bd",
      dateUtc: new Date("2026-12-20T15:00:00Z"),
      clusterId: "cluster-abc",
      platform: "instagram",
      adapterId: "ig_magazine_4_5_v2",
      contentHash: "abcdef1234567890fedcba9876543210",
      ext: "jpg",
    });
    expect(key).toBe(
      "renders/org-123/business-pulse-bd/2026/12/cluster-abc/instagram_ig_magazine_4_5_v2_abcdef1234567890.jpg",
    );
  });

  it("sends immutable PutObjectCommand parameters to Cloudflare R2 S3 client", async () => {
    const captured: PutObjectCommand[] = [];
    const uploader = createR2Uploader({
      driver: "r2",
      bucketName: "newspulse-media",
      publicBaseUrl: "https://cdn.newspulse.bd/",
      s3Client: {
        async send(cmd: PutObjectCommand) {
          captured.push(cmd);
          return { ETag: '"mock-etag"' };
        },
      },
    });

    const payload = Buffer.from("fake-jpeg-bytes-v2");
    const expectedHash = computeSha256Hex(payload);
    const result = await uploader.upload({
      orgId: "org-1",
      brandSlug: "business-pulse-bd",
      clusterId: "cluster-9",
      adapterId: "x_split_pane_16_9_v2",
      buffer: payload,
      contentType: "image/jpeg",
      width: 1600,
      height: 900,
      dateUtc: new Date("2026-12-20T12:00:00Z"),
    });

    expect(uploader.driver).toBe("r2");
    expect(result.sha256Hash).toBe(expectedHash);
    expect(result.byteSize).toBe(payload.byteLength);
    expect(result.width).toBe(1600);
    expect(result.height).toBe(900);
    expect(result.publicUrl).toBe(`https://cdn.newspulse.bd/${result.r2Key}`);
    expect(captured).toHaveLength(1);
    const input = captured[0]?.input;
    expect(input?.Bucket).toBe("newspulse-media");
    expect(input?.Key).toBe(result.r2Key);
    expect(input?.ContentType).toBe("image/jpeg");
    expect(input?.CacheControl).toBe("public, max-age=31536000, immutable");
  });

  it("supports idempotent local filesystem uploads (STORAGE_DRIVER=local)", async () => {
    const dir = makeTempDir();
    const uploader = createR2Uploader({
      driver: "local",
      localStorageDir: dir,
      localPublicBaseUrl: "http://127.0.0.1:4010/artifacts",
    });

    const buf = Buffer.from("pdf-deck-content");
    const first = await uploader.upload({
      orgId: "org-local",
      brandSlug: "business-pulse-bd",
      clusterId: "cluster-1",
      adapterId: "li_editorial_paper_4_5_v2",
      buffer: buf,
      contentType: "application/pdf",
      width: 1200,
      height: 1500,
      dateUtc: new Date("2026-12-20T00:00:00Z"),
      slideSuffix: "deck",
    });
    const second = await uploader.upload({
      orgId: "org-local",
      brandSlug: "business-pulse-bd",
      clusterId: "cluster-1",
      adapterId: "li_editorial_paper_4_5_v2",
      buffer: buf,
      contentType: "application/pdf",
      width: 1200,
      height: 1500,
      dateUtc: new Date("2026-12-20T00:00:00Z"),
      slideSuffix: "deck",
    });

    expect(first.r2Key).toBe(second.r2Key);
    expect(first.r2Key.endsWith(".pdf")).toBe(true);
    expect(first.publicUrl).toContain("http://127.0.0.1:4010/artifacts/renders/");
    const diskFile = path.join(dir, first.r2Key);
    expect(fs.existsSync(diskFile)).toBe(true);
    expect(fs.readFileSync(diskFile).equals(buf)).toBe(true);
  });

  it("fails closed when R2 driver lacks bucket or credentials", () => {
    expect(() => createR2Uploader({ driver: "r2", bucketName: "", publicBaseUrl: "" })).toThrow(
      /R2_BUCKET_NAME/,
    );
  });
});
