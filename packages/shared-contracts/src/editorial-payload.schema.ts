import { z } from "zod";
import { BstTimestampSchema, ContentLanguageSchema, SafeEditorialStringSchema } from "./common.js";

export const CarouselSlideSchema = z
  .object({
    index: z.number().int().min(1).max(6),
    title: SafeEditorialStringSchema(1, 100),
    body: SafeEditorialStringSchema(1, 320),
  })
  .strict();

export type CarouselSlide = z.infer<typeof CarouselSlideSchema>;

export const EditorialPayloadSchema = z
  .object({
    language: ContentLanguageSchema,
    category: SafeEditorialStringSchema(2, 64),
    kicker: SafeEditorialStringSchema(2, 64),
    headline: SafeEditorialStringSchema(6, 200),
    highlight_token: SafeEditorialStringSchema(1, 60),
    executive_bullets: z.array(SafeEditorialStringSchema(4, 200)).min(1).max(3),
    source_credit: SafeEditorialStringSchema(2, 120),
    published_timestamp_bst: BstTimestampSchema,
    carousel_slides: z.array(CarouselSlideSchema).min(4).max(6).optional(),
    caption_text: SafeEditorialStringSchema(4, 2200),
    hashtags: z
      .array(
        z
          .string()
          .trim()
          .regex(/^#[A-Za-z0-9_\u0980-\u09FF]{2,60}$/, "Hashtag must start with #"),
      )
      .max(15),
  })
  .strict();

export type EditorialPayload = z.infer<typeof EditorialPayloadSchema>;

export function validateEditorialPayload(input: unknown): EditorialPayload {
  return EditorialPayloadSchema.parse(input);
}
