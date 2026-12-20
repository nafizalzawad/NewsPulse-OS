import { z } from "zod";
import { AdDecisionResultSchema } from "./ad-ops.schema.js";
import { HttpsUrlSchema, PlatformAdapterIdSchema, SemverSchema, UuidSchema } from "./common.js";
import { EditorialPayloadSchema } from "./editorial-payload.schema.js";

export const AssetLicenseTierSchema = z.enum([
  "OWNED_ORIGINAL",
  "LICENSED_WIRE",
  "PRESS_RELEASE_VERIFIED",
  "CC_VERIFIED",
]);
export type AssetLicenseTier = z.infer<typeof AssetLicenseTierSchema>;

export const VisualAssetSchema = z
  .object({
    asset_url: HttpsUrlSchema,
    focal_point: z
      .object({
        x: z.number().min(0).max(1),
        y: z.number().min(0).max(1),
      })
      .strict(),
    asset_license_tier: AssetLicenseTierSchema,
    alt_text: z.string().trim().min(3).max(240),
  })
  .strict();

export type VisualAsset = z.infer<typeof VisualAssetSchema>;

export const PlatformTargetSchema = z
  .object({
    adapter_id: PlatformAdapterIdSchema,
    ad_decision: AdDecisionResultSchema,
  })
  .strict();

export type PlatformTarget = z.infer<typeof PlatformTargetSchema>;

export const RenderBatchV2Schema = z
  .object({
    render_batch_id: UuidSchema,
    cluster_id: UuidSchema,
    brand_id: UuidSchema,
    brand_design_tokens_version: SemverSchema,
    editorial_payload: EditorialPayloadSchema,
    visual_asset: VisualAssetSchema,
    platform_targets: z.array(PlatformTargetSchema).min(1).max(8),
  })
  .strict()
  .superRefine((batch, ctx) => {
    const seen = new Set<string>();
    for (const [i, target] of batch.platform_targets.entries()) {
      if (seen.has(target.adapter_id)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["platform_targets", i, "adapter_id"],
          message: `Duplicate platform target adapter_id: ${target.adapter_id}`,
        });
      }
      seen.add(target.adapter_id);
    }
  });

export type RenderBatchV2 = z.infer<typeof RenderBatchV2Schema>;

export function validateRenderBatchV2(input: unknown): RenderBatchV2 {
  return RenderBatchV2Schema.parse(input);
}
