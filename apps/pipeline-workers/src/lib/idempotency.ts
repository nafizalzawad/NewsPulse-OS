import crypto from "node:crypto";

/** Strict 35-minute per-brand anti-spam delay between published social posts. */
export const ANTI_SPAM_BRAND_DELAY_MS = 35 * 60 * 1000;

/**
 * Build a deterministic, BullMQ-safe SHA-256 `jobId` (strictly NO colons `:`, because
 * BullMQ v5 reserves colons internally and throws on custom `jobId`s containing `:`).
 *
 * Duplicate feeds, retries, or worker restarts compute the exact same `jobId`,
 * guaranteeing idempotent deduplication across the entire pipeline.
 */
export function makeJobId(stage: string, parts: readonly (string | number | boolean)[]): string {
  const cleanStage = stage
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, "-");
  if (!cleanStage) {
    throw new Error("makeJobId requires a non-empty stage name");
  }
  const canonicalPayload = JSON.stringify([cleanStage, ...parts.map((p) => String(p).trim())]);
  const digest = crypto.createHash("sha256").update(canonicalPayload).digest("hex").slice(0, 32);
  return `${cleanStage}-${digest}`;
}

/**
 * Deterministic Redis key tracking per-brand last-publish timestamp for 35-minute spacing.
 */
export function makeBrandPublishCooldownKey(brandId: string): string {
  const cleanBrand = brandId.trim().replace(/[^a-zA-Z0-9_-]+/g, "-");
  return `publish-cooldown-${cleanBrand}`;
}
