import { z } from "zod";
import {
  HttpsUrlSchema,
  IsoUtcTimestampSchema,
  PlatformAdapterIdSchema,
  UuidSchema,
} from "./common.js";

export const PublishJobSchema = z
  .object({
    publish_job_id: UuidSchema,
    render_batch_id: UuidSchema,
    brand_id: UuidSchema,
    social_account_id: UuidSchema,
    adapter_id: PlatformAdapterIdSchema,
    idempotency_key: z.string().trim().min(12).max(160),
    artifact_urls: z.array(HttpsUrlSchema).min(1).max(10),
    caption_text: z.string().trim().min(1).max(2200),
    scheduled_for_utc: IsoUtcTimestampSchema,
    max_attempts: z.number().int().min(1).max(5),
    status: z.enum(["QUEUED", "PUBLISHING", "PUBLISHED", "FAILED", "PAUSED"]),
  })
  .strict();

export type PublishJob = z.infer<typeof PublishJobSchema>;

export const AnalyticsWindowSchema = z.enum(["+2h", "+24h", "+48h"]);
export type AnalyticsWindow = z.infer<typeof AnalyticsWindowSchema>;

export const AnalyticsSnapshotSchema = z
  .object({
    snapshot_id: UuidSchema,
    publish_job_id: UuidSchema,
    brand_id: UuidSchema,
    adapter_id: PlatformAdapterIdSchema,
    window_label: AnalyticsWindowSchema,
    captured_at_utc: IsoUtcTimestampSchema,
    impressions: z.number().int().min(0),
    reach: z.number().int().min(0),
    likes: z.number().int().min(0),
    comments: z.number().int().min(0),
    shares: z.number().int().min(0),
    saves: z.number().int().min(0),
    clicks: z.number().int().min(0),
  })
  .strict();

export type AnalyticsSnapshot = z.infer<typeof AnalyticsSnapshotSchema>;

export function validatePublishJob(input: unknown): PublishJob {
  return PublishJobSchema.parse(input);
}

export function validateAnalyticsSnapshot(input: unknown): AnalyticsSnapshot {
  return AnalyticsSnapshotSchema.parse(input);
}
